"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Field, InlineAlert } from "@/components/shared/form-fields";
import { MultiCombobox } from "@/components/shared/multi-combobox";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Button } from "@/components/ui/button";
import { departmentLabels } from "@/config/departments";
import { FilterSelect, ListSearchBar, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { fetchListPages } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { BillThumbnails } from "./bill-picker";
import { ForeignCurrencyTotal } from "./foreign-currency-total";
import { LedgerExcelActions } from "./ledger-excel-actions";
import { EntryDialog, type LedgerEntry } from "./ledger-live-view";
import { listQuery, useListData } from "./list-query";

export function InternalLedgerSection({ canWrite, offset = false, bank = false, us = false }: { canWrite: boolean; offset?: boolean; bank?: boolean; us?: boolean }) {
  const label = bank ? "thu chi ngân hàng" : offset ? "đối trừ nội bộ" : us ? "thu chi nội bộ US" : "thu chi nội bộ VN";
  const filters = useAppliedSearch({ q: "", from: "", to: "", kind: "", counterparty: "" });
  const query = { ...filters.applied, scope: bank ? "bank" : offset ? "offset" : us ? "internal-us" : "internal" };
  const ledger = useListData<LedgerEntry>("/api/ke-toan/ledger", "entries", query, `Không tải được ${label}`, true);
  const accounts = useListData<string>("/api/ke-toan/receiving-accounts", "accounts", {}, "Không tải được tài khoản nhận", false, canWrite);
  const counterparties = useListData<string>("/api/ke-toan/ledger-counterparties", "counterparties", { scope: query.scope }, "Không tải được danh sách đối tượng");
  const [editing, setEditing] = useState<LedgerEntry | "new" | null>(null);
  const [notice, setNotice] = useState(false);
  const columns = [
    "Ngày ghi sổ", "Loại", "Phòng ban", "Hạng mục", "Nội dung",
    ...(bank ? ["Số tiền", "Đối tượng", "Tài khoản đi", "Tài khoản đến"] : ["Đối tượng", "Số tiền", "Tài khoản", "Đối soát"]),
    "Bill",
    ...(canWrite ? ["Thao tác"] : []),
  ];

  return <>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">{bank ? "Sổ thu chi ngân hàng." :
        `${offset ? "Ghi nhận các khoản đối trừ nội bộ giữa phòng ban." : "Ghi nhận khoản đã thu hoặc đã chi."} Tách riêng, không nằm trong sổ Thu chi & đối soát.`}</p>
      <div className="flex flex-wrap gap-2">
        {bank && <LedgerExcelActions bank total={ledger.paging.total} canWrite={canWrite} loading={ledger.loading || Boolean(ledger.error)}
          loadRows={() => fetchListPages<LedgerEntry>(`/api/ke-toan/ledger${listQuery(query)}`, "entries")}
          onDone={() => { ledger.reload(); accounts.reload(); }} />}
        {canWrite && <Button onClick={() => { setNotice(false); setEditing("new"); }}><Plus aria-hidden /> Nhập {label}</Button>}
      </div>
    </div>
    <div className={offset ? "mb-4 grid gap-3 sm:grid-cols-3" : "mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5"}>
      {[["Tổng thu", ledger.paging.summary.thu], ["Tổng chi", ledger.paging.summary.chi], ["Còn lại (thu − chi)", Number(ledger.paging.summary.thu ?? 0) - Number(ledger.paging.summary.chi ?? 0)]].map(([label, value]) =>
        <div key={String(label)} className="rounded-lg border p-4"><p className="text-sm text-muted-foreground">{String(label)}</p><p className="text-xl font-semibold">{formatMoney(Number(value ?? 0), "VND")}</p></div>)}
      {!offset && <>
        <ForeignCurrencyTotal label="Tổng thu ngoại tệ" amounts={ledger.paging.summary.incomeByCurrency} />
        <ForeignCurrencyTotal label="Tổng chi ngoại tệ" amounts={ledger.paging.summary.expenseByCurrency} />
      </>}
    </div>
    {notice && <InlineAlert tone="success" className="mb-4">Đã lưu khoản {label}.</InlineAlert>}
    {(ledger.error || accounts.error) && <InlineAlert className="mb-4">{ledger.error || accounts.error}</InlineAlert>}
    <ListSearchBar q={filters.draft.q} from={filters.draft.from} to={filters.draft.to}
      onQ={(value) => filters.set("q", value)} onFrom={(value) => filters.set("from", value)} onTo={(value) => filters.set("to", value)}
      onSearch={filters.search} onReset={filters.reset} activeCount={filters.activeCount} dateLabel="Ngày ghi sổ"
      searchPlaceholder={bank ? "Tìm hạng mục, nội dung, đối tượng hoặc tài khoản…" : "Tìm hạng mục, nội dung hoặc đối tượng…"}>
      <Field label="Đối tượng" htmlFor="internal-counterparty-filter">
        <MultiCombobox id="internal-counterparty-filter" options={counterparties.rows} placeholder="Tất cả đối tượng" searchPlaceholder="Tìm đối tượng…"
          value={filters.draft.counterparty ? filters.draft.counterparty.split("|") : []} onChange={(names) => filters.set("counterparty", names.join("|"))} />
      </Field>
      <FilterSelect id="internal-kind-filter" label="Loại" value={filters.draft.kind} onChange={(value) => filters.set("kind", value)} options={[["THU", "Thu"], ["CHI", "Chi"]]} />
    </ListSearchBar>
    <TableHScroll>
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
          {columns.map((label) => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
        </tr></thead>
        <tbody>
          {ledger.rows.length === 0 && <tr><td colSpan={columns.length} className="p-6 text-center text-muted-foreground">{ledger.loading ? "Đang tải…" : `Chưa có khoản ${label} phù hợp.`}</td></tr>}
          {ledger.rows.map((row) => {
            const amount = <td className="whitespace-nowrap px-3 py-3">{formatMoney(row.amount, row.currency)}</td>;
            return <tr key={row.id} className="border-b last:border-0">
              <td className="whitespace-nowrap px-3 py-3">{formatDate(row.date)}</td>
              <td className="px-3 py-3">{row.kind === "THU" ? "Thu" : "Chi"}</td>
              <td className="px-3 py-3">{(departmentLabels as Record<string, string>)[row.department ?? ""] ?? row.department}</td>
              <td className="px-3 py-3">{row.item}</td>
              <td className="min-w-44 break-words px-3 py-3">{row.content}</td>
              {bank && amount}
              <td className="px-3 py-3">{row.counterparty}</td>
              {bank ? <td className="px-3 py-3">{row.bankAccount ?? "—"}</td> : amount}
              <td className="px-3 py-3">{row.receivingAccount ?? "—"}</td>
              {!bank && <td className="px-3 py-3">{row.reconciled ? "Đã đối soát" : "Chờ đối soát"}</td>}
              <td className="px-3 py-3">{row.billImages?.length ? <BillThumbnails images={row.billImages} /> : "—"}</td>
              {canWrite && <td className="px-3 py-3">{!row.reconciled && <Button variant="ghost" size="sm" onClick={() => { setNotice(false); setEditing(row); }}>Sửa</Button>}</td>}
            </tr>;
          })}
        </tbody>
      </table>
    </TableHScroll>
    <ServerPagination paging={ledger.paging} loading={ledger.loading} />
    {editing && <EntryDialog mode="ledger" internal us={us} offset={offset} bank={bank} entry={editing === "new" ? undefined : editing}
      accounts={accounts.rows} onAccountAdded={accounts.reload} onClose={() => setEditing(null)}
      onSaved={() => { setEditing(null); setNotice(true); ledger.reload(); }} />}
  </>;
}
