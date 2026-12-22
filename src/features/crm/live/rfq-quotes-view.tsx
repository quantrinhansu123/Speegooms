"use client";

import { Input } from "@/components/ui/input";
import { useListData } from "@/features/accounting/live/list-query";

import type { PageInfo } from "@speego/shared";
import { CrmContactCells, CrmContactHeaders, crmContactColumns } from "../components/crm-contact-columns";
import { ServerPagination, useServerPagination } from "@/components/shared/server-pagination";

import { quoteVndAmount } from "@speego/shared";

import { contractQuoteMessage, contractQuoteProblems, isCombinedSourcing, logisticsOrderFromSourcing, sourcingHandoffOrder } from "@speego/shared";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Eye, FilePlus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { allowsSaleAction, salesGrantFor, canHandleCrm, industryCategoryOptions, reassignQuoteSchema, updateQuoteOutcomeSchema, type CrmLane, type UpdatePotentialInput, type UpdateQuoteInput } from "@speego/shared";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth/session-provider";
import { useNotificationRefresh } from "@/features/notifications/notifications-changed";
import { FOCUS_ROW_CLASS, useFocusRow } from "@/features/notifications/use-focus-row";
import { ApiError, api } from "@/lib/api";
import { usePolling } from "@/lib/use-polling";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Role } from "@/types/role";
import { hasAnyRole } from "@/config/roles";
import { ContractCreateDialog } from "./contract-create-dialog";
import { QuoteEditor, quoteFieldsFromPotential } from "./quote-editor";
import { useExcelImport } from "./excel-import";
import { crmPath, LaneSwitch, useCrmLane } from "./lane";
import { SaleFilter } from "./sale-filter";
import { CustomerKindTabs, dateRangeError, FilterSelect, ListSearchBar, searchParams, useAppliedSearch } from "./list-search-bar";
import { QuoteLanguageDialog, quoteOutputActions, quoteOutputIcon, quoteOutputText, type QuoteOutputAction } from "./quote-language-dialog";
import { quoteOutputRunners } from "./quote-output";
import { printableRfqQuote, quoteOutputProblem, quoteRecordMissing, saleDraftQuote, type QuotePdfSource } from "./quote-sheet";
import { RowMenu } from "./row-menu";
import { QuoteTracking } from "./quote-tracking";
import { TableHScroll } from "./table-h-scroll";
import { ContractStatusBadge, CustomerKindBadge, QuoteStatusBadge, ValidityBadge } from "./status-badges";
import { contractStatusOptions, customerKindOptions, deskLabels, labelOf, quoteStatusOptions, type PotentialRecord, type RfqQuoteRecord } from "./types";

const writeRoles: Role[] = ["admin", "sale-vn", "sale-vn-lead", "sale-global", "sale-global-lead"];
const contractRoles: Role[] = ["admin", "sale-vn", "sale-vn-lead", "sale-global", "sale-global-lead"];

const deskTitles = {
  sourcing: "Sourcing – Báo giá",
  logistics: "Logistics – Báo giá",
} as const;

function logisticsQuote(row: RfqQuoteRecord): RfqQuoteRecord | null {
  const sheet = row.logisticsSheet;
  if (!sheet) return null;
  const order = sourcingHandoffOrder(row);
  return {
    ...row,
    desk: "logistics",
    templateId: sheet.templateId,
    templateName: sheet.templateName,
    opsNote: sheet.opsNote,
    quoteStatus: sheet.quoteStatus,
    contractStatus: sheet.contractStatus,
    orders: order ? [logisticsOrderFromSourcing(order, sheet.orders.find((item) => item.id === order.id))] : sheet.orders,
    sourcingContext: order ? { order, opsNote: row.opsNote } : null,
    notes: sheet.notes,
    bank: sheet.bank,
    sentQuote: sheet.sentQuote,
  };
}

type Draft = {
  id: string | null;
  potentialId: string;
  desk: RfqQuoteRecord["desk"] | null;
};

function laneName(lane: CrmLane): string {
  return lane === "vn" ? "Việt Nam" : "Global";
}

function shownDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function primaryDesk(kind: string | null): RfqQuoteRecord["desk"] | null {
  if (kind === "LOGISTICS") return "logistics";
  if (kind === "SOURCING") return "sourcing";
  return null;
}

function matchesDesk(row: PotentialRecord, desk: RfqQuoteRecord["desk"]): boolean {
  const kind = row.customerKind;
  if (desk === "logistics") return kind === "LOGISTICS" || isCombinedSourcing(row);
  return kind === "SOURCING";
}

function optionLabel(row: PotentialRecord): string {
  const company = row.companyName ? ` · ${row.companyName}` : "";
  return `${row.leadCode} — ${row.fullName || "Chưa có tên"}${company}`;
}

/** Đã gửi báo giá thì mới có tổng. Nháp đơn hàng khi trạng thái còn "Chưa có báo giá" không tính. */
function quoteIssued(status: string | null | undefined): boolean {
  return status === "DA_CO_BAO_GIA" || status === "DA_CO_BAO_GIA_LAI";
}

/** Hộp hiện ngay khi rê chuột, không phụ thuộc chú thích của trình duyệt. */
function HoverNote({ text, className, children }: { text: string; className?: string; children: ReactNode }) {
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);
  return (
    <span
      className={cn("cursor-help underline decoration-dotted underline-offset-2", className)}
      onMouseEnter={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        setBox({ left: rect.left, top: rect.bottom + 4 });
      }}
      onMouseLeave={() => setBox(null)}
    >
      {children}
      {box && (
        <span
          className="pointer-events-none fixed z-50 w-max max-w-xs whitespace-pre-line rounded-md border bg-popover px-2 py-1 text-left text-xs font-normal text-popover-foreground shadow"
          style={{ left: box.left, top: box.top }}
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** Các dòng làm tổng không cộng được, đã gom lúc tính tổng. */
function IncompleteMoney({ gaps }: { gaps?: string[] }) {
  const text = gaps?.filter(Boolean).join("\n") ?? "";
  if (!text) return <>Chưa đủ số tiền</>;
  return <HoverNote text={text}>Chưa đủ số tiền</HoverNote>;
}

/** Cột tổng VND: nêu đúng ô trên báo giá còn trống tỷ giá. */
function MissingVndRates({ lines }: { lines: { label: string; place: string }[] }) {
  const text = lines.map((line) => `${line.label}: ${line.place}`).join("\n");
  return <HoverNote text={text} className="text-xs font-normal text-warning">Chưa đủ tỷ giá VND</HoverNote>;
}

/** Tổng báo giá hiển thị theo VND; báo giá ngoại tệ ghi thêm số gốc bên dưới (chỉ trên màn hình, không in). */
function VndTotal({ total }: { total: ReturnType<typeof quoteVndAmount> }) {
  if (total.amount == null) return <>—</>;
  if (total.currency === "VND") return <>{formatMoney(total.amount, "VND")}</>;
  return (
    <span className="inline-flex flex-col">
      {total.vnd != null ? <span>{formatMoney(total.vnd, "VND")}</span> : <HoverNote text={total.rateGap || `Chưa có tỷ giá 1 ${total.currency} = ? VND`} className="text-xs text-warning">Chưa có tỷ giá VND</HoverNote>}
      <span className="text-xs text-muted-foreground">{formatMoney(total.amount, total.currency)}</span>
    </span>
  );
}

function viewableQuote(row: RfqQuoteRecord): RfqQuoteRecord {
  return printableRfqQuote(row) ?? row;
}

export function RfqQuotesView({ lane: fixedLane }: { lane?: CrmLane }) {
  const user = useSession();
  const { lane, canPick, setLane } = useCrmLane(fixedLane);
  const showShippingMethod = fixedLane === "vn";
  const columnCount = 16 + crmContactColumns.length + Number(showShippingMethod);
  const canWrite = hasAnyRole(user, writeRoles);
  const canCreateQuote = allowsSaleAction(user, lane, "quote.create", canWrite);
  const canContent = (row: RfqQuoteRecord) => allowsSaleAction(user, lane, "quote.edit", canWrite && canHandleCrm(user, row), row);
  const canCreateContract = (row: RfqQuoteRecord) => allowsSaleAction(user, lane, "contract.create", hasAnyRole(user, contractRoles) && canHandleCrm(user, row), row);
  const canSetOutcome = (row: RfqQuoteRecord) => allowsSaleAction(user, lane, "quote.outcome", canWrite && canHandleCrm(user, row), row);
  const [rows, setRows] = useState<RfqQuoteRecord[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const rowsWithTotals = useMemo(() => rows.map((row) => ({
    row,
    sourcingTotal: row.desk === "sourcing" && quoteIssued(row.quoteStatus) ? quoteVndAmount(row, "sourcing") : null,
    logisticsTotal: row.desk === "logistics"
      ? (quoteIssued(row.quoteStatus) ? quoteVndAmount(row, "logistics") : null)
      : row.logisticsSheet && quoteIssued(logisticsQuote(row)?.quoteStatus) ? quoteVndAmount(logisticsQuote(row), "logistics") : null,
  })), [rows]);
  const [potentialSearch, setPotentialSearch] = useState("");
  const [potentialChoice, setPotentialChoice] = useState<PotentialRecord | null>(null);
  const [repeatKind, setRepeatKind] = useState<"" | "LOGISTICS" | "SOURCING">("");
  const [need, setNeed] = useState<Record<string, string>>({});
  const setNeedField = (key: string, value: string) => setNeed((current) => ({ ...current, [key]: value }));
  const [error, setError] = useState<string>();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [formError, setFormError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [removing, setRemoving] = useState<RfqQuoteRecord | null>(null);
  const [viewing, setViewing] = useState<RfqQuoteRecord | null>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const latest = viewing ? rows.find((row) => row.id === viewing.id && row.desk === viewing.desk) : undefined;
  const reload = latest && JSON.stringify(latest) !== JSON.stringify(viewing)
    ? () => { setViewing(latest); setEditorVersion((value) => value + 1); } : undefined;
  const [output, setOutput] = useState<{ action: QuoteOutputAction; source: QuotePdfSource } | null>(null);
  const [contractQuote, setContractQuote] = useState<RfqQuoteRecord | null>(null);
  const [outcomeQuote, setOutcomeQuote] = useState<RfqQuoteRecord | null>(null);
  const [outcomeDraft, setOutcomeDraft] = useState("");
  const [outcomeError, setOutcomeError] = useState<string>();
  const [outcomePending, setOutcomePending] = useState(false);
  const [returning, setReturning] = useState<RfqQuoteRecord | null>(null);
  const quoteRequest = useRef(0);
  const loadedListPath = useRef<string | null>(null);
  const potentialPath = !draft?.id && salesGrantFor(user, lane, "quote.create") ? "/api/crm/quote-potential-options" : "/api/crm/potentials";
  const potentialData = useListData<PotentialRecord>(crmPath(potentialPath, lane), "potentials", { q: potentialSearch }, "Không tải được khách hàng tiềm năng", true, Boolean(draft));
  const potentials = potentialChoice && !potentialData.rows.some(row => row.id === potentialChoice.id) ? [potentialChoice, ...potentialData.rows] : potentialData.rows;
  const filters = useAppliedSearch({ q: "", from: "", to: "", quoteStatus: "", contractStatus: "", customerKind: "", deskFilter: "", saleId: "" });
  const paging = useServerPagination(lane + JSON.stringify(filters.applied), "quote");
  const { query: pageQuery, receive: receivePage } = paging;
  const highlightId = useFocusRow(rows, lane, canPick, setLane, { refTypes: ["quote"] });

  const loadQuotes = useCallback(() => {
    const rangeError = dateRangeError(filters.applied.from, filters.applied.to);
    if (rangeError) {
      setListLoading(false);
      setError(rangeError);
      return;
    }
    const id = ++quoteRequest.current;
    setError(undefined);
    const query = searchParams(filters.applied, {
      quoteStatus: filters.applied.quoteStatus,
      contractStatus: filters.applied.contractStatus,
      customerKind: filters.applied.customerKind,
      deskFilter: filters.applied.deskFilter,
      saleId: filters.applied.saleId,
    });
    const path = `${crmPath("/api/crm/rfq-quotes", lane)}${query}${pageQuery}`;
    // Keep the current records visible when refreshing the same list.
    setListLoading(loadedListPath.current !== path);
    api<{ quotes: RfqQuoteRecord[]; pagination: PageInfo }>(path)
      .then((body) => { if (quoteRequest.current === id) { loadedListPath.current = path; setRows(body.quotes); receivePage(body.pagination); } })
      .catch((err: unknown) => { if (quoteRequest.current === id) setError(err instanceof ApiError ? err.message : "Không tải được báo giá"); })
      .finally(() => { if (quoteRequest.current === id) setListLoading(false); });
  }, [filters.applied, lane, pageQuery, receivePage]);

  const loadPotentials = potentialData.reload;

  const load = useCallback(() => {
    loadQuotes();
    loadPotentials();
  }, [loadQuotes, loadPotentials]);

  const excel = useExcelImport({ kind: "quotes", lane, allLanes: canPick, enabled: canWrite, onDone: load });

  useEffect(() => {
    setDraft(null);
    setRemoving(null);
    setOutcomeQuote(null);
    setError(undefined);
    loadQuotes();
  }, [loadQuotes]);


  /** Sourcing, Logistics hoặc Sale gửi qua lại: tải lại báo giá và khách tiềm năng mỗi 30 giây, và ngay khi có thông báo mới. */
  usePolling(load);
  useNotificationRefresh(load);

  const choices = potentials.filter((row) => {
    if (!draft) return false;
    if (draft.desk) {
      if (row.id === draft.potentialId) return true;
      if (!matchesDesk(row, draft.desk)) return false;
      const current = rows.find((quote) => quote.id === draft.id);
      if (current && draft.desk === "sourcing" && current.quoteWorkflow !== row.quoteWorkflow) return false;
      if (draft.desk === "logistics" && row.customerKind !== "LOGISTICS") return false;
      return !rows.some((quote) => quote.potentialId === row.id && quote.desk === draft.desk);
    }
    if (row.contracted) return true;
    const desk = primaryDesk(row.customerKind);
    if (!desk) return false;
    return !rows.some((quote) => quote.potentialId === row.id && quote.desk === desk);
  });
  const selected = potentials.find((row) => row.id === draft?.potentialId);

  const openCreate = () => {
    setPotentialSearch("");
    setPotentialChoice(null);
    setRepeatKind("");
    setNeed({});
    setDraft({ id: null, potentialId: "", desk: null });
    setFormError(undefined);
  };

  const save = () => {
    if (!draft) return;
    const chosen = potentials.find((row) => row.id === draft.potentialId);
    if (!chosen || !choices.some((row) => row.id === chosen.id)) {
      setFormError(`Chọn khách hàng tiềm năng tuyến ${laneName(lane)}`);
      return;
    }
    if (draft.desk && !matchesDesk(chosen, draft.desk)) {
      setFormError("Khách này không cùng bàn báo giá trên tuyến đang chọn");
      return;
    }
    const repeat = !draft.id && chosen.contracted;
    if (repeat && !repeatKind) { setFormError("Chọn nhu cầu của khách"); return; }
    const parsed = reassignQuoteSchema.safeParse({ potentialId: draft.potentialId });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setPending(true);
    const request = draft.id
      ? api<{ quote: { id: string } }>(crmPath(`/api/crm/rfq-quotes/${draft.id}`, lane), { method: "PATCH", body: JSON.stringify(parsed.data) })
      : repeat
        ? api<{ created: boolean }>(crmPath(`/api/crm/potentials/${parsed.data.potentialId}/repeat-quote`, lane), { method: "POST", body: JSON.stringify({ ...need, customerKind: repeatKind, ...(repeatKind === "LOGISTICS" && need.shippingMode ? {} : { shippingMode: undefined }) }) })
        : api<{ created: boolean }>(crmPath(`/api/crm/potentials/${parsed.data.potentialId}/quotes`, lane), { method: "POST" });
    void request
      .then((body) => {
        if (body && "created" in body && !body.created) {
          setFormError("Khách này đã có báo giá trên tuyến này");
          load();
          return;
        }
        setDraft(null);
        load();
      })
      .catch((err: unknown) => setFormError(err instanceof ApiError ? err.message : "Không lưu được báo giá"))
      .finally(() => setPending(false));
  };

  const handoffLogistics = (row: RfqQuoteRecord) => {
    setPending(true);
    setError(undefined);
    return api(crmPath(`/api/crm/quotes/${row.id}/handoff-logistics`, lane), { method: "POST" })
      .then(() => {
        loadQuotes();
        return true;
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : "Không chuyển được cho Logistics");
        return false;
      })
      .finally(() => setPending(false));
  };

  const sentToSale = (status: string) => status === "DA_CO_BAO_GIA" || status === "DA_CO_BAO_GIA_LAI";

  const saveQuoteContent = (row: RfqQuoteRecord, input: UpdateQuoteInput, options?: { close?: boolean }) => {
    setPending(true);
    setError(undefined);
    return api<{ quote: RfqQuoteRecord }>(crmPath(`/api/crm/quotes/${row.id}?desk=${row.desk}`, lane), {
      method: "PATCH",
      body: JSON.stringify(input),
    })
      .then((body) => {
        setViewing((current) => {
          if (!current || current.id !== row.id) return current;
          if (row.desk === "logistics" && isCombinedSourcing(current)) {
            return {
              ...current,
              logisticsSheet: {
                templateId: body.quote.templateId,
                templateName: body.quote.templateName,
                opsNote: body.quote.opsNote,
                quoteStatus: body.quote.quoteStatus,
                contractStatus: body.quote.contractStatus,
                orders: body.quote.orders,
                notes: body.quote.notes,
                bank: body.quote.bank,
                sentQuote: body.quote.sentQuote,
              },
            };
          }
          return { ...current, ...body.quote, desk: current.desk, logisticsSheet: current.logisticsSheet };
        });
        if (options?.close !== false) setViewing(null);
        load();
        return true;
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : "Không lưu được thông tin đơn hàng");
        return false;
      })
      .finally(() => setPending(false));
  };

  const saveSaleLead = (row: RfqQuoteRecord, input: UpdatePotentialInput) => {
    setError(undefined);
    return api<{ potential: PotentialRecord }>(crmPath(`/api/crm/potentials/${row.potentialId}`, lane), {
      method: "PATCH",
      body: JSON.stringify(input),
    })
      .then((body) => {
        const patch = quoteFieldsFromPotential(input, body.potential.requirementImages ?? input.requirementImages ?? []);
        setViewing((current) => (current && current.id === row.id ? { ...current, ...patch } : current));
        setRows((current) => current.map((item) => (item.id === row.id ? { ...item, ...patch } : item)));
        load();
        return patch;
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : "Không lưu được thông tin khách tiềm năng");
        return null;
      });
  };

  const openOutcomeEditor = (row: RfqQuoteRecord) => {
    setOutcomeError(undefined);
    setOutcomeDraft(row.nonCloseReason ?? "");
    setOutcomeQuote(row);
  };

  const saveOutcome = () => {
    if (!outcomeQuote) return;
    const parsed = updateQuoteOutcomeSchema.safeParse({ nonCloseReason: outcomeDraft });
    if (!parsed.success) {
      setOutcomeError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setOutcomePending(true);
    setOutcomeError(undefined);
    void api<{ quote: RfqQuoteRecord }>(
      crmPath(`/api/crm/quotes/${outcomeQuote.id}/outcome?desk=${outcomeQuote.desk}`, lane),
      { method: "PATCH", body: JSON.stringify(parsed.data) },
    )
      .then(() => {
        setOutcomeQuote(null);
        loadQuotes();
      })
      .catch((err: unknown) => setOutcomeError(err instanceof ApiError ? err.message : "Không lưu được lý do"))
      .finally(() => setOutcomePending(false));
  };

  const returnQuote = (row: RfqQuoteRecord) => {
    setPending(true);
    setError(undefined);
    return api<{ quote: RfqQuoteRecord }>(crmPath(`/api/crm/quotes/${row.id}/return?desk=${row.desk}`, lane), { method: "POST" })
      .then((body) => {
        setViewing((current) => {
          if (!current || current.id !== row.id) return current;
          if (row.desk === "logistics" && current.logisticsSheet) {
            return { ...current, logisticsSheet: { ...current.logisticsSheet, quoteStatus: body.quote.quoteStatus } };
          }
          return { ...current, quoteStatus: body.quote.quoteStatus };
        });
        load();
        return body.quote.quoteStatus;
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : "Không gửi lại được báo giá");
        return null;
      })
      .finally(() => setPending(false));
  };

  const remove = () => {
    if (!removing) return;
    const id = removing.id;
    setRemoving(null);
    void api(crmPath(`/api/crm/rfq-quotes/${id}`, lane), { method: "DELETE" })
      .then(load)
      .catch((err: unknown) => setError(err instanceof ApiError ? err.message : "Không xóa được báo giá"));
  };

  return (
    <>
      <PageHeader
        title="Báo giá (RFQ)"
        description={`Điền thông tin đơn hàng (ảnh, quy cách) rồi chờ VH báo giá · tuyến ${laneName(lane)}. Tạo hợp đồng sẽ lấy sẵn số lượng và giá từ báo giá.`}
        actions={
          <>
            {canPick ? <LaneSwitch lane={lane} onChange={setLane} /> : null}
            {excel.buttons}
            {canCreateQuote ? <Button type="button" onClick={openCreate}><Plus /> Thêm báo giá</Button> : null}
          </>
        }
      />
      {error && <InlineAlert className="mb-4">{error}</InlineAlert>}
      {excel.banner}
      <ListSearchBar
        tabs={<CustomerKindTabs value={filters.applied.customerKind} onChange={(value) => filters.select("customerKind", value)} />}
        q={filters.draft.q}
        from={filters.draft.from}
        to={filters.draft.to}
        onQ={(value) => filters.set("q", value)}
        onFrom={(value) => filters.set("from", value)}
        onTo={(value) => filters.set("to", value)}
        onSearch={filters.search}
        onReset={filters.reset} activeCount={filters.activeCount}
        dateLabel="Ngày yêu cầu từ"
      >
        <SaleFilter id="rfq-sale" lane={lane} value={filters.draft.saleId} onChange={(value) => filters.set("saleId", value)} />
        <FilterSelect id="rfq-desk" label="Bàn" value={filters.draft.deskFilter} onChange={(value) => filters.set("deskFilter", value)} options={Object.entries(deskLabels)} />
        <FilterSelect id="rfq-status" label="Trạng thái" value={filters.draft.quoteStatus} onChange={(value) => filters.set("quoteStatus", value)} options={quoteStatusOptions} />
        <FilterSelect id="rfq-contract" label="Hợp đồng" value={filters.draft.contractStatus} onChange={(value) => filters.set("contractStatus", value)} options={contractStatusOptions} />
      </ListSearchBar>
      <TableHScroll stickyIdentity>
        <table className="w-full min-w-[1600px] text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="whitespace-nowrap px-3 py-2 font-medium">Mã</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Khách</th>
              <CrmContactHeaders />
              <th className="whitespace-nowrap px-3 py-2 font-medium">Loại khách</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Hàng hóa</th>
              {showShippingMethod && <th scope="col" className="whitespace-nowrap px-3 py-2 font-medium">Phương thức vận chuyển</th>}
              <th className="whitespace-nowrap px-3 py-2 font-medium">Ghi chú Sourcing</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Ngành hàng</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Bàn</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Trạng thái</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Hiệu lực</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Tổng tiền Sourcing</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Tổng tiền Logistics</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Tổng (VND)</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Hợp đồng</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Lý do không/chưa chốt</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Ngày yêu cầu báo giá</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {listLoading && <tr><td colSpan={columnCount} role="status" className="px-3 py-8 text-center text-muted-foreground">Đang tải…</td></tr>}
            {!listLoading && rows.length === 0 && (
              <tr><td colSpan={columnCount} className="px-3 py-8 text-center text-muted-foreground">{filters.active ? "Không có kết quả." : `Chưa có báo giá trên tuyến ${laneName(lane)}.`}</td></tr>
            )}
            {(listLoading ? [] : rowsWithTotals).map(({ row, sourcingTotal, logisticsTotal }) => {
              const canHandleRow = canHandleCrm(user, row);
              const canWriteRow = canWrite && canHandleRow;
              const logistics = isCombinedSourcing(row) ? logisticsQuote(row) : null;
              const printSource = printableRfqQuote(row) ?? saleDraftQuote(row);
              return (
              <tr
                key={row.id}
                data-row-id={row.id}
                className={cn("border-b last:border-0", highlightId === row.id && FOCUS_ROW_CLASS)}
              >
                <td className="px-3 py-3 font-medium"><QuoteTracking variant="code" code={row.code} potentialId={row.potentialId} lane={lane} /></td>
                <td className="px-3 py-3" title={row.customerName || undefined}>
                  <p>{row.customerName || "—"}</p>
                  <p className="text-xs text-muted-foreground">{row.leadCode}</p>
                </td>
                <CrmContactCells contacts={row.contacts} />
                <td className="px-3 py-3"><CustomerKindBadge value={row.customerKind} /></td>
                <td className="max-w-56 truncate px-3 py-3" title={row.goods ?? undefined}>{row.goods || "—"}</td>
                {showShippingMethod && <td className="whitespace-nowrap px-3 py-3">
                  {row.shippingMode === "AIR" ? "Đường bay" : row.shippingMode === "SEA" || row.logisticsClass
                    ? `Đường biển ${row.logisticsClass ?? ""}`.trim() : "—"}
                </td>}
                <td className="min-w-48 max-w-80 whitespace-pre-wrap break-words px-3 py-3">{row.sourcingNote || "—"}</td>
                <td className="max-w-56 truncate px-3 py-3" title={labelOf(industryCategoryOptions, row.industry)}>{labelOf(industryCategoryOptions, row.industry)}</td>
                <td className="px-3 py-3">{isCombinedSourcing(row) ? "Sourcing" : deskLabels[row.desk]}</td>
                <td className="px-3 py-3">
                  {isCombinedSourcing(row) ? (
                    <div className="grid gap-1">
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">Sourcing</span>
                        <QuoteStatusBadge value={row.quoteStatus} />
                      </p>
                      <p className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-muted-foreground">Logistics</span>
                        <QuoteStatusBadge value={logistics?.quoteStatus} />
                      </p>
                    </div>
                  ) : <QuoteStatusBadge value={row.quoteStatus} />}
                </td>
                <td className="px-3 py-3">
                  {isCombinedSourcing(row) ? (
                    <div className="grid gap-1">
                      <p className="flex items-center gap-1.5"><span className="text-xs text-muted-foreground">Sourcing</span><ValidityBadge sent={row.sentQuote} status={row.quoteStatus} /></p>
                      <p className="flex items-center gap-1.5"><span className="text-xs text-muted-foreground">Logistics</span><ValidityBadge sent={logistics?.sentQuote} status={logistics?.quoteStatus} /></p>
                    </div>
                  ) : <ValidityBadge sent={row.sentQuote} status={row.quoteStatus} />}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{sourcingTotal?.amount == null ? "—" : <VndTotal total={sourcingTotal} />}</td>
                <td className="px-3 py-3 whitespace-nowrap">{!logisticsTotal ? "—" : logisticsTotal.amount == null ? <IncompleteMoney gaps={logisticsTotal.gaps} /> : <VndTotal total={logisticsTotal} />}</td>
                <td className="px-3 py-3 whitespace-nowrap font-medium">{(() => {
                  const parts = [sourcingTotal, logisticsTotal].filter((item) => item?.amount != null);
                  if (parts.length === 0) return "—";
                  const missingRates = [
                    sourcingTotal?.amount != null && sourcingTotal.vnd == null ? { label: "Sourcing", place: sourcingTotal.rateGap || `Đơn hàng, ô Quy đổi VND: 1 ${sourcingTotal.currency} =` } : null,
                    logisticsTotal?.amount != null && logisticsTotal.vnd == null ? { label: "Logistics", place: logisticsTotal.rateGap || `Chi phí vận chuyển, ô Quy đổi VND: 1 ${logisticsTotal.currency} =` } : null,
                  ].filter((item): item is { label: string; place: string } => item != null);
                  if (missingRates.length > 0) return <MissingVndRates lines={missingRates} />;
                  return formatMoney(parts.reduce((sum, item) => sum + item!.vnd!, 0), "VND");
                })()}</td>
                <td className="px-3 py-3"><ContractStatusBadge value={row.contractStatus} /></td>
                <td className="max-w-72 px-3 py-3">
                  <div className="flex items-start gap-2">
                    <span className="min-w-0 flex-1 truncate" title={row.contractStatus === "DA_TAO" ? undefined : row.nonCloseReason ?? undefined}>
                      {row.contractStatus === "DA_TAO" ? "—" : row.nonCloseReason || "—"}
                    </span>
                    {canSetOutcome(row) && row.contractStatus !== "DA_TAO" && (
                      <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => openOutcomeEditor(row)} aria-label={`Sửa lý do chưa chốt ${row.code}`}>
                        <Pencil /> Sửa
                      </Button>
                    )}
                  </div>
                </td>
                <td className="px-3 py-3">{shownDate(row.requestedAt ?? row.createdAt)}</td>
                <td className="px-3 py-3">
                  <RowMenu
                    label={`Thao tác ${row.code}`}
                    items={[
                      { key: "view", label: canContent(row) ? "Xem / điền thông tin đơn" : "Xem báo giá", icon: <Eye />, onClick: () => { setError(undefined); setViewing(row); } },
                      ...quoteOutputActions.map((action) => {
                        const Icon = quoteOutputIcon[action];
                        return {
                          key: action,
                          label: quoteOutputText[action].menu,
                          icon: <Icon />,
                          onClick: () => {
                            if (!printSource) {
                              setError(quoteOutputProblem(row) ?? quoteOutputText[action].noSheet);
                              return;
                            }
                            setOutput({ action, source: printSource });
                          },
                        };
                      }),
                      ...(canCreateContract(row) && row.contractStatus !== "DA_TAO"
                        ? [{ key: "contract", label: "Chuyển Hợp đồng", icon: <FilePlus />, onClick: () => {
                            const problems = contractQuoteProblems(row);
                            if (problems.length > 0) {
                              setError(contractQuoteMessage(problems));
                              return;
                            }
                            setContractQuote(row);
                          } }]
                        : []),
                      // Đã tạo hợp đồng thì không gửi lại báo giá được nữa.
                      ...(row.contractStatus === "DA_TAO" ? [] : isCombinedSourcing(row)
                        ? [
                          ...(canWriteRow && sentToSale(row.quoteStatus) ? [{ key: "return-sourcing", label: "Gửi lại Sourcing", icon: <RotateCcw />, onClick: () => setReturning(row) }] : []),
                          ...(canWriteRow && logistics && sentToSale(logistics.quoteStatus) ? [{ key: "return-logistics", label: "Gửi lại Logistics", icon: <RotateCcw />, onClick: () => setReturning(logistics) }] : []),
                        ]
                        : canWriteRow && sentToSale(row.quoteStatus)
                          ? [{ key: "return", label: "Gửi lại báo giá", icon: <RotateCcw />, onClick: () => setReturning(row) }]
                          : []),
                      ...(canWriteRow ? [
                        { key: "delete", label: "Xóa", icon: <Trash2 />, destructive: true, onClick: () => setRemoving(row) },
                      ] : []),
                    ]}
                  />
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </TableHScroll>
      <ServerPagination paging={paging} loading={listLoading} />

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Thêm báo giá</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="grid gap-3">
              {formError && <InlineAlert>{formError}</InlineAlert>}
              <Field
                label="Khách hàng tiềm năng"
                htmlFor="rfq-potential"
                required
                hint={`Chỉ khách tuyến ${laneName(lane)}${draft.desk ? `, cùng bàn ${deskLabels[draft.desk]}` : ""}.`}
              >
                <Input aria-label="Tìm khách hàng tiềm năng" placeholder="Tìm mã, tên, SĐT…" value={potentialSearch} maxLength={200} onChange={event => setPotentialSearch(event.target.value)} />
                <NativeSelect id="rfq-potential" value={draft.potentialId} onChange={(event) => { setPotentialChoice(potentials.find(row => row.id === event.target.value) ?? null); setDraft({ ...draft, potentialId: event.target.value }); }}>
                  <option value="">Chọn khách</option>
                  {choices.map((row) => <option key={row.id} value={row.id}>{optionLabel(row)}</option>)}
                </NativeSelect>
              </Field>
              <ServerPagination paging={potentialData.paging} loading={potentialData.loading} />
              {potentialData.error && <InlineAlert>{potentialData.error}</InlineAlert>}
              {choices.length === 0 && (
                <p className="text-sm text-muted-foreground">Chưa có khách hàng tiềm năng phù hợp trên tuyến {laneName(lane)}.</p>
              )}
              {selected && (
                <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                  {selected.contracted && !draft.id ? <dl className="grid gap-1">
                    {([["Khách hàng", selected.fullName], ["Công ty", selected.companyName], ["Số điện thoại", selected.phone], ["Email", selected.email], ["Địa chỉ", selected.address]] as const).map(([label, value]) => (
                      <div key={label} className="flex gap-2"><dt className="w-28 shrink-0 text-muted-foreground">{label}</dt><dd>{value || "—"}</dd></div>
                    ))}
                  </dl> : <>
                    <p>{labelOf(customerKindOptions, selected.customerKind)}</p>
                    <p className="text-muted-foreground">{selected.productInterest || "Chưa có hàng hóa"} · {selected.phone || selected.email || "Chưa có liên hệ"}</p>
                  </>}
                </div>
              )}
              {selected?.contracted && !draft.id && (
                <Field label="Nhu cầu" htmlFor="rfq-repeat-kind" required hint="Chọn nhu cầu để hiện form thông tin tương ứng.">
                  <NativeSelect id="rfq-repeat-kind" value={repeatKind} onChange={(event) => setRepeatKind(event.target.value as typeof repeatKind)}>
                    <option value="">Chọn nhu cầu</option>
                    {customerKindOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </NativeSelect>
                </Field>
              )}
              {selected?.contracted && !draft.id && repeatKind && (
                <div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
                  <h3 className="text-sm font-semibold sm:col-span-2">Thông tin nhu cầu {repeatKind === "LOGISTICS" ? "Logistics" : "Sourcing"}</h3>
                  <Field label="Hàng hóa" htmlFor="rfq-need-goods" className="sm:col-span-2">
                    <Input id="rfq-need-goods" maxLength={500} value={need.productInterest ?? ""} onChange={(event) => setNeedField("productInterest", event.target.value)} />
                  </Field>
                  {repeatKind === "SOURCING" ? <>
                    <Field label="Số lượng" htmlFor="rfq-need-qty" className="sm:col-span-2">
                      <Input id="rfq-need-qty" maxLength={500} value={need.quantityNote ?? ""} onChange={(event) => setNeedField("quantityNote", event.target.value)} />
                    </Field>
                    <Field label="Địa chỉ nhận" htmlFor="rfq-need-src-to" className="sm:col-span-2">
                      <Input id="rfq-need-src-to" maxLength={2000} value={need.shipToAddress ?? ""} onChange={(event) => setNeedField("shipToAddress", event.target.value)} />
                    </Field>
                    <Field label="Yêu cầu của khách" htmlFor="rfq-need-req" className="sm:col-span-2">
                      <Textarea id="rfq-need-req" rows={3} maxLength={2000} value={need.requirements ?? ""} onChange={(event) => setNeedField("requirements", event.target.value)} />
                    </Field>
                  </> : <>
                    <Field label="Trọng lượng" htmlFor="rfq-need-weight">
                      <Input id="rfq-need-weight" maxLength={500} value={need.weightKg ?? ""} onChange={(event) => setNeedField("weightKg", event.target.value)} />
                    </Field>
                    <Field label="Kích thước kiện hàng" htmlFor="rfq-need-dim">
                      <Input id="rfq-need-dim" maxLength={500} value={need.packageDimensions ?? ""} onChange={(event) => setNeedField("packageDimensions", event.target.value)} />
                    </Field>
                    <Field label="Phương thức vận chuyển" htmlFor="rfq-need-mode" className="sm:col-span-2">
                      <NativeSelect id="rfq-need-mode" value={need.shippingMode ?? ""} onChange={(event) => setNeedField("shippingMode", event.target.value)}>
                        <option value="">Chưa chọn</option><option value="AIR">Đường bay</option><option value="SEA">Đường biển</option>
                      </NativeSelect>
                    </Field>
                    <Field label="Địa chỉ gửi" htmlFor="rfq-need-from" className="sm:col-span-2">
                      <Input id="rfq-need-from" maxLength={2000} value={need.shipFromAddress ?? ""} onChange={(event) => setNeedField("shipFromAddress", event.target.value)} />
                    </Field>
                    <Field label="Địa chỉ nhận" htmlFor="rfq-need-to" className="sm:col-span-2">
                      <Input id="rfq-need-to" maxLength={2000} value={need.shipToAddress ?? ""} onChange={(event) => setNeedField("shipToAddress", event.target.value)} />
                    </Field>
                  </>}
                  <Field label="Ghi chú sale" htmlFor="rfq-need-note" className="sm:col-span-2">
                    <Textarea id="rfq-need-note" rows={2} maxLength={2000} value={need.saleNote ?? ""} onChange={(event) => setNeedField("saleNote", event.target.value)} />
                  </Field>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>Hủy</Button>
            <Button type="button" disabled={pending} onClick={save}>{pending ? "Đang lưu…" : "Lưu"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={outcomeQuote !== null} onOpenChange={(open) => { if (!open && !outcomePending) setOutcomeQuote(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Lý do không/chưa chốt{outcomeQuote ? ` · ${outcomeQuote.code}` : ""}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3">
            {outcomeError && <InlineAlert>{outcomeError}</InlineAlert>}
            <Field label="Lý do" htmlFor="quote-non-close-reason" hint="Tối đa 2.000 ký tự">
              <Textarea
                id="quote-non-close-reason"
                rows={5}
                maxLength={2000}
                value={outcomeDraft}
                placeholder="Ví dụ: khách đang cân nhắc giá hoặc chưa xác nhận nhu cầu…"
                onChange={(event) => setOutcomeDraft(event.target.value)}
              />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={outcomePending} onClick={() => setOutcomeQuote(null)}>Hủy</Button>
            <Button type="button" disabled={outcomePending} onClick={saveOutcome}>{outcomePending ? "Đang lưu…" : "Lưu"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {viewing && isCombinedSourcing(viewing) && (
        <Dialog open onOpenChange={(open) => { if (!open) setViewing(null); }}>
          <DialogContent className="max-h-[96dvh] w-[min(98vw,120rem)] max-w-none sm:max-w-none">
            <DialogHeader>
              <DialogTitle>Báo giá {viewing.customerName || viewing.leadCode}</DialogTitle>
            </DialogHeader>
            <div className="grid max-h-[80dvh] gap-4 overflow-y-auto pr-1">
              {([
                { desk: "sourcing" as const, quote: viewing },
                { desk: "logistics" as const, quote: logisticsQuote(viewing) },
              ]).map(({ desk, quote }) => {
                const title = deskTitles[desk];
                if (!quote) {
                  return (
                    <section key={desk} className="rounded-xl border p-3">
                      <h3 className="font-medium">{title}</h3>
                      <p className="mt-2 text-sm text-muted-foreground">Chưa có bản báo giá.</p>
                    </section>
                  );
                }
                // Khi điền nội dung dùng bản đơn hàng hiện tại; chỉ xem bản đã gửi khi chỉ đọc.
                const source = canContent(viewing) ? quote : viewableQuote(quote);
                const rowForSave: RfqQuoteRecord = desk === "logistics"
                  ? { ...viewing, ...source, id: viewing.id, desk: "logistics" }
                  : viewing;
                return (
                  <QuoteEditor
                    key={`${viewing.id}-${desk}-${quote.sentQuote?.sentAt ?? quote.quoteStatus}-${editorVersion}`}
                    onReload={reload}
                    embedded
                    heading={`${title} · ${viewing.code}`}
                    quote={{ ...source, id: viewing.id }}
                    templates={[]}
                    editMode={canContent(viewing) ? "content" : "none"}
                    desk={desk}
                    pending={pending}
                    onClose={() => setViewing(null)}
                    onSave={(input, options) => saveQuoteContent(rowForSave, input, options)}
                    onSaveSale={canWrite ? (input) => saveSaleLead(viewing, input) : undefined}
                    onReturn={canWrite && canHandleCrm(user, viewing) && quote.sentQuote ? () => returnQuote(desk === "logistics" ? { ...viewing, desk } : viewing) : undefined}
                  />
                );
              })}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setViewing(null)}>Đóng</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {viewing && !isCombinedSourcing(viewing) && (
        <QuoteEditor
          key={`${viewing.id}-${viewing.sentQuote?.sentAt ?? viewing.quoteStatus}-${editorVersion}`}
          onReload={reload}
          quote={canContent(viewing) ? viewing : viewableQuote(viewing)}
          templates={[]}
          editMode={canContent(viewing) ? "content" : "none"}
          desk={viewing.desk}
          pending={pending}
          onClose={() => setViewing(null)}
          onSave={(input, options) => saveQuoteContent(viewing, input, options)}
          onSaveSale={canWrite ? (input) => saveSaleLead(viewing, input) : undefined}
          onHandoffLogistics={canWrite && viewing.customerKind === "LOGISTICS" ? () => handoffLogistics(viewing) : undefined}
          onReturn={canWrite && canHandleCrm(user, viewing) && viewing.sentQuote ? () => returnQuote(viewing) : undefined}
        />
      )}

      {contractQuote && (
        <ContractCreateDialog
          lane={lane}
          quote={contractQuote}
          onClose={() => setContractQuote(null)}
          onCreated={() => {
            setViewing((current) => current && current.id === contractQuote.id ? { ...current, contractStatus: "DA_TAO" } : current);
            setContractQuote(null);
            load();
          }}
        />
      )}

      {output && (
        <QuoteLanguageDialog
          action={output.action}
          getMissing={(lang) => quoteRecordMissing(output.source, lang)}
          onClose={() => setOutput(null)}
          onConfirm={(lang) => {
            const { action, source } = output;
            setOutput(null);
            void quoteOutputRunners[action](source, lang).catch((cause: unknown) => {
              setError(cause instanceof Error ? cause.message : quoteOutputText[action].failed);
            });
          }}
        />
      )}
      <ConfirmDialog
        open={returning !== null}
        onOpenChange={(open) => { if (!open) setReturning(null); }}
        title="Gửi lại báo giá"
        description={returning ? `Vận hành sẽ thấy ${returning.code}${isCombinedSourcing(returning) ? ` (${deskTitles[returning.desk]})` : ""} cần tạo báo giá mới.` : ""}
        confirmLabel="Gửi lại"
        onConfirm={() => { if (returning) void returnQuote(returning); }}
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => { if (!open) setRemoving(null); }}
        destructive
        title="Xóa báo giá?"
        description={removing ? `${removing.code} của ${removing.customerName || removing.leadCode} sẽ được gỡ khỏi tuyến ${laneName(lane)}.` : ""}
        confirmLabel="Xóa"
        onConfirm={remove}
      />
    </>
  );
}
