"use client";

import { Fragment, useId, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { ledgerCategoryLabels, type ContractFinanceRow } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateRangeError, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { downloadBlob } from "@/lib/download";
import { buildFinanceWorkbook } from "./contract-finance-excel";
import { FinanceSummary } from "./finance-summary";
import type { LedgerEntry } from "./ledger-live-view";
import { useListData } from "./list-query";

export type FinanceGroup = "customer" | "month" | "sale";

const fields = [
  ["totalIncome", "Tổng thu"], ["paidIncome", "Đã thu"], ["dueIncome", "Còn phải thu"],
  ["totalExpense", "Tổng chi"], ["paidExpense", "Đã chi"], ["dueExpense", "Còn phải chi"],
] as const;
type Totals = Pick<ContractFinanceRow, typeof fields[number][0]>;
type Option = { key: string; label: string };
type Group = Option & { contracts: ContractFinanceRow[] };

const balanceLabel = "Chênh lệch tổng thu − tổng chi";
const right = "whitespace-nowrap px-3 py-2 text-right tabular-nums";
const money = (amount: number) => formatMoney(amount, "VND");
const monthLabel = (month: string) => `Tháng ${Number(month.slice(5))}/${month.slice(0, 4)}`;
const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
const firstDate = (dates: (string | null)[]) => dates.filter((date): date is string => Boolean(date)).sort()[0];
const totalsOf = (rows: ContractFinanceRow[]): Totals => {
  const totals = { totalIncome: 0, paidIncome: 0, dueIncome: 0, totalExpense: 0, paidExpense: 0, dueExpense: 0 };
  for (const row of rows) for (const [key] of fields) totals[key] += row[key];
  return totals;
};

function groupOf(row: ContractFinanceRow, by: FinanceGroup): Option {
  if (by === "month") return { key: row.month, label: monthLabel(row.month) };
  if (by === "sale") return { key: row.saleId ?? "none", label: row.saleName ?? "Chưa gắn nhân viên" };
  return { key: row.customerKey, label: row.customerName ?? "Chưa gắn khách hàng" };
}

function buildGroups(rows: ContractFinanceRow[], by: FinanceGroup) {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const { key, label } = groupOf(row, by);
    const group = groups.get(key) ?? { key, label, contracts: [] };
    group.contracts.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => by === "month" ? a.key.localeCompare(b.key) : a.label.localeCompare(b.label, "vi"));
}

function FinanceColumns({ first, dates, action = false }: { first: string; dates: boolean; action?: boolean }) {
  return <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
    <th scope="col" className="px-3 py-2 text-left">{first}</th>
    {fields.map(([key, label]) => <Fragment key={key}>
      <th scope="col" className={right}>{label}</th>
      {dates && key === "dueIncome" && <th scope="col" className="px-3 py-2 text-left">Ngày dự thu</th>}
      {dates && key === "dueExpense" && <th scope="col" className="px-3 py-2 text-left">Ngày dự chi</th>}
    </Fragment>)}
    <th scope="col" className={right}>{balanceLabel}</th>
    {action && <th scope="col" className="px-3 py-2 text-left">Chi tiết</th>}
  </tr></thead>;
}

function FinanceCells({ contracts, dates }: { contracts: ContractFinanceRow[]; dates: boolean }) {
  const totals = totalsOf(contracts);
  const incomeDate = dates ? firstDate(contracts.filter((row) => row.dueIncome > 0).map((row) => row.expectedIncomeDate)) : null;
  const expenseDate = dates ? firstDate(contracts.filter((row) => row.dueExpense > 0).map((row) => row.expectedExpenseDate)) : null;
  return <>
    {fields.map(([key]) => <Fragment key={key}>
      <td className={right}>{money(totals[key])}</td>
      {dates && key === "dueIncome" && <td className="whitespace-nowrap px-3 py-2">{incomeDate ? formatDate(incomeDate) : "—"}</td>}
      {dates && key === "dueExpense" && <td className="whitespace-nowrap px-3 py-2">{expenseDate ? formatDate(expenseDate) : "—"}</td>}
    </Fragment>)}
    <td className={`${right} font-semibold`}>{money(totals.totalIncome - totals.totalExpense)}</td>
  </>;
}

function RecordPicker({ label, options, value, onChange }: {
  label: string; options: Option[]; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  return <Combobox.Root items={options} value={options.find((item) => item.key === value) ?? null}
    itemToStringLabel={(item: Option) => item.label} itemToStringValue={(item: Option) => item.key}
    isItemEqualToValue={(item, selected) => item.key === selected.key}
    filter={(item, query) => normalize(item.label).includes(normalize(query))}
    onValueChange={(item) => onChange(item?.key ?? "")}>
    <Field label={label} htmlFor={id}>
      <Combobox.InputGroup className="relative h-10 min-w-48">
        <Combobox.Input id={id} placeholder={`Tất cả ${label.toLowerCase()}`} render={<Input className="pr-16" />} />
        <div className="absolute inset-y-0 right-2 flex items-center gap-2 text-muted-foreground">
          <Combobox.Clear type="button" aria-label="Bỏ chọn">×</Combobox.Clear>
          <Combobox.Trigger type="button" aria-label={`Mở danh sách ${label.toLowerCase()}`}>▾</Combobox.Trigger>
        </div>
      </Combobox.InputGroup>
    </Field>
    <Combobox.Portal><Combobox.Positioner sideOffset={4} className="z-50">
      <Combobox.Popup className="w-[var(--anchor-width)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
        <Combobox.Empty className="px-3 py-2 text-muted-foreground">Không có kết quả.</Combobox.Empty>
        <Combobox.List className="max-h-60 overflow-y-auto">
          {(item: Option) => <Combobox.Item key={item.key} value={item} className="cursor-default rounded px-3 py-2 data-highlighted:bg-muted data-selected:font-semibold">{item.label}</Combobox.Item>}
        </Combobox.List>
      </Combobox.Popup>
    </Combobox.Positioner></Combobox.Portal>
  </Combobox.Root>;
}

function CustomerTransactions({ group, canWrite, reload }: { group: Group; canWrite: boolean; reload: () => void }) {
  const entries = useListData<LedgerEntry>("/api/ke-toan/ledger", "entries", { customerKey: group.key }, "Không tải được giao dịch thu chi", true);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const saveDate = async (row: ContractFinanceRow, field: "expectedIncomeDate" | "expectedExpenseDate", value: string) => {
    setError(undefined);
    setSaving(true);
    try {
      await api(`/api/ke-toan/contracts/${row.id}/expected-dates`, { method: "PATCH", body: JSON.stringify({
        expectedIncomeDate: row.expectedIncomeDate, expectedExpenseDate: row.expectedExpenseDate, [field]: value || null,
      }) });
      reload();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không lưu được ngày dự thu/chi");
    } finally {
      setSaving(false);
    }
  };

  return <div className="space-y-3">
    <h3 className="font-medium">Giao dịch thu chi · {group.label}</h3>
    {entries.error && <InlineAlert>{entries.error}</InlineAlert>}
    <table className="w-full text-sm" aria-label="Giao dịch thu chi">
      <thead className="border-b text-muted-foreground"><tr>
        {["Ngày", "Hợp đồng", "Khoản mục", "Tài khoản đi", "Tài khoản đến"].map((label) => <th key={label} scope="col" className="px-3 py-2 text-left">{label}</th>)}
        <th scope="col" className={right}>Thu</th><th scope="col" className={right}>Chi</th>
      </tr></thead>
      <tbody className="divide-y">
        {entries.rows.length === 0 && <tr><td colSpan={7} className="px-3 py-3 text-muted-foreground">{entries.loading ? "Đang tải giao dịch…" : "Chưa có giao dịch."}</td></tr>}
        {entries.rows.map((entry) => <tr key={entry.id}>
          <td className="whitespace-nowrap px-3 py-2">{formatDate(entry.transactionDate ?? entry.date)}</td>
          <td className="px-3 py-2">{entry.orderCode ?? "—"}</td>
          <td className="px-3 py-2">{ledgerCategoryLabels[entry.category]}</td>
          <td className="px-3 py-2">{entry.counterparty}</td>
          <td className="px-3 py-2">{entry.receivingAccount ?? "—"}</td>
          <td className={right}>{entry.kind === "THU" ? money(entry.amountVnd) : "—"}</td>
          <td className={right}>{entry.kind === "CHI" ? money(entry.amountVnd) : "—"}</td>
        </tr>)}
      </tbody>
    </table>
    <ServerPagination paging={entries.paging} loading={entries.loading} />
    {canWrite && <details>
      <summary className="cursor-pointer font-medium">Cập nhật ngày dự thu, dự chi theo hợp đồng</summary>
      {error && <InlineAlert className="mt-2">{error}</InlineAlert>}
      {group.contracts.map((row) => <div key={row.id} className="mt-2 flex flex-wrap items-end gap-3">
        <span className="min-w-40 py-2">{row.code}</span>
        <Field label="Ngày dự thu" htmlFor={`income-${row.id}`}><Input id={`income-${row.id}`} type="date" disabled={saving} value={row.expectedIncomeDate ?? ""} onChange={(event) => void saveDate(row, "expectedIncomeDate", event.target.value)} /></Field>
        <Field label="Ngày dự chi" htmlFor={`expense-${row.id}`}><Input id={`expense-${row.id}`} type="date" disabled={saving} value={row.expectedExpenseDate ?? ""} onChange={(event) => void saveDate(row, "expectedExpenseDate", event.target.value)} /></Field>
      </div>)}
    </details>}
  </div>;
}

export function ContractFinanceReport({ by, canWrite }: { by: FinanceGroup; canWrite: boolean }) {
  const data = useListData<ContractFinanceRow>("/api/ke-toan/contract-finance", "contracts", {}, "Không tải được báo cáo thu chi theo hợp đồng");
  const filters = useAppliedSearch({ q: "", from: "", to: "", year: "", person: "" });
  const [open, setOpen] = useState<string | null>(null);
  const dates = by === "customer";
  const options = by === "month" ? [] : buildGroups(data.rows, by);
  const years = [...new Set(data.rows.map((row) => row.month.slice(0, 4)))].sort().reverse();
  const { q, from, to, year, person } = filters.applied;
  const search = normalize(q.trim());
  const matches = (row: ContractFinanceRow) =>
    [row.code, row.customerName, row.saleName, groupOf(row, by).label].some((value) => value && normalize(value).includes(search));
  const matchingCustomers = by === "customer" && search
    ? new Set(data.rows.filter(matches).map((row) => row.customerKey)) : null;
  const rows = data.rows.filter((row) => {
    const date = by === "month" ? row.month.slice(5) : row.contractDate ?? `${row.month}-01`;
    if (year && !row.month.startsWith(year)) return false;
    if ((from && date < from) || (to && date > to)) return false;
    if (person && groupOf(row, by).key !== person) return false;
    return !search || (matchingCustomers ? matchingCustomers.has(row.customerKey) : matches(row));
  });
  const groups = buildGroups(rows, by);
  const all = totalsOf(rows);
  const cols = dates ? 11 : 9;
  const firstHead = by === "customer" ? "Tên khách hàng" : by === "month" ? "Tháng" : "Tên nhân viên";
  const rangeError = dateRangeError(filters.draft.from, filters.draft.to);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const exportExcel = async () => {
    setExporting(true);
    setExportError(undefined);
    try {
      const workbook = await buildFinanceWorkbook(groups, firstHead, dates);
      const buffer = await workbook.xlsx.writeBuffer();
      downloadBlob(`bao-cao-thu-chi-${by === "customer" ? "theo-khach-hang" : by === "month" ? "theo-thang" : "theo-nhan-vien-sale"}.xlsx`,
        new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    } catch { setExportError("Không tạo được file Excel. Vui lòng thử lại."); }
    finally { setExporting(false); }
  };

  return <>
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <form className="flex flex-wrap items-end gap-2 [&_label]:block" onSubmit={(event) => {
        event.preventDefault();
        if (!rangeError) { filters.search(); setOpen(null); }
      }}>
        {by === "month" ? <>
          <Field label="Năm" htmlFor="finance-year"><NativeSelect id="finance-year" value={filters.draft.year} onChange={(event) => filters.set("year", event.target.value)}>
            <option value="">Tất cả năm</option>{years.map((year) => <option key={year}>{year}</option>)}
          </NativeSelect></Field>
          {(["from", "to"] as const).map((key) => <Field key={key} label={key === "from" ? "Từ tháng" : "Đến tháng"} htmlFor={`finance-${key}`}>
            <NativeSelect id={`finance-${key}`} value={filters.draft[key]} onChange={(event) => filters.set(key, event.target.value)}>
              <option value="">Tất cả</option>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, "0")}>Tháng {i + 1}</option>)}
            </NativeSelect>
          </Field>)}
        </> : <RecordPicker label={by === "sale" ? "Nhân viên" : "Khách hàng"} options={options} value={filters.draft.person} onChange={(value) => filters.set("person", value)} />}
        {by === "sale" && (["from", "to"] as const).map((key) => <Field key={key} label={key === "from" ? "Từ ngày" : "Đến ngày"} htmlFor={`finance-${key}`}>
          <Input id={`finance-${key}`} type="date" value={filters.draft[key]} onChange={(event) => filters.set(key, event.target.value)} />
        </Field>)}
        <Field label="Tìm" htmlFor="finance-search"><Input id="finance-search" value={filters.draft.q} onChange={(event) => filters.set("q", event.target.value)} placeholder="Mã hợp đồng, tên khách…" /></Field>
        <Button type="submit" className="h-10">Lọc</Button>
        <Button type="button" variant="ghost" className="h-10" onClick={() => { filters.reset(); setOpen(null); }}>Xóa lọc</Button>
        <Button type="button" variant="outline" className="h-10" disabled={exporting || data.loading || groups.length === 0} onClick={() => void exportExcel()}>{exporting ? "Đang xuất…" : "Xuất Excel"}</Button>
      </form>
      <FinanceSummary
        income={all.totalIncome}
        expense={all.totalExpense}
        due={{ income: all.dueIncome, expense: all.dueExpense }}
        balanceLabel={balanceLabel}
        unavailable={data.loading || Boolean(data.error)}
      />
    </div>
    {rangeError && <InlineAlert className="mb-3">{by === "month" ? "Tháng bắt đầu không được sau tháng kết thúc." : rangeError}</InlineAlert>}
    {data.error && <InlineAlert className="mb-3">{data.error}</InlineAlert>}
    {exportError && <InlineAlert className="mb-3">{exportError}</InlineAlert>}
    <TableHScroll><table className={`w-full text-sm ${dates ? "min-w-[1140px]" : "min-w-[920px]"}`}>
      <FinanceColumns first={firstHead} dates={dates} action />
      <tbody>
        {groups.length === 0 && <tr><td colSpan={cols} className="p-6 text-center text-muted-foreground">{data.loading ? "Đang tải báo cáo…" : "Không có hợp đồng phù hợp."}</td></tr>}
        {groups.map((group) => <Fragment key={group.key}>
          <tr className="border-b">
            <th scope="row" className="px-3 py-2 text-left font-medium">{group.label}</th>
            <FinanceCells contracts={group.contracts} dates={dates} />
            <td className="px-3 py-2"><Button type="button" size="sm" variant="outline" aria-expanded={open === group.key}
              onClick={() => setOpen(open === group.key ? null : group.key)}>{open === group.key ? "Ẩn chi tiết" : "Xem chi tiết"}</Button></td>
          </tr>
          {open === group.key && <tr className="border-b bg-muted/30"><td colSpan={cols} className="p-3">
            {dates ? <CustomerTransactions group={group} canWrite={canWrite} reload={data.reload} /> :
              <table className="w-full text-sm" aria-label={`Khách hàng · ${group.label}`}>
                <FinanceColumns first="Tên khách hàng" dates={false} />
                <tbody className="divide-y">
                  {buildGroups(group.contracts, "customer").map((customer) => <tr key={customer.key}>
                    <th scope="row" className="px-3 py-2 text-left font-medium">{customer.label}</th>
                    <FinanceCells contracts={customer.contracts} dates={false} />
                  </tr>)}
                </tbody>
              </table>}
          </td></tr>}
        </Fragment>)}
      </tbody>
    </table></TableHScroll>
  </>;
}
