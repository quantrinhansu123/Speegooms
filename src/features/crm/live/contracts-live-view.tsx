"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WpAccountPanel } from "./wp-account-panel";
import { CustomerFeedbackTab } from "./customer-feedback-tab";
import { ContractDocumentsPanel } from "./contract-documents-panel";
import { Eye, FileText, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { allowsSaleAction } from "@speego/shared";
import type { CrmContacts, DirectContractCosts, PageInfo } from "@speego/shared";
import { CrmContactCells, CrmContactHeaders, crmContactColumns } from "../components/crm-contact-columns";
import { ServerPagination, useServerPagination } from "@/components/shared/server-pagination";

import { accountingContractSchema, contractPaymentFlags, contractVndSummary, defaultQuoteBank, directContractCostCurrency, industryCategoryOptions, quoteNotesSchema, quoteOrderSchema, receivedLineInMain, vndRateOf, opsContractSchema, opsStatusOptions, paymentsInMain, quoteCurrencies, remainderAfterPayments, saleContractPaymentSchema, sumByCurrency, totalsInMain, type ContractAmounts, type CrmLane, type IndustryCategory, type MoneyAmount, type QuoteCurrency } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { hasAnyRole } from "@/config/roles";
import { useSession } from "@/features/auth/session-provider";
import {
  clearOpenContractParams,
  OPEN_CONTRACT_EVENT,
  readOpenContractFromUrl,
  type OpenContractDetail,
} from "@/features/notifications/open-contract";
import { useNotificationRefresh } from "@/features/notifications/notifications-changed";
import { FOCUS_ROW_CLASS } from "@/features/notifications/use-focus-row";
import { ApiError, api } from "@/lib/api";
import { usePolling } from "@/lib/use-polling";
import { clipboardImageFiles } from "@/lib/clipboard-image";
import { uploadImageFiles } from "@/lib/upload-image";
import { formatMoney, formatMoneyGrouped, formatMoneyInput, parseMoneyInput } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Role } from "@/types/role";
import { ContractDocDialog } from "./contract-doc-dialog";
import { DirectContractCreateDialog } from "./direct-contract-create-dialog";
import { useExcelImport } from "./excel-import";
import { crmPath, LaneSwitch, useCrmLane } from "./lane";
import { SaleFilter } from "./sale-filter";
import { CustomerKindTabs, dateRangeError, FilterSelect, ListSearchBar, searchParams, useAppliedSearch } from "./list-search-bar";
import { RowMenu } from "./row-menu";
import { TableHScroll } from "./table-h-scroll";
import { labelOf, type QuoteRecord } from "./types";

export type ContractPaymentLine = {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  paidOn: string | null;
  note: string;
  images: string[];
};

export type ContractConfirmationLine = {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  note: string;
  images: string[];
};

export type ContractRecord = {
  saleOwnerId?: string | null;
  contacts?: CrmContacts;
  id: string;
  code: string;
  lane: CrmLane;
  quoteId: string | null;
  quoteCode: string | null;
  quoteDesk: "sourcing" | "logistics" | null;
  customerName: string;
  saleName: string | null;
  shipTo: string | null;
  product: string | null;
  industry: IndustryCategory | null;
  quantity: number | null;
  currency: QuoteCurrency;
  productValue: number;
  shippingCost: number;
  amounts: ContractAmounts;
  totalValue: number;
  paidAmount: number;
  payments: ContractPaymentLine[];
  balance: number;
  signedOn: string | null;
  dataLakeDate?: string | null;
  opsStatus: string;
  tracking: string;
  trackingInternational: string;
  trackingDomestic: string;
  note1: string;
  note2: string;
  chinaWarehouseOn: string | null;
  containerOn: string | null;
  shipDepartedOn: string | null;
  inTransitOn: string | null;
  arrivalOn: string | null;
  customsClearedOn: string | null;
  deliveryOn: string | null;
  sentToAccountingAt: string | null;
  sentToOpsAt: string | null;
  confirmedBackAt: string | null;
  confirmedAmount: number | null;
  accountingStatus: string | null;
  /** Giá gốc trả agent (chỉ Kế toán nhận từ server, không in). */
  agentCost?: { label: string; currency: string; amount: number }[];
  directCosts?: DirectContractCosts;
  confirmations: ContractConfirmationLine[];
  images: string[];
  createdAt: string;
  updatedAt: string;
};

/**
 * `exchangeRate` của một lần thu: 1 đơn vị tiền hợp đồng = bao nhiêu đơn vị loại tiền nhận (HĐ USD, nhận VND: 25.500).
 * Hợp đồng tính bằng VND thì ngược lại: 1 đơn vị loại tiền nhận = bao nhiêu VND.
 */
type PaymentDraft = { amount: string; currency: string; exchangeRate: string; paidOn: string; note: string; images: string[] };
type ConfirmationDraft = { amount: string; currency: string; exchangeRate: string; note: string; images: string[] };

function emptyPaymentDraft(currency: string): PaymentDraft {
  return { amount: "", currency, exchangeRate: "", paidOn: "", note: "", images: [] };
}

function emptyConfirmationDraft(currency: string): ConfirmationDraft {
  return { amount: "", currency, exchangeRate: "", note: "", images: [] };
}

/** Nhãn ô tỷ giá của một lần thu theo loại tiền hợp đồng và loại tiền nhận. */
function rateLabel(main: string, currency: string): string {
  return main === "VND" ? `1 ${currency} = ? VND` : `1 ${main} = ? ${currency}`;
}

function rateText(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

function rateValue(value: string): number | null {
  const parsed = parseMoneyInput(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

/** Tỷ giá lần xác nhận hiển thị theo VND: 1 đơn vị loại tiền nhận = ? VND. */
function confirmationVndRate(line: ContractConfirmationLine, main: string, mainVnd: number | null): string {
  const currency = line.currency || main;
  if (currency === "VND" || currency === main || line.exchangeRate == null) return currency === main && currency !== "VND" ? "" : rateText(line.exchangeRate);
  if (main === "VND") return rateText(line.exchangeRate);
  return mainVnd ? rateText(Math.round(mainVnd / line.exchangeRate * 10000) / 10000) : "";
}

function confirmationDraftsFrom(contract: ContractRecord): ConfirmationDraft[] {
  const mainVnd = vndRateOf(contract.currency, enteredAmounts(contract).vndRates);
  if (contract.confirmations?.length) {
    return contract.confirmations.map((line) => ({
      amount: formatMoneyGrouped(line.amount),
      currency: line.currency || contract.currency,
      exchangeRate: confirmationVndRate(line, contract.currency, mainVnd),
      note: line.note ?? "",
      images: line.images ?? [],
    }));
  }
  if (contract.confirmedAmount != null && contract.confirmedAmount > 0) {
    return [{ amount: formatMoneyGrouped(contract.confirmedAmount), currency: contract.currency, exchangeRate: "", note: "", images: contract.images.slice() }];
  }
  return [emptyConfirmationDraft(contract.currency)];
}

function paymentDraftsFrom(contract: ContractRecord): PaymentDraft[] {
  if (contract.payments?.length) {
    return contract.payments.map((line) => ({
      amount: formatMoneyGrouped(line.amount),
      currency: line.currency || contract.currency,
      exchangeRate: rateText(line.exchangeRate),
      paidOn: line.paidOn ?? "",
      note: line.note ?? "",
      images: line.images ?? [],
    }));
  }
  if (contract.paidAmount > 0) {
    return [{ amount: formatMoneyGrouped(contract.paidAmount), currency: contract.currency, exchangeRate: "", paidOn: "", note: "", images: contract.images.slice() }];
  }
  return [emptyPaymentDraft(contract.currency)];
}

function billImagesOf(row: ContractRecord): string[] {
  const fromPayments = (row.payments ?? []).flatMap((line) => line.images ?? []);
  return fromPayments.length > 0 ? fromPayments : row.images;
}

function readSeenMap(userId: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`speego.contract-seen.${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, at]) => (typeof at === "string" ? [[id, at]] : [])),
    );
  } catch {
    return {};
  }
}

function writeSeenMap(userId: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(`speego.contract-seen.${userId}`, JSON.stringify(map));
}

/** Lần đầu mở trang: đánh dấu các hợp đồng hiện có đã xem để không tô vàng cả danh sách cũ. */
function seedSeenIfNeeded(userId: string, rows: ContractRecord[]): Record<string, string> {
  if (typeof window === "undefined") return {};
  const flagKey = `speego.contract-seen.${userId}.seeded`;
  const current = readSeenMap(userId);
  if (window.localStorage.getItem(flagKey)) return current;
  const now = new Date().toISOString();
  const next = { ...current };
  for (const row of rows) {
    if (!next[row.id]) next[row.id] = row.updatedAt || row.createdAt || now;
  }
  writeSeenMap(userId, next);
  window.localStorage.setItem(flagKey, "1");
  return next;
}

const accountingStatusOptions = [
  ["DA_HOAN_THANH_COC", "Đã hoàn thành cọc"],
  ["DA_HOAN_THANH_THANH_TOAN", "Đã hoàn thành thanh toán"],
  ["CHUA_HOAN_THANH_COC", "Chưa hoàn thành cọc"],
  ["CHUA_HOAN_THANH_THANH_TOAN", "Chưa hoàn thành thanh toán"],
] as const;

const opsRoles: Role[] = ["admin", "van-hanh", "sourcing"];
const accountingRoles: Role[] = ["admin", "ke-toan"];
const saleRoles: Role[] = ["admin", "sale-vn", "sale-vn-lead", "sale-global", "sale-global-lead"];
const quoteDeskLabels = { sourcing: "Sourcing", logistics: "Logistics" };

function enteredAmounts(row: ContractRecord): ContractAmounts {
  if (row.amounts?.product && row.amounts.shipping) return row.amounts;
  return {
    product: [{ currency: row.currency, amount: row.productValue }],
    shipping: [{ currency: row.currency, amount: row.shippingCost }],
    vndRates: row.amounts?.vndRates,
  };
}

/** Hợp đồng import thiếu ma_bao_gia: dựng stub báo giá từ chính dòng hợp đồng để vẫn mở dialog in/DOCX. */
function quoteStubFromContract(row: ContractRecord): QuoteRecord {
  const product = row.product?.trim() || "Đơn hàng";
  return {
    id: row.id,
    code: row.quoteCode || row.code,
    potentialId: "",
    leadCode: "",
    customerName: row.customerName,
    companyName: row.customerName,
    address: null,
    phone: null,
    email: null,
    customerKind: null,
    quoteWorkflow: "COMBINED",
    customerType: null,
    brand: null,
    potential: null,
    careChannel: null,
    classification: null,
    goods: row.product,
    industry: row.industry,
    nonCloseReason: null,
    quantityNote: row.quantity == null ? null : String(row.quantity),
    saleNote: null,
    packSpec: null,
    packageDimensions: null,
    weightKg: null,
    logisticsClass: null,
    shippingMode: null,
    shipFromAddress: null,
    shipToAddress: row.shipTo,
    messCode: null,
    linkMess: null,
    templateId: null,
    templateName: null,
    opsNote: null,
    quoteStatus: "DA_CO_BAO_GIA",
    contractStatus: "DA_TAO",
    orders: [quoteOrderSchema.parse({
      id: row.id,
      name: product,
      selected: true,
      currency: row.currency,
      lines: [{
        stt: "1",
        productName: product,
        quantity: row.quantity,
        pricePerSet: row.productValue,
        lineTotal: row.productValue,
        weightKg: null,
        spec: "",
        note: "",
      }],
    })],
    notes: quoteNotesSchema.parse({ totalLabel: "", weightNote: "", validityNote: "", deposit: [] }),
    bank: defaultQuoteBank,
    sentQuote: null,
    logisticsQuoteId: null,
    logisticsSheet: null,
    sourcingContext: null,
    requirements: null,
    requirementImages: [],
    createdAt: row.createdAt,
  };
}

function documentAmounts(row: ContractRecord) {
  const amounts = enteredAmounts(row);
  const productValue = amounts.product.find((item) => item.currency === row.currency)?.amount ?? row.productValue;
  const shippingCost = amounts.shipping.find((item) => item.currency === row.currency)?.amount ?? 0;
  return { currency: row.currency, productValue, shippingCost, totalValue: productValue + shippingCost };
}

/** Có `main`: khoản ngoại tệ đã quy đổi hiện thêm một dòng bên dưới theo loại tiền chính của hợp đồng. */
function MoneyStack({ lines, main }: { lines: MoneyAmount[]; main?: string }) {
  if (lines.length === 0) return <>—</>;
  return (
    <span className="inline-flex flex-col gap-0.5 align-top">
      {lines.map((line) => (
        <span key={line.currency} className="inline-flex flex-col">
          <span>{formatMoney(line.amount, line.currency)}</span>
          {main && line.currency !== main && line.converted != null && (
            <span className="text-muted-foreground">Quy đổi {formatMoney(line.converted, main as QuoteCurrency)}</span>
          )}
        </span>
      ))}
    </span>
  );
}

/** Số tiền quy đổi VND; thiếu tỷ giá thì hiện số theo loại tiền gốc và nhắc nhập tỷ giá. */
function VndMoney({ vnd, fallback }: { vnd: number | null; fallback: MoneyAmount[] }) {
  if (vnd != null) return <>{formatMoney(vnd, "VND")}</>;
  if (fallback.length === 0) return <>—</>;
  return (
    <span className="inline-flex flex-col gap-0.5 align-top">
      <MoneyStack lines={fallback} />
      <span className="text-xs text-warning">Chưa có tỷ giá VND</span>
    </span>
  );
}

/** Số liệu VND của hợp đồng trên danh sách: tổng Sourcing, Logistics, tổng, đã thu, còn lại. */
function rowVnd(row: ContractRecord) {
  const amounts = enteredAmounts(row);
  const paidLines = row.payments?.length ? row.payments : row.paidAmount > 0 ? [{ currency: row.currency, amount: row.paidAmount }] : [];
  const summary = contractVndSummary(amounts, paidLines, row.currency);
  return { amounts, paidLines, summary };
}

function shownStamp(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN");
}

function handoffLines(mode: "sale" | "ops" | "accounting", row: ContractRecord): string[] {
  if (mode === "ops") {
    return [
      row.sentToOpsAt ? `Sale gửi lại ${shownStamp(row.sentToOpsAt)}` : "",
      row.confirmedBackAt ? `Kế toán gửi lại ${shownStamp(row.confirmedBackAt)}` : "",
    ].filter(Boolean);
  }
  if (mode === "accounting") {
    return row.sentToAccountingAt ? [`Vận hành gửi lại ${shownStamp(row.sentToAccountingAt)}`] : [];
  }
  return row.confirmedBackAt ? [`Kế toán gửi lại ${shownStamp(row.confirmedBackAt)}`] : [];
}

function shownDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return value.length <= 10 ? value.split("-").reverse().join("/") : date.toLocaleDateString("vi-VN");
}

function FlagCell({ active, tone, label }: { active: boolean; tone: "success" | "danger"; label: string }) {
  if (!active) return <span className="text-muted-foreground">—</span>;
  return <StatusBadge tone={tone} className="max-w-full whitespace-normal text-left leading-snug">{label}</StatusBadge>;
}

function opsStatusTone(status: string | null | undefined): "success" | "warning" | "danger" | "info" | "neutral" {
  switch (status) {
    case "Hoàn thành":
      return "success";
    case "Hủy đơn":
      return "danger";
    case "Đang sản xuất":
    case "Đang vận chuyển":
    case "Đợi check cọc":
      return "warning";
    case "Hợp đồng":
    case "Đặt cọc":
    case "Hàng mẫu":
      return "info";
    default:
      return "neutral";
  }
}

function accountingStatusTone(status: string | null | undefined, pendingSend: boolean): "success" | "warning" | "danger" | "info" | "neutral" {
  if (pendingSend) return "warning";
  switch (status) {
    case "DA_HOAN_THANH_COC":
    case "DA_HOAN_THANH_THANH_TOAN":
      return "success";
    case "CHUA_HOAN_THANH_COC":
    case "CHUA_HOAN_THANH_THANH_TOAN":
      return "danger";
    default:
      return "neutral";
  }
}

const contractImageOptions = { maxEdge: 280, quality: 0.72, maxChars: 90_000 } as const;

export function ContractsLiveView({
  lane: fixedLane,
  mode,
}: {
  lane?: CrmLane;
  mode: "sale" | "ops" | "accounting";
}) {
  const user = useSession();
  const { lane, canPick, setLane } = useCrmLane(fixedLane);
  const isAdmin = user.role === "admin";
  const canOps = hasAnyRole(user, opsRoles) && (mode === "ops" || isAdmin);
  const canAccounting = hasAnyRole(user, accountingRoles) && (mode === "accounting" || isAdmin);
  const canSale = mode === "sale" && hasAnyRole(user, saleRoles);
  const canResend = canSale || canOps || canAccounting;
  const canCreate = mode === "sale" && allowsSaleAction(user, lane, "contract.create", canSale);
  const canEditSale = (row: ContractRecord) => mode === "sale" && allowsSaleAction(user, lane, "contract.edit", canSale, row);
  const canEditContract = (row: ContractRecord) => canEditSale(row) && (!row.containerOn || row.containerOn >= new Date().toISOString().slice(0, 10));
  const loadVersion = useRef(0);
  const loadedListPath = useRef<string | null>(null);
  const [rows, setRows] = useState<ContractRecord[]>([]);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [selected, setSelected] = useState<ContractRecord | null>(null);
  const [wpAccountContract, setWpAccountContract] = useState<ContractRecord | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ContractRecord | null>(null);
  const [printing, setPrinting] = useState<{ row: ContractRecord; quote: QuoteRecord } | null>(null);
  const printContract = async (row: ContractRecord) => {
    try {
      if (!row.quoteId) {
        setPrinting({ row, quote: quoteStubFromContract(row) });
        return;
      }
      const body = await api<{ quote: QuoteRecord }>(crmPath(`/api/crm/quotes/${row.quoteId}/contract-source`, lane));
      setPrinting({ row, quote: body.quote });
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : "Không tải được báo giá của hợp đồng");
    }
  };
  const [billPreview, setBillPreview] = useState<{ code: string; images: string[] } | null>(null);
  const [, setSeen] = useState<Record<string, string>>(() => readSeenMap(user.id));
  const [listLoading, setListLoading] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusLane, setFocusLane] = useState<CrmLane | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const filters = useAppliedSearch({ q: "", from: "", to: "", opsStatus: "", accountingStatus: "", customerKind: "", payment: "", saleId: "" });
  const paging = useServerPagination(lane + JSON.stringify(filters.applied) + mode, "contract");
  const { query: pageQuery, receive: receivePage } = paging;
  const shown = listLoading ? [] : rows;
  const opsStatusFilterOptions = opsStatusOptions.map((status) => [status, status] as const);

  useEffect(() => {
    setSeen(readSeenMap(user.id));
  }, [user.id]);

  const requestOpenContract = useCallback((detail: OpenContractDetail) => {
    if (detail.refType && detail.refType !== "contract") return;
    setFocusId(detail.id);
    setHighlightId(null);
    if (detail.lane && canPick) {
      if (detail.lane !== lane) setListLoading(true);
      setFocusLane(detail.lane);
      setLane(detail.lane);
      return;
    }
    setFocusLane(null);
  }, [canPick, lane, setLane]);

  useEffect(() => {
    const fromUrl = readOpenContractFromUrl();
    if (fromUrl) requestOpenContract(fromUrl);
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenContractDetail>).detail;
      if (detail?.id) requestOpenContract(detail);
    };
    window.addEventListener(OPEN_CONTRACT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_CONTRACT_EVENT, onOpen);
  }, [requestOpenContract]);

  const markSeen = useCallback((row: ContractRecord) => {
    const at = new Date().toISOString();
    setSeen((current) => {
      const next = { ...current, [row.id]: at };
      writeSeenMap(user.id, next);
      return next;
    });
  }, [user.id]);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    const rangeError = dateRangeError(filters.applied.from, filters.applied.to);
    if (rangeError) {
      setError(rangeError);
      setListLoading(false);
      return;
    }
    setError(undefined);
    try {
      const path = crmPath(`/api/crm/contracts?view=${mode}`, lane);
      const query = searchParams(filters.applied, {
        opsStatus: filters.applied.opsStatus,
        accountingStatus: filters.applied.accountingStatus,
        customerKind: filters.applied.customerKind,
        payment: filters.applied.payment,
        saleId: filters.applied.saleId,
      });
      const listPath = `${path}${query}${pageQuery}`;
      // Keep the current records visible when refreshing the same list.
      setListLoading(loadedListPath.current !== listPath);
      const body = await api<{ contracts: ContractRecord[]; pagination: PageInfo }>(listPath);
      if (version !== loadVersion.current) return;
      loadedListPath.current = listPath;
      setRows(body.contracts);
      receivePage(body.pagination);
      if (mode === "sale") setSeen(seedSeenIfNeeded(user.id, body.contracts));
    } catch (cause) {
      if (version === loadVersion.current) setError(cause instanceof ApiError ? cause.message : "Không tải được hợp đồng");
    } finally {
      if (version === loadVersion.current) setListLoading(false);
    }
  }, [filters.applied, lane, mode, user.id, pageQuery, receivePage]);

  const excel = useExcelImport({ kind: "contracts", lane, allLanes: canPick, enabled: canSale, onDone: () => { void load(); } });

  useEffect(() => { load(); }, [load]);
  /** Sale, vận hành hoặc kế toán gửi qua lại: tải lại mỗi 30 giây và ngay khi có thông báo mới. */
  usePolling(() => { void load(); });
  useNotificationRefresh(load);

  useEffect(() => {
    if (!focusId || listLoading) return;
    if (focusLane && lane !== focusLane) return;
    const row = rows.find((item) => item.id === focusId);
    if (row) {
      setNotice(undefined);
      markSeen(row);
      setHighlightId(row.id);
      setSelected(row);
      setFocusId(null);
      setFocusLane(null);
      clearOpenContractParams();
      return;
    }
    setError("Không tìm thấy hợp đồng được thông báo trong danh sách hiện tại.");
    setFocusId(null);
    setFocusLane(null);
    clearOpenContractParams();
  }, [focusId, focusLane, lane, listLoading, markSeen, rows]);

  useEffect(() => {
    if (!highlightId) return;
    const scroll = () => {
      document.querySelector(`[data-row-id="${CSS.escape(highlightId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    };
    const start = window.setTimeout(scroll, 40);
    const clear = window.setTimeout(() => setHighlightId(null), 8000);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(clear);
    };
  }, [highlightId]);

  const resend = async (row: ContractRecord, target?: "ops" | "accounting" | "parties") => {
    const to = target ?? (mode === "accounting" ? "parties" : "accounting");
    const message = to === "ops"
      ? `Đã gửi lại hợp đồng ${row.code} cho Vận hành.`
      : to === "accounting"
        ? `Đã gửi lại hợp đồng ${row.code} cho Kế toán.`
        : `Đã gửi lại hợp đồng ${row.code} cho Sale và Vận hành.`;
    setError(undefined);
    try {
      const body = await api<{ contract: ContractRecord }>(`${crmPath(`/api/crm/contracts/${row.id}/resend`, lane)}&to=${to}`, { method: "POST" });
      setSelected((current) => current?.id === body.contract.id ? body.contract : current);
      setNotice(message);
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không gửi lại được hợp đồng");
    }
  };

  return (
    <>
      <PageHeader
        title="Hợp đồng"
        description={
          mode === "accounting"
            ? "Toàn bộ hợp đồng để đối soát thanh toán, gồm cả hợp đồng chưa gửi sang kế toán."
            : lane === "vn" ? "Hợp đồng tuyến Việt Nam." : "Hợp đồng tuyến Global."
        }
        actions={
          <>
            {canPick ? <LaneSwitch lane={lane} onChange={setLane} /> : null}
            {canCreate && <Button type="button" onClick={() => setCreating(true)}><Plus />Tạo hợp đồng trực tiếp</Button>}
            {excel.buttons}
          </>
        }
      />
      {notice && <InlineAlert tone="success" className="mb-4">{notice}</InlineAlert>}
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
        dateLabel="Từ ngày ký / ngày dữ liệu cũ"
        searchPlaceholder="Tìm mọi trường: mã, khách, sản phẩm, trạng thái, tracking, ghi chú…"
      >
        <SaleFilter id="contract-sale" lane={lane} value={filters.draft.saleId} onChange={(value) => filters.set("saleId", value)} />
        <FilterSelect id="contract-ops-status" label="Trạng thái vận hành" value={filters.draft.opsStatus} onChange={(value) => filters.set("opsStatus", value)} options={opsStatusFilterOptions} />
        <FilterSelect id="contract-accounting-status" label="Trạng thái kế toán" value={filters.draft.accountingStatus} onChange={(value) => filters.set("accountingStatus", value)} options={accountingStatusOptions} />
        <FilterSelect id="contract-payment-filter" label="Thanh toán" value={filters.draft.payment} onChange={(value) => filters.set("payment", value)} options={[["outstanding", "Khách còn thiếu tiền"]]} />
      </ListSearchBar>
      <TableHScroll className="-mx-1 overscroll-x-contain" stickyIdentity>
        <table className="w-max min-w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-3 py-2 font-medium whitespace-nowrap">Mã</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Ngày ký / ngày dữ liệu cũ</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Khách</th>
              <CrmContactHeaders />
              <th className="px-3 py-2 font-medium whitespace-nowrap">Báo giá</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Loại đơn</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Sản phẩm</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Ngành hàng</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Tổng tiền Sourcing</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Tổng tiền Logistics</th>
              {mode === "accounting" && <><th className="px-3 py-2 font-medium whitespace-nowrap">Giá gốc hàng hóa</th><th className="px-3 py-2 font-medium whitespace-nowrap">Giá gốc vận chuyển</th></>}
              <th className="px-3 py-2 font-medium whitespace-nowrap">Tổng giá trị</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Đã thanh toán</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Ảnh bill</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Còn lại</th>
              <th className="min-w-40 px-3 py-2 font-medium whitespace-nowrap">Dục thanh toán để giao hàng</th>
              <th className="min-w-36 px-3 py-2 font-medium whitespace-nowrap">Đủ điều kiện đi hàng</th>
              <th className="min-w-36 px-3 py-2 font-medium whitespace-nowrap">Đủ điều kiện giao hàng</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Mã tracking</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Vận hành</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Kế toán</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Gửi lại</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={23 + crmContactColumns.length} className="px-3 py-8 text-center text-muted-foreground">{listLoading ? "Đang tải…" : filters.active ? "Không có kết quả." : "Chưa có hợp đồng."}</td></tr>
            )}
            {shown.map((row) => {
              const { amounts, paidLines, summary } = rowVnd(row);
              const totals = totalsInMain(amounts, row.currency);
              const paidTotals = sumByCurrency([paidLines]);
              const remainders = remainderAfterPayments(totals, paymentsInMain(paidLines, amounts, row.currency));
              const flags = contractPaymentFlags({
                totalValue: row.totalValue,
                confirmedAmount: row.confirmedAmount,
                paidAmount: row.paidAmount,
                balance: row.balance,
                deliveryOn: row.deliveryOn,
                accountingStatus: row.accountingStatus,
                opsStatus: row.opsStatus,
              });
              return (
              <tr
                key={row.id}
                data-row-id={row.id}
                className={cn(
                  "border-b last:border-0 align-top",
                  highlightId === row.id && FOCUS_ROW_CLASS,
                )}
              >
                <td className="px-3 py-3 font-medium whitespace-nowrap">{row.code}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {shownDate(row.dataLakeDate ?? row.signedOn)}{row.dataLakeDate ? " · Data-lake" : ""}
                </td>
                <td className="px-3 py-3 whitespace-nowrap" title={row.customerName}>{row.customerName}</td>
                <CrmContactCells contacts={row.contacts ?? { sale: row.saleName, sourcing: null, operations: null }} />
                <td className="px-3 py-3 whitespace-nowrap">{row.quoteCode || "—"}</td>
                <td className="px-3 py-3 whitespace-nowrap">{row.quoteDesk ? quoteDeskLabels[row.quoteDesk] : row.quoteId ? "Chưa xác định" : "Trực tiếp"}</td>
                <td className="max-w-48 truncate px-3 py-3" title={row.product ?? undefined}>{row.product || "—"}</td>
                <td className="max-w-56 truncate px-3 py-3" title={industryCategoryOptions.find(([value]) => value === row.industry)?.[1]}>{industryCategoryOptions.find(([value]) => value === row.industry)?.[1] || "—"}</td>
                <td className="px-3 py-3 whitespace-nowrap"><VndMoney vnd={summary.product} fallback={amounts.product} /></td>
                <td className="px-3 py-3 whitespace-nowrap"><VndMoney vnd={summary.shipping} fallback={amounts.shipping} /></td>
                {mode === "accounting" && ["Giá gốc hàng", "Giá gốc vận chuyển"].map((label) => <td key={label} className="px-3 py-3 whitespace-nowrap">{row.agentCost?.filter((cost) => cost.label === label).map((cost) => `${formatMoneyGrouped(cost.amount)} ${cost.currency}`).join(" + ") || "—"}</td>)}
                <td className="px-3 py-3 whitespace-nowrap"><VndMoney vnd={summary.total} fallback={totals} /></td>
                <td className="px-3 py-3 whitespace-nowrap"><VndMoney vnd={paidLines.length === 0 ? null : summary.received} fallback={paidTotals} /></td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {(() => {
                    const bills = billImagesOf(row);
                    if (bills.length === 0) return "—";
                    return (
                      <button
                        type="button"
                        className="text-sm font-medium text-primary hover:underline"
                        onClick={() => setBillPreview({ code: row.code, images: bills })}
                      >
                        {bills.length} bill
                      </button>
                    );
                  })()}
                </td>
                <td className="px-3 py-3 whitespace-nowrap"><VndMoney vnd={summary.remaining} fallback={remainders} /></td>
                <td className="min-w-40 px-3 py-3">
                  <FlagCell active={flags.urgePayment} tone="danger" label={flags.urgePaymentLabel} />
                </td>
                <td className="min-w-36 px-3 py-3">
                  <FlagCell active={flags.eligibleToShip} tone="success" label={flags.eligibleToShipLabel} />
                </td>
                <td className="min-w-36 px-3 py-3">
                  <FlagCell active={flags.eligibleToDeliver} tone="success" label={flags.eligibleToDeliverLabel} />
                </td>
                <td className="px-3 py-3 whitespace-nowrap" title={row.tracking || undefined}>{row.tracking || "—"}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {row.opsStatus
                    ? <StatusBadge tone={opsStatusTone(row.opsStatus)}>{row.opsStatus}</StatusBadge>
                    : <span className="text-muted-foreground">—</span>}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {(() => {
                    const pendingSend = !row.sentToAccountingAt;
                    const label = pendingSend
                      ? "Chưa gửi"
                      : labelOf(accountingStatusOptions, row.accountingStatus);
                    if (!label) return <span className="text-muted-foreground">—</span>;
                    return (
                      <StatusBadge tone={accountingStatusTone(row.accountingStatus, pendingSend)}>
                        {label}
                      </StatusBadge>
                    );
                  })()}
                </td>
                <td className="px-3 py-3">
                  {handoffLines(mode, row).length === 0 ? "—" : handoffLines(mode, row).map((line) => <p key={line}>{line}</p>)}
                </td>
                <td className="px-3 py-3">
                  <RowMenu
                    label={`Thao tác ${row.code}`}
                    items={[
                      {key: "speegocorp-account", label: "Cập nhật khách hàng", icon: <Eye />, onClick: () => setWpAccountContract(row)},
                      ...(mode === "accounting" ? [{
                        key: "view",
                        label: "Xem",
                        icon: <Eye />,
                        onClick: () => {
                          setNotice(undefined);
                          markSeen(row);
                          setSelected(row);
                        },
                      }] : []),
                      {
                        key: "open",
                        label: canEditSale(row) || canOps || canAccounting ? "Cập nhật" : "Xem",
                        icon: canEditSale(row) || canOps || canAccounting ? <Pencil /> : <Eye />,
                        onClick: () => {
                          setNotice(undefined);
                          markSeen(row);
                          setSelected(row);
                        },
                      },
                      ...(canEditContract(row) ? [{
                        key: "edit-direct",
                        label: "Sửa thông tin hợp đồng",
                        icon: <Pencil />,
                        onClick: () => setEditing(row),
                      }] : []),
                      ...(canSale ? [{
                        key: "print",
                        label: "In hợp đồng",
                        icon: <FileText />,
                        onClick: () => { void printContract(row); },
                      }] : []),
                      ...(canSale ? [{
                        key: "resend-ops",
                        label: "Gửi lại cho Vận hành",
                        icon: <Send />,
                        onClick: () => { void resend(row, "ops"); },
                      }] : []),
                      ...(canResend && (mode !== "accounting" || row.sentToAccountingAt) ? [{
                        key: "resend",
                        label: mode === "accounting" ? "Gửi lại cho Sale và Vận hành" : "Gửi lại cho Kế toán",
                        icon: <Send />,
                        onClick: () => { void resend(row); },
                      }] : []),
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
      {creating && canCreate && <DirectContractCreateDialog
        lane={lane}
        onClose={() => setCreating(false)}
        onCreated={(contract) => {
          setCreating(false);
          setNotice(`Đã tạo hợp đồng ${contract.code}`);
          markSeen(contract);
          setSelected(contract);
          void load();
        }}
      />}
      {editing && canEditSale(editing) && <DirectContractCreateDialog
        lane={editing.lane}
        contract={editing}
        onClose={() => setEditing(null)}
        onCreated={(contract) => {
          setEditing(null);
          setNotice(`Đã cập nhật hợp đồng ${contract.code}`);
          markSeen(contract);
          if (selected?.id === contract.id) setSelected(contract);
          void load();
        }}
      />}
      {printing && (
        <ContractDocDialog
          code={printing.row.code}
          quote={printing.quote}
          amounts={documentAmounts(printing.row)}
          onClose={() => setPrinting(null)}
        />
      )}
      <Dialog open={wpAccountContract !== null} onOpenChange={(open) => { if (!open) setWpAccountContract(null); }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader><DialogTitle>Tài khoản Speegocorp · {wpAccountContract?.code}</DialogTitle></DialogHeader>
          {wpAccountContract && <WpAccountPanel key={wpAccountContract.id} contractId={wpAccountContract.id} canManage={canSale || canOps} />}
        </DialogContent>
      </Dialog>
      <Dialog open={billPreview !== null} onOpenChange={(open) => { if (!open) setBillPreview(null); }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              Ảnh bill{billPreview ? ` · ${billPreview.code} (${billPreview.images.length})` : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="grid max-h-[70vh] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
            {billPreview?.images.map((image, index) => (
              <a key={`${billPreview.code}-preview-${index}`} href={image} target="_blank" rel="noreferrer" className="block">
                <img src={image} alt={`Bill ${index + 1}`} className="h-40 w-full rounded-md border object-cover" />
              </a>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBillPreview(null)}>Đóng</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {selected && (
        <ContractDialog
          key={selected.id}
          contract={selected}
          aggregatePayments={mode === "accounting"}
          canSale={canEditSale(selected)}
          canOps={canOps}
          canAccounting={canAccounting}
          canResend={canResend}
          onClose={() => setSelected(null)}
          onResend={(contract) => resend(contract)}
          onEditDirect={!selected.quoteId && canEditContract(selected) ? () => {
            setSelected(null);
            setEditing(selected);
          } : undefined}
          onSaved={(contract, message) => {
            markSeen(contract);
            setSelected((current) => current?.id === contract.id
              ? { ...contract, agentCost: contract.agentCost ?? current.agentCost }
              : contract);
            setNotice(message);
            load();
          }}
        />
      )}
    </>
  );
}

/** Ngoài danh sách chỉ hiện VND; chưa có tỷ giá để đổi sang VND thì hiện chữ vàng. */
function VndOnly({ value }: { value: number | null }) {
  if (value == null) return <span className="text-warning">Chưa có tỷ giá VND</span>;
  return <>{formatMoney(value, "VND")}</>;
}

function numberValue(value: string): number | null {
  return parseMoneyInput(value);
}

function ContractDialog({
  contract,
  aggregatePayments,
  canSale,
  canOps,
  canAccounting,
  canResend,
  onClose,
  onSaved,
  onResend,
  onEditDirect,
}: {
  contract: ContractRecord;
  aggregatePayments: boolean;
  canSale: boolean;
  canOps: boolean;
  canAccounting: boolean;
  canResend: boolean;
  onClose: () => void;
  onSaved: (contract: ContractRecord, message: string) => void;
  onResend: (contract: ContractRecord) => Promise<void>;
  onEditDirect?: () => void;
}) {
  const [payments, setPayments] = useState<PaymentDraft[]>(() => paymentDraftsFrom(contract));
  const [opsStatus, setOpsStatus] = useState(contract.opsStatus);
  // Giá gốc: số Vận hành đã nhập, chưa nhập thì lấy sẵn theo báo giá. Sửa là ghi đè cho hợp đồng này.
  const quoteGoods = contract.agentCost?.find((cost) => cost.label === "Giá gốc hàng");
  const quoteShipping = contract.agentCost?.find((cost) => cost.label === "Giá gốc vận chuyển");
  const [goodsCost, setGoodsCost] = useState<number | null>(contract.directCosts?.goods ?? quoteGoods?.amount ?? null);
  const [shippingCost, setShippingCost] = useState<number | null>(contract.directCosts?.shipping ?? quoteShipping?.amount ?? null);
  const [goodsCurrency, setGoodsCurrency] = useState<string>(contract.directCosts?.goods != null ? contract.directCosts.currency : quoteGoods?.currency ?? directContractCostCurrency(contract.directCosts));
  const [shippingCurrency, setShippingCurrency] = useState<string>(contract.directCosts?.shipping != null ? contract.directCosts.shippingCurrency ?? contract.directCosts.currency : quoteShipping?.currency ?? directContractCostCurrency(contract.directCosts));
  const [costsEdited, setCostsEdited] = useState(false);
  const canEditOpsCosts = canOps;
  const costCurrency = goodsCurrency;
  const [trackingInternational, setTrackingInternational] = useState(contract.trackingInternational || contract.tracking);
  const [trackingDomestic, setTrackingDomestic] = useState(contract.trackingDomestic);
  const [note1, setNote1] = useState(contract.note1);
  const [note2, setNote2] = useState(contract.note2);
  const [chinaWarehouseOn, setChinaWarehouseOn] = useState(contract.chinaWarehouseOn ?? "");
  const [containerOn, setContainerOn] = useState(contract.containerOn ?? "");
  const [shipDepartedOn, setShipDepartedOn] = useState(contract.shipDepartedOn ?? "");
  const [arrivalOn, setArrivalOn] = useState(contract.arrivalOn ?? "");
  const [customsClearedOn, setCustomsClearedOn] = useState(contract.customsClearedOn ?? "");
  const [deliveryOn, setDeliveryOn] = useState(contract.deliveryOn ?? "");
  const [confirmations, setConfirmations] = useState<ConfirmationDraft[]>(() => confirmationDraftsFrom(contract));
  const [accountingStatus, setAccountingStatus] = useState(contract.accountingStatus ?? "");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const [opsReviewSent, setOpsReviewSent] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string>();
  const savedAmounts = enteredAmounts(contract);
  /** Tỷ giá quy đổi VND cho từng loại tiền ngoại tệ của hợp đồng (Sale sửa được). */
  const contractCurrencies = [...new Set([...savedAmounts.product, ...savedAmounts.shipping].map((line) => line.currency))].filter((code) => code !== "VND");
  const hasCosts = contract.directCosts?.goods != null || contract.directCosts?.shipping != null;
  const rateCurrencies = hasCosts
    ? [...new Set([...contractCurrencies, costCurrency, shippingCurrency])].filter((code) => code !== "VND")
    : contractCurrencies;
  const [vndRates, setVndRates] = useState<Record<string, string>>(() => Object.fromEntries(
    rateCurrencies.map((code) => [code, rateText(vndRateOf(code, savedAmounts.vndRates))]),
  ));
  const draftRates = Object.fromEntries(Object.entries(vndRates).flatMap(([code, text]) => {
    const rate = rateValue(text);
    return rate == null ? [] : [[code, rate] as const];
  }));
  const amounts: ContractAmounts = canSale || canAccounting ? { ...savedAmounts, vndRates: { ...(savedAmounts.vndRates ?? {}), ...draftRates } } : savedAmounts;
  const draftPaid = payments.flatMap((line) => {
    const amount = numberValue(line.amount);
    return amount == null ? [] : [{ currency: line.currency || contract.currency, amount, exchangeRate: rateValue(line.exchangeRate) }];
  });
  const savedPaid = contract.payments;
  const paidLines = canSale ? draftPaid : savedPaid;
  const paidInMain = paymentsInMain(paidLines, amounts, contract.currency);
  const paidValue = sumByCurrency([paidInMain]).find((line) => line.currency === contract.currency)?.amount ?? 0;
  /** Tỷ giá hiển thị (1 loại tiền nhận = ? VND) → tỷ giá lưu theo loại tiền hợp đồng. */
  const mainVndRate = vndRateOf(contract.currency, amounts.vndRates);
  const storedRate = (line: ConfirmationDraft): number | null => {
    if (line.currency === contract.currency) return null;
    const vnd = line.currency === "VND" ? 1 : rateValue(line.exchangeRate);
    if (vnd == null) return null;
    if (contract.currency === "VND") return vnd;
    return mainVndRate ? Math.round(mainVndRate / vnd * 1e6) / 1e6 : null;
  };
  const confirmedLines = confirmations.map((line) => ({ amount: numberValue(line.amount) ?? 0, currency: line.currency, exchangeRate: storedRate(line) }));
  const needsAccountingContractRate = contract.totalValue > 0 || confirmedLines.some((line) => line.amount > 0);
  const confirmedValue = sumByCurrency([paymentsInMain(confirmedLines, amounts, contract.currency)])
    .find((line) => line.currency === contract.currency)?.amount ?? 0;
  // Âm = khách trả dư.
  const balanceValue = contract.totalValue - paidValue;
  const amountTotals = totalsInMain(amounts, contract.currency);
  const currencies = amountTotals.map((item) => item.currency).join(", ") || contract.currency;
  const factoryCost = contract.agentCost?.filter((cost) => cost.label === "Giá gốc hàng");
  const freightCost = contract.agentCost?.filter((cost) => cost.label === "Giá gốc vận chuyển");
  const vnd = contractVndSummary(amounts, paidLines, contract.currency);
  /** Ngoài danh sách chỉ hiện VND: chưa có lần thu nào thì là 0 đ, còn thiếu tỷ giá thì null (hiện chữ vàng). */
  const paidVnd = paidLines.some((line) => line.amount > 0) ? vnd.received : 0;
  const confirmedVnd = confirmedLines.some((line) => line.amount > 0) ? contractVndSummary(amounts, confirmedLines, contract.currency).received : 0;
  const lineVnd = (line: { amount: number; currency: string; exchangeRate: number | null }): number | null => {
    if (line.currency === "VND") return Math.round(line.amount);
    const inMain = receivedLineInMain({ ...line, currency: line.currency || contract.currency }, contract.currency);
    const rate = vndRateOf(contract.currency, amounts.vndRates);
    return inMain == null || rate == null ? null : Math.round(inMain * rate);
  };
  const paymentFlags = contractPaymentFlags({
    totalValue: contract.totalValue,
    confirmedAmount: confirmedValue,
    paidAmount: paidValue,
    balance: balanceValue,
    deliveryOn: deliveryOn || null,
    accountingStatus: accountingStatus || contract.accountingStatus,
    opsStatus,
  });
  /** Đổi loại tiền nhận: điền sẵn tỷ giá tham khảo hôm nay (số VND của mỗi loại tiền); không lấy được thì Sale tự nhập. */
  const suggestRate = async (currency: string, apply: (rate: string) => void) => {
    const main = contract.currency;
    if (currency === main) return apply("");
    const vndPer = async (code: string) => code === "VND" ? 1 : (await api<{ rate: number }>(`/api/crm/exchange-rate?currency=${code}`)).rate;
    try {
      const [mainVnd, otherVnd] = await Promise.all([vndPer(main), vndPer(currency)]);
      const rate = main === "VND" ? otherVnd : mainVnd / otherVnd;
      if (Number.isFinite(rate) && rate > 0) apply(formatMoneyGrouped(rate, 4));
    } catch {
      // Không lấy được tỷ giá tham khảo: Sale tự nhập.
    }
  };

  /** Tỷ giá tham khảo hôm nay: 1 đơn vị loại tiền nhận = ? VND. */
  const suggestVndRate = async (currency: string, apply: (rate: string) => void) => {
    if (currency === "VND") return apply("");
    try {
      const rate = (await api<{ rate: number }>(`/api/crm/exchange-rate?currency=${currency}`)).rate;
      if (Number.isFinite(rate) && rate > 0) apply(formatMoneyGrouped(rate, 4));
    } catch {
      // Không lấy được tỷ giá tham khảo: Kế toán tự nhập.
    }
  };

  const updatePayment = (index: number, patch: Partial<PaymentDraft>) => {
    setPayments((current) => current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)));
  };

  const updateConfirmation = (index: number, patch: Partial<ConfirmationDraft>) => {
    setConfirmations((current) => current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)));
  };

  const saveCommercial = async (resendAfter: boolean) => {
    const parsed = saleContractPaymentSchema.safeParse({
      payments: payments.map((line) => {
        const currency = line.currency || contract.currency;
        return {
          amount: numberValue(line.amount) ?? 0,
          currency,
          exchangeRate: currency === contract.currency ? null : rateValue(line.exchangeRate),
          paidOn: line.paidOn,
          note: line.note,
          images: line.images,
        };
      }),
      vndRates: draftRates,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Thông tin thanh toán chưa đúng");
      return;
    }
    const missingRate = parsed.data.payments.find((line, index) => line.amount > 0 && line.currency !== contract.currency && !line.exchangeRate
      && (contract.payments[index]?.amount !== line.amount || contract.payments[index]?.currency !== line.currency));
    if (missingRate) {
      setError(`Nhập tỷ giá (${rateLabel(contract.currency, missingRate.currency)}) cho khoản thanh toán bằng ${missingRate.currency}`);
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const body = await api<{ contract: ContractRecord }>(crmPath(`/api/crm/contracts/${contract.id}/commercial`, contract.lane), {
        method: "PATCH",
        body: JSON.stringify(parsed.data),
      });
      if (resendAfter) await onResend(body.contract);
      else onSaved(body.contract, "Đã lưu thanh toán hợp đồng.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không lưu được thanh toán");
    } finally {
      setPending(false);
    }
  };

  const saveOps = async (resendAfter: boolean) => {
    const parsed = opsContractSchema.safeParse({
      opsStatus, tracking: trackingInternational, trackingInternational, trackingDomestic, note1, note2,
      chinaWarehouseOn, containerOn, shipDepartedOn, arrivalOn, customsClearedOn, deliveryOn,
      ...(canEditOpsCosts && costsEdited ? { directCosts: { currency: goodsCurrency, shippingCurrency, goods: goodsCost, shipping: shippingCost } } : {}),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Thông tin vận hành chưa đúng");
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const body = await api<{ contract: ContractRecord }>(crmPath(`/api/crm/contracts/${contract.id}/ops`, contract.lane), {
        method: "PATCH",
        body: JSON.stringify(parsed.data),
      });
      if (body.contract.directCosts) {
        setGoodsCost(body.contract.directCosts.goods);
        setShippingCost(body.contract.directCosts.shipping);
        setGoodsCurrency(body.contract.directCosts.currency);
        setShippingCurrency(body.contract.directCosts.shippingCurrency ?? body.contract.directCosts.currency);
      }
      setCostsEdited(false);
      if (resendAfter) await onResend(body.contract);
      else onSaved(body.contract, "Đã lưu hợp đồng.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không lưu được hợp đồng");
    } finally {
      setPending(false);
    }
  };

  const saveAccounting = async (resendAfter: boolean) => {
    if (confirmations.some((line) => numberValue(line.amount) == null)) {
      setError("Nhập số tiền xác nhận cho từng lần thanh toán.");
      return;
    }
    const parsed = accountingContractSchema.safeParse({
      accountingStatus,
      vndRates: draftRates,
      confirmations: confirmations.map((line) => ({
        amount: numberValue(line.amount) ?? Number.NaN,
        currency: line.currency,
        exchangeRate: storedRate(line),
        note: line.note,
        images: line.images,
      })),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Thông tin kế toán chưa đúng");
      return;
    }
    const missingRate = confirmations.find((line, index) => parsed.data.confirmations[index].amount > 0
      && line.currency !== "VND" && (line.currency === contract.currency ? !mainVndRate : !rateValue(line.exchangeRate)));
    if (missingRate) {
      setError(`Nhập tỷ giá (1 ${missingRate.currency} = ? VND) cho khoản xác nhận bằng ${missingRate.currency}`);
      return;
    }
    if (needsAccountingContractRate && contract.currency !== "VND" && !mainVndRate) {
      setError(`Nhập tỷ giá quy đổi VND của hợp đồng (1 ${contract.currency} = ? VND)`);
      return;
    }
    setPending(true);
    setError(undefined);
    try {
      const body = await api<{ contract: ContractRecord }>(crmPath(`/api/crm/contracts/${contract.id}/accounting`, contract.lane), {
        method: "PATCH",
        body: JSON.stringify(parsed.data),
      });
      if (resendAfter) await onResend(body.contract);
      else onSaved(body.contract, "Đã lưu xác nhận của Kế toán.");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không lưu được xác nhận");
    } finally {
      setPending(false);
    }
  };

  const sendAccountingFeedback = async () => {
    const message = feedback.trim();
    if (!message || pending) return;
    setPending(true);
    setFeedbackError(undefined);
    try {
      await api(crmPath(`/api/crm/contracts/${contract.id}/accounting-feedback`, contract.lane), {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      setFeedback("");
      setFeedbackOpen(false);
      setFeedbackSent(true);
    } catch (cause) {
      setFeedbackError(cause instanceof ApiError ? cause.message : "Không gửi được phản hồi");
    } finally {
      setPending(false);
    }
  };

  const requestOpsReview = async () => {
    setPending(true);
    setError(undefined);
    try {
      await api(`${crmPath(`/api/crm/contracts/${contract.id}/resend`, contract.lane)}&to=ops-review`, { method: "POST" });
      setOpsReviewSent(true);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không gửi lại được hợp đồng cho Vận hành");
    } finally {
      setPending(false);
    }
  };

  const addConfirmationImages = async (confirmationIndex: number, files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(undefined);
    try {
      const current = confirmations[confirmationIndex];
      if (!current) return;
      const room = 10 - current.images.length;
      if (room <= 0) throw new Error("Tối đa 10 ảnh mỗi lần xác nhận");
      const list = Array.from(files);
      const accepted = list.slice(0, room);
      if (accepted.length < list.length) throw new Error("Tối đa 10 ảnh mỗi lần xác nhận");
      const uploaded = await uploadImageFiles(accepted, contractImageOptions);
      updateConfirmation(confirmationIndex, { images: [...current.images, ...uploaded] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được ảnh");
    }
  };

  const pasteConfirmationImage = async (confirmationIndex: number, event: React.ClipboardEvent) => {
    const files = clipboardImageFiles(event);
    if (files.length === 0) return;
    event.preventDefault();
    await addConfirmationImages(confirmationIndex, files);
  };

  const addPaymentImages = async (paymentIndex: number, files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setError(undefined);
    try {
      const current = payments[paymentIndex]?.images ?? [];
      const room = 10 - current.length;
      if (room <= 0) throw new Error("Tối đa 10 ảnh mỗi lần thanh toán");
      const list = Array.from(files);
      const accepted = list.slice(0, room);
      if (accepted.length < list.length) throw new Error("Tối đa 10 ảnh mỗi lần thanh toán");
      const uploaded = await uploadImageFiles(accepted, contractImageOptions);
      updatePayment(paymentIndex, { images: [...current, ...uploaded] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được ảnh");
    }
  };

  const pastePaymentImage = async (paymentIndex: number, event: React.ClipboardEvent) => {
    if (!canSale) return;
    const files = clipboardImageFiles(event);
    if (files.length === 0) return;
    event.preventDefault();
    await addPaymentImages(paymentIndex, files);
  };

  const vndRateSection = rateCurrencies.length > 0 ? (
    <section className="space-y-3 rounded-xl border p-4">
                <h3 className="font-medium">Tỷ giá quy đổi VND của hợp đồng</h3>
                <p className="text-xs text-muted-foreground">Dùng để quy tổng giá trị, số đã thu và giá gốc về VND.</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {rateCurrencies.map((code) => (
                    <Field key={code} label={`1 ${code} = ? VND`} htmlFor={`contract-vnd-${code}`} required={contractCurrencies.includes(code) && (canSale || needsAccountingContractRate)}>
                      <Input id={`contract-vnd-${code}`} inputMode="decimal" value={vndRates[code] ?? rateText(vndRateOf(code, savedAmounts.vndRates))}
                        onChange={(event) => setVndRates((current) => ({ ...current, [code]: formatMoneyInput(event.target.value, 4) }))} />
                    </Field>
                  ))}
                </div>
              </section>
  ) : null;

  const defaultTab = canAccounting && !canSale && !canOps && contract.sentToAccountingAt
    ? "ke-toan"
    : canOps && !canSale
      ? "van-hanh"
      : canSale
        ? "thanh-toan"
        : "hop-dong";

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent className="flex h-[92dvh] min-h-0 max-h-[92dvh] w-full flex-col gap-4 overflow-hidden sm:max-w-6xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{contract.code} · {contract.customerName}</DialogTitle>
        </DialogHeader>
        <p className="shrink-0 text-sm text-muted-foreground">
          {canAccounting && !contract.sentToAccountingAt
            ? "Vận hành chưa gửi hợp đồng sang Kế toán. Bạn có thể gửi hợp đồng cho Vận hành rà soát."
            : "Lưu chỉ giữ thông tin ở bên đang sửa. Gửi lại mới chuyển thông tin sang bên nhận, và gửi kèm trạng thái. Trạng thái vận hành cập nhật cho các bên ngay khi lưu."}
        </p>
        {error && <InlineAlert>{error}</InlineAlert>}
        {opsReviewSent && <InlineAlert tone="success">Đã gửi hợp đồng cho Vận hành rà soát.</InlineAlert>}
        <Tabs defaultValue={defaultTab} className="min-h-0 flex-1 overflow-hidden">
          <TabsList className="h-auto min-h-0 w-full shrink-0 flex-wrap items-center justify-start gap-1.5 rounded-xl border border-foreground/10 bg-muted p-1.5 group-data-horizontal/tabs:h-auto">
            {([
              ["hop-dong", "Hợp đồng"],
              ["thanh-toan", "Thanh toán"],
              ["van-hanh", "Vận hành"],
              ["ke-toan", "Kế toán"],
                ["phan-hoi", "Phản hồi khách hàng"],
            ] as const).map(([value, label]) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-11 flex-1 items-center justify-center rounded-lg px-3 py-2 text-[15px] font-semibold text-foreground shadow-none after:hidden hover:bg-background/70 hover:text-foreground data-active:bg-primary data-active:text-primary-foreground data-active:shadow-md data-active:hover:bg-primary data-active:hover:text-primary-foreground"
              >
                {label}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="hop-dong" className="mt-3 h-0 min-h-0 max-h-[min(68vh,720px)] space-y-4 overflow-y-auto pr-1">
            <WpAccountPanel contractId={contract.id} canManage={canSale || canOps} />
            <section className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              <h3 className="font-medium sm:col-span-2">Thông tin hợp đồng</h3>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Báo giá: </span>{contract.quoteCode || "—"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Loại đơn: </span>{contract.quoteDesk ? quoteDeskLabels[contract.quoteDesk] : contract.quoteId ? "Chưa xác định" : "Trực tiếp"}</p>
              <p><span className="text-muted-foreground">Nhân viên bán: </span>{contract.saleName || "—"}</p>
              <p><span className="text-muted-foreground">Loại tiền: </span>{currencies}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Vận chuyển đến: </span>{contract.shipTo || "—"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Sản phẩm: </span>{contract.product || "—"}</p>
              <p><span className="text-muted-foreground">Số lượng: </span>{contract.quantity ?? "—"}</p>
              <p><span className="text-muted-foreground">Ngày ký: </span>{shownDate(contract.signedOn)}</p>
              <p><span className="text-muted-foreground">Giá trị sản phẩm: </span><VndOnly value={vnd.product} /></p>
              <p><span className="text-muted-foreground">Chi phí vận chuyển: </span><VndOnly value={vnd.shipping} /></p>
              <p><span className="text-muted-foreground">Tổng giá trị: </span><VndOnly value={vnd.total} /></p>
              <p><span className="text-muted-foreground">Còn lại: </span><VndOnly value={vnd.remaining} /></p>
              <p><span className="text-muted-foreground">Đã thanh toán: </span><VndOnly value={paidVnd} /></p>
              {canAccounting && contract.agentCost?.map(cost => <p key={cost.label} className="rounded bg-amber-50 px-2 py-1"><span className="text-muted-foreground">{cost.label} (chi trả agent): </span><strong>{formatMoneyGrouped(cost.amount)} {cost.currency}</strong></p>)}
            </section>
            <section className="grid gap-3 rounded-xl border p-4 sm:grid-cols-3">
              <div>
                <p className="mb-1 text-sm font-medium">Dục thanh toán để giao hàng</p>
                <FlagCell active={paymentFlags.urgePayment} tone="danger" label={paymentFlags.urgePaymentLabel} />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">Đủ điều kiện đi hàng</p>
                <FlagCell active={paymentFlags.eligibleToShip} tone="success" label={paymentFlags.eligibleToShipLabel} />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">Đủ điều kiện giao hàng</p>
                <FlagCell active={paymentFlags.eligibleToDeliver} tone="success" label={paymentFlags.eligibleToDeliverLabel} />
              </div>
            </section>
            <ContractDocumentsPanel contractId={contract.id} lane={contract.lane} creatorGroup={canSale ? "sale" : "ops"} canAdd={canSale || canOps} kind="ho_so" />
          </TabsContent>

          <TabsContent value="thanh-toan" className="mt-3 h-0 min-h-0 max-h-[min(68vh,720px)] space-y-4 overflow-y-auto pr-1">
            <section className="grid gap-2 rounded-xl border p-4 sm:grid-cols-2">
              <h3 className="font-medium sm:col-span-2">Thông tin từ hợp đồng</h3>
              <p><span className="text-muted-foreground">Mã hợp đồng: </span>{contract.code}</p>
              <p><span className="text-muted-foreground">Khách hàng: </span>{contract.customerName}</p>
              <p><span className="text-muted-foreground">Báo giá: </span>{contract.quoteCode || "—"}</p>
              <p><span className="text-muted-foreground">Nhân viên bán: </span>{contract.saleName || "—"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Sản phẩm: </span>{contract.product || "—"}</p>
              <p className="sm:col-span-2"><span className="text-muted-foreground">Vận chuyển đến: </span>{contract.shipTo || "—"}</p>
              <p><span className="text-muted-foreground">Số lượng: </span>{contract.quantity ?? "—"}</p>
              <p><span className="text-muted-foreground">Ngày ký: </span>{shownDate(contract.signedOn)}</p>
              <p><span className="text-muted-foreground">Giá trị sản phẩm: </span><VndOnly value={vnd.product} /></p>
              <p><span className="text-muted-foreground">Chi phí vận chuyển: </span><VndOnly value={vnd.shipping} /></p>
              <p><span className="text-muted-foreground">Tổng giá trị: </span><VndOnly value={vnd.total} /></p>
              <p><span className="text-muted-foreground">Còn lại: </span><VndOnly value={vnd.remaining} /></p>
              {canAccounting && <>
                <p className="rounded bg-amber-50 px-2 py-1">
                  <span className="text-muted-foreground">Giá gốc vận chuyển (chi trả agent): </span>
                  <strong>{freightCost?.map((cost) => `${formatMoneyGrouped(cost.amount)} ${cost.currency}`).join(" + ") || "Chưa có dữ liệu"}</strong>
                </p>
                <p className="rounded bg-amber-50 px-2 py-1">
                  <span className="text-muted-foreground">Giá gốc hàng hóa (chi trả xưởng): </span>
                  <strong>{factoryCost?.map((cost) => `${formatMoneyGrouped(cost.amount)} ${cost.currency}`).join(" + ") || "Chưa có giá gốc hàng hóa"}</strong>
                </p>
              </>}
            </section>
            {canSale && vndRateSection}
            {canSale ? (
              <>
                <section className="space-y-3 rounded-xl border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-medium">Số tiền đã thanh toán</h3>
                    <p className="text-sm text-muted-foreground">Tổng: <VndOnly value={paidVnd} /></p>
                  </div>
                  <p className="text-xs text-muted-foreground">Mỗi lần khách chuyển khoản là một dòng riêng; ảnh bill gắn theo từng lần. Khách trả bằng loại tiền nào cũng được, nhập tỷ giá quy đổi VND để tính số đã thu.</p>
                  {payments.map((line, index) => (
                    <div key={`pay-${index}`} className="space-y-3 rounded-lg border p-3">
                      <div className="grid gap-2 sm:grid-cols-[1fr_8rem_1fr_1fr_1.4fr_auto]">
                        <Field label={`Số tiền lần ${index + 1}`} htmlFor={`contract-paid-${index}`}>
                          <Input
                            id={`contract-paid-${index}`}
                            inputMode="decimal"
                            value={line.amount}
                            onChange={(event) => updatePayment(index, { amount: formatMoneyInput(event.target.value) })}
                          />
                        </Field>
                        <Field label="Loại tiền nhận" htmlFor={`contract-paid-currency-${index}`}>
                          <NativeSelect
                            id={`contract-paid-currency-${index}`}
                            aria-label={`Loại tiền nhận lần ${index + 1}`}
                            value={line.currency || contract.currency}
                            onChange={(event) => {
                              const currency = event.target.value;
                              updatePayment(index, { currency, exchangeRate: "" });
                              void suggestRate(currency, (exchangeRate) => updatePayment(index, { exchangeRate }));
                            }}
                          >
                            {quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
                          </NativeSelect>
                        </Field>
                        {(line.currency || contract.currency) !== contract.currency ? (
                          <Field label={`Tỷ giá: ${rateLabel(contract.currency, line.currency)}`} htmlFor={`contract-paid-rate-${index}`} required>
                            <Input id={`contract-paid-rate-${index}`} inputMode="decimal" value={line.exchangeRate}
                              onChange={(event) => updatePayment(index, { exchangeRate: formatMoneyInput(event.target.value, 4) })} />
                          </Field>
                        ) : <div className="hidden sm:block" />}
                        <Field label="Ngày chuyển" htmlFor={`contract-paid-on-${index}`}>
                          <Input
                            id={`contract-paid-on-${index}`}
                            type="date"
                            value={line.paidOn}
                            onChange={(event) => updatePayment(index, { paidOn: event.target.value })}
                          />
                        </Field>
                        <Field label="Ghi chú" htmlFor={`contract-paid-note-${index}`}>
                          <Input
                            id={`contract-paid-note-${index}`}
                            value={line.note}
                            onChange={(event) => updatePayment(index, { note: event.target.value })}
                          />
                        </Field>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={payments.length <= 1}
                            onClick={() => setPayments((current) => current.filter((_, lineIndex) => lineIndex !== index))}
                          >
                            Xóa
                          </Button>
                        </div>
                      </div>
                      <div
                        className="rounded-lg border border-dashed p-3"
                        tabIndex={0}
                        onPaste={(event) => { void pastePaymentImage(index, event); }}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="text-sm font-medium">Ảnh bill lần {index + 1}</p>
                          <p className="text-xs text-muted-foreground">{line.images.length}/10 ảnh</p>
                        </div>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          {line.images.map((image, imageIndex) => (
                            <div key={`${imageIndex}-${image.slice(0, 24)}`} className="relative shrink-0">
                              <img src={image} alt={`Ảnh bill lần ${index + 1}-${imageIndex + 1}`} className="h-20 w-20 rounded-md border object-cover" />
                              <button
                                type="button"
                                className="absolute right-1 top-1 rounded bg-card px-1 text-xs"
                                onClick={() => updatePayment(index, { images: line.images.filter((_, itemIndex) => itemIndex !== imageIndex) })}
                              >
                                Xóa
                              </button>
                            </div>
                          ))}
                          {line.images.length === 0 && (
                            <p className="text-xs text-muted-foreground">Chưa có ảnh — chọn hoặc dán nhiều ảnh cho lần này.</p>
                          )}
                        </div>
                        <Input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={line.images.length >= 10}
                          onChange={(event) => {
                            void addPaymentImages(index, event.target.files);
                            event.target.value = "";
                          }}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">Có thể chọn nhiều ảnh cùng lúc · Ctrl+V để dán</p>
                      </div>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={payments.length >= 50}
                    onClick={() => setPayments((current) => [...current, emptyPaymentDraft(contract.currency)])}
                  >
                    <Plus className="size-4" /> Thêm lần thanh toán
                  </Button>
                </section>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" disabled={pending} onClick={() => { void saveCommercial(false); }}>Lưu</Button>
                  {canResend && <Button type="button" disabled={pending} onClick={() => { void saveCommercial(true); }}>Gửi lại cho Kế toán</Button>}
                </div>
              </>
            ) : (
              <section className="space-y-3 rounded-xl border p-4">
                <h3 className="font-medium">Số tiền đã thanh toán</h3>
                <p><span className="text-muted-foreground">Đã thanh toán: </span><VndOnly value={paidVnd} /></p>
                {aggregatePayments ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {billImagesOf(contract).map((image, index) => (
                      <a key={`accounting-bill-${index}`} href={image} target="_blank" rel="noreferrer">
                        <img src={image} alt={`Ảnh bill ${index + 1}`} className="h-16 w-16 rounded border object-cover" />
                      </a>
                    ))}
                  </div>
                ) : (contract.payments?.length ?? 0) > 0 ? (
                  <ul className="space-y-2 text-sm">
                    {contract.payments.map((line, index) => (
                      <li key={`view-pay-${index}`} className="space-y-2 rounded-lg border p-3 text-muted-foreground">
                        <p>
                          Lần {index + 1}: <VndOnly value={lineVnd(line)} />
                          {line.paidOn ? ` · ${shownDate(line.paidOn)}` : ""}
                          {line.note ? ` · ${line.note}` : ""}
                        </p>
                        {(line.images?.length ?? 0) > 0 && (
                          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto">
                            {line.images.map((image, imageIndex) => (
                              <a key={`view-bill-${index}-${imageIndex}`} href={image} target="_blank" rel="noreferrer" className="shrink-0">
                                <img src={image} alt={`Ảnh bill lần ${index + 1}-${imageIndex + 1}`} className="h-16 w-16 rounded border object-cover" />
                              </a>
                            ))}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Chưa có lần thanh toán.</p>
                )}
              </section>
            )}
            <ContractDocumentsPanel contractId={contract.id} lane={contract.lane} creatorGroup="sale" canAdd={canSale} />
          </TabsContent>

          <TabsContent value="van-hanh" className="mt-3 h-0 min-h-0 max-h-[min(68vh,720px)] overflow-y-auto pr-1">
            <section className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
              {canEditOpsCosts && <>
                <Field label="Giá gốc hàng hóa" htmlFor="ops-goods-cost" hint={contract.quoteId && contract.directCosts?.goods == null && quoteGoods ? "Lấy sẵn theo báo giá, sửa để ghi đè cho hợp đồng này" : undefined}>
                  <div className="flex gap-2">
                    <MoneyInput id="ops-goods-cost" value={goodsCost} fractionDigits={2} disabled={pending}
                      onValueChange={(value) => { setGoodsCost(value); setCostsEdited(true); }} />
                    <NativeSelect aria-label="Loại tiền giá gốc hàng" className="w-28 shrink-0" value={goodsCurrency} disabled={pending} onChange={(event) => { setGoodsCurrency(event.target.value); setCostsEdited(true); }}>
                      {quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
                    </NativeSelect>
                  </div>
                </Field>
                <Field label="Giá gốc vận chuyển" htmlFor="ops-shipping-cost" hint={contract.quoteId && contract.directCosts?.shipping == null && quoteShipping ? "Lấy sẵn theo báo giá, sửa để ghi đè cho hợp đồng này" : undefined}>
                  <div className="flex gap-2">
                    <MoneyInput id="ops-shipping-cost" value={shippingCost} fractionDigits={2} disabled={pending}
                      onValueChange={(value) => { setShippingCost(value); setCostsEdited(true); }} />
                    <NativeSelect aria-label="Loại tiền giá gốc vận chuyển" className="w-28 shrink-0" value={shippingCurrency} disabled={pending} onChange={(event) => { setShippingCurrency(event.target.value); setCostsEdited(true); }}>
                      {quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
                    </NativeSelect>
                  </div>
                </Field>
              </>}
              <Field label="Trạng thái" htmlFor="ops-status">
                <NativeSelect id="ops-status" value={opsStatus} disabled={!canOps} onChange={(event) => setOpsStatus(event.target.value)}>
                  <option value="">Chọn trạng thái</option>
                  {opsStatus && !opsStatusOptions.includes(opsStatus as (typeof opsStatusOptions)[number]) && (
                    <option value={opsStatus}>{opsStatus}</option>
                  )}
                  {opsStatusOptions.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Mã tracking quốc tế" htmlFor="ops-tracking-international">
                <Input id="ops-tracking-international" value={trackingInternational} disabled={!canOps} onChange={(event) => setTrackingInternational(event.target.value)} />
              </Field>
              <Field label="Mã tracking nội địa" htmlFor="ops-tracking-domestic">
                <Input id="ops-tracking-domestic" value={trackingDomestic} disabled={!canOps} onChange={(event) => setTrackingDomestic(event.target.value)} />
              </Field>
              <Field label="Note 1" htmlFor="ops-note-1" className="sm:col-span-2">
                <Textarea id="ops-note-1" value={note1} disabled={!canOps} onChange={(event) => setNote1(event.target.value)} />
              </Field>
              <Field label="Note 2" htmlFor="ops-note-2" className="sm:col-span-2">
                <Textarea id="ops-note-2" value={note2} disabled={!canOps} onChange={(event) => setNote2(event.target.value)} />
              </Field>
              <Field label="Ngày nhập kho TQ" htmlFor="ops-china">
                <Input id="ops-china" type="date" value={chinaWarehouseOn} disabled={!canOps} onChange={(event) => setChinaWarehouseOn(event.target.value)} />
              </Field>
              <Field label="Ngày xuất container" htmlFor="ops-container">
                <Input id="ops-container" type="date" value={containerOn} disabled={!canOps} onChange={(event) => setContainerOn(event.target.value)} />
              </Field>
              <Field label="Ngày tàu rời cảng" htmlFor="ops-ship-departed">
                <Input id="ops-ship-departed" type="date" value={shipDepartedOn} disabled={!canOps} onChange={(event) => setShipDepartedOn(event.target.value)} />
              </Field>
              <Field label="Ngày cập cảng đến" htmlFor="ops-arrival">
                <Input id="ops-arrival" type="date" value={arrivalOn} disabled={!canOps} onChange={(event) => setArrivalOn(event.target.value)} />
              </Field>
              <Field label="Ngày thông quan" htmlFor="ops-customs-cleared">
                <Input id="ops-customs-cleared" type="date" value={customsClearedOn} disabled={!canOps} onChange={(event) => setCustomsClearedOn(event.target.value)} />
              </Field>
              <Field label="Ngày bắt đầu vận chuyển" htmlFor="ops-in-transit">
                <Input id="ops-in-transit" type="date" value={contract.inTransitOn ?? ""} readOnly disabled aria-describedby="ops-in-transit-help" />
                <span id="ops-in-transit-help" className="text-xs text-muted-foreground">Tự ghi nhận khi trạng thái được chuyển sang “Đang vận chuyển”.</span>
              </Field>
              <Field label="Ngày giao hàng dự kiến" htmlFor="ops-delivery">
                <Input id="ops-delivery" type="date" value={deliveryOn} disabled={!canOps} onChange={(event) => setDeliveryOn(event.target.value)} />
              </Field>
              {canOps && (
                <div className="flex gap-2 sm:col-span-2">
                  <Button type="button" variant="outline" disabled={pending} onClick={() => { void saveOps(false); }}>{pending ? "Đang lưu…" : "Lưu"}</Button>
                  {canResend && <Button type="button" disabled={pending} onClick={() => { void saveOps(true); }}>Gửi lại</Button>}
                </div>
              )}
            </section>
            <ContractDocumentsPanel contractId={contract.id} lane={contract.lane} creatorGroup="ops" canAdd={canOps} />
          </TabsContent>

          <TabsContent value="phan-hoi" className="mt-3 h-0 min-h-0 max-h-[min(68vh,720px)] overflow-y-auto pr-1">
            <CustomerFeedbackTab contractId={contract.id} canReply={canOps} />
          </TabsContent>
          <TabsContent value="ke-toan" className="mt-3 h-0 min-h-0 max-h-[min(68vh,720px)] overflow-y-auto pr-1">
            <section className="space-y-3 rounded-xl border p-4">
              {!contract.sentToAccountingAt && <p className="text-sm text-muted-foreground">Vận hành chưa gửi hợp đồng này.</p>}
              {contract.sentToAccountingAt && (
                <>
                  {canAccounting && vndRateSection}
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <Field label="Kế toán xác nhận trạng thái" htmlFor="acc-status" className="min-w-56 flex-1">
                      <NativeSelect id="acc-status" value={accountingStatus} disabled={!canAccounting} onChange={(event) => setAccountingStatus(event.target.value)}>
                        <option value="">Chọn trạng thái</option>
                        {accountingStatusOptions.map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <p className="text-sm text-muted-foreground">Tổng xác nhận: <VndOnly value={confirmedVnd} /></p>
                  </div>
                  <p className="text-xs text-muted-foreground">Mỗi lần xác nhận là một dòng riêng; ảnh về TK gắn theo từng lần (có thể nhiều ảnh).</p>
                  {confirmations.map((line, index) => (
                    <div key={`acc-${index}`} className="space-y-3 rounded-lg border p-3">
                      <div className="grid gap-2 sm:grid-cols-[1fr_8rem_1fr_1.4fr_auto]">
                        <Field label={`Số tiền lần ${index + 1}`} htmlFor={`acc-amount-${index}`} required>
                          <Input
                            id={`acc-amount-${index}`}
                            required
                            inputMode="decimal"
                            value={line.amount}
                            disabled={!canAccounting}
                            onChange={(event) => updateConfirmation(index, { amount: formatMoneyInput(event.target.value) })}
                          />
                        </Field>
                        <Field label="Loại tiền nhận" htmlFor={`acc-currency-${index}`}>
                          <NativeSelect id={`acc-currency-${index}`} value={line.currency} disabled={!canAccounting}
                            onChange={(event) => {
                              const currency = event.target.value;
                              updateConfirmation(index, { currency, exchangeRate: "" });
                              void suggestVndRate(currency, (rate) => {
                                if (currency === contract.currency) setVndRates((current) => (current[currency] ? current : { ...current, [currency]: rate }));
                                else updateConfirmation(index, { exchangeRate: rate });
                              });
                            }}>
                            {quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
                          </NativeSelect>
                        </Field>
                        {line.currency !== "VND" ? (
                          <Field label={`Tỷ giá: 1 ${line.currency} = ? VND`} htmlFor={`acc-rate-${index}`} required={confirmedLines[index].amount > 0}>
                            <Input id={`acc-rate-${index}`} inputMode="decimal"
                              value={line.currency === contract.currency ? vndRates[line.currency] ?? "" : line.exchangeRate}
                              disabled={!canAccounting}
                              onChange={(event) => {
                                const text = formatMoneyInput(event.target.value, 4);
                                if (line.currency === contract.currency) setVndRates((current) => ({ ...current, [line.currency]: text }));
                                else updateConfirmation(index, { exchangeRate: text });
                              }} />
                          </Field>
                        ) : <div className="hidden sm:block" />}
                        <Field label="Ghi chú" htmlFor={`acc-note-${index}`}>
                          <Input
                            id={`acc-note-${index}`}
                            value={line.note}
                            disabled={!canAccounting}
                            onChange={(event) => updateConfirmation(index, { note: event.target.value })}
                          />
                        </Field>
                        {canAccounting && (
                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={confirmations.length <= 1}
                              onClick={() => setConfirmations((current) => current.filter((_, lineIndex) => lineIndex !== index))}
                            >
                              Xóa
                            </Button>
                          </div>
                        )}
                      </div>
                      <div
                        className="rounded-lg border border-dashed p-3"
                        tabIndex={canAccounting ? 0 : undefined}
                        onPaste={canAccounting ? (event) => { void pasteConfirmationImage(index, event); } : undefined}
                      >
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="text-sm font-medium">Ảnh về TK lần {index + 1}</p>
                          <p className="text-xs text-muted-foreground">{line.images.length}/10 ảnh</p>
                        </div>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          {line.images.map((image, imageIndex) => (
                            <div key={`${imageIndex}-${image.slice(0, 24)}`} className="relative shrink-0">
                              <img src={image} alt={`Ảnh về TK lần ${index + 1}-${imageIndex + 1}`} className="h-20 w-20 rounded-md border object-cover" />
                              {canAccounting && (
                                <button
                                  type="button"
                                  className="absolute right-1 top-1 rounded bg-card px-1 text-xs"
                                  onClick={() => updateConfirmation(index, { images: line.images.filter((_, itemIndex) => itemIndex !== imageIndex) })}
                                >
                                  Xóa
                                </button>
                              )}
                            </div>
                          ))}
                          {line.images.length === 0 && (
                            <p className="text-xs text-muted-foreground">Chưa có ảnh — chọn hoặc dán nhiều ảnh cho lần này.</p>
                          )}
                        </div>
                        {canAccounting && (
                          <>
                            <Input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={line.images.length >= 10}
                              onChange={(event) => {
                                void addConfirmationImages(index, event.target.files);
                                event.target.value = "";
                              }}
                            />
                            <p className="mt-1 text-xs text-muted-foreground">Có thể chọn nhiều ảnh cùng lúc · Ctrl+V để dán</p>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {canAccounting && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={confirmations.length >= 50}
                        onClick={() => setConfirmations((current) => [...current, emptyConfirmationDraft(contract.currency)])}
                      >
                        <Plus className="size-4" /> Thêm lần thanh toán
                      </Button>
                      <Button type="button" variant="outline" disabled={pending} onClick={() => { void saveAccounting(false); }}>{pending ? "Đang lưu…" : "Lưu xác nhận"}</Button>
                      {canResend && <Button type="button" disabled={pending} onClick={() => { void saveAccounting(true); }}>Gửi lại</Button>}
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        aria-expanded={feedbackOpen}
                        aria-controls={feedbackOpen ? "acc-feedback-panel" : undefined}
                        onClick={() => {
                          setFeedbackSent(false);
                          setFeedbackOpen(!feedbackOpen);
                        }}
                      >
                        Phản hồi khác
                      </Button>
                    </div>
                  )}
                  {canAccounting && feedbackOpen && (
                    <div id="acc-feedback-panel" className="space-y-3 rounded-lg border p-3">
                      <Field label="Nội dung phản hồi" htmlFor="acc-feedback" required>
                        <Textarea
                          id="acc-feedback"
                          value={feedback}
                          maxLength={1000}
                          rows={3}
                          disabled={pending}
                          onChange={(event) => setFeedback(event.target.value)}
                        />
                      </Field>
                      {feedbackError && <InlineAlert>{feedbackError}</InlineAlert>}
                      <Button type="button" disabled={pending || !feedback.trim()} onClick={() => { void sendAccountingFeedback(); }}>
                        {pending ? "Đang gửi…" : "Gửi phản hồi cho Sale và Vận hành"}
                      </Button>
                    </div>
                  )}
                  {feedbackSent && <InlineAlert tone="success">Đã gửi phản hồi cho Sale và Vận hành.</InlineAlert>}
                </>
              )}
            </section>
            {contract.sentToAccountingAt && (
              <ContractDocumentsPanel contractId={contract.id} lane={contract.lane} creatorGroup="accounting" canAdd={canAccounting} />
            )}
          </TabsContent>
        </Tabs>
        <DialogFooter className="shrink-0">
          {onEditDirect && <Button type="button" variant="outline" disabled={pending} onClick={onEditDirect}>Sửa thông tin và giá gốc</Button>}
          {canAccounting && !contract.sentToAccountingAt && (
            <Button type="button" disabled={pending || opsReviewSent} onClick={() => { void requestOpsReview(); }}>
              <Send /> Gửi lại cho Vận hành
            </Button>
          )}
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Đóng</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
