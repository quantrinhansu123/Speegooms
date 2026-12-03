"use client";

import { Fragment, useState, type ReactNode } from "react";
import type { ContractFinanceRow, LedgerAccountBreakdown } from "@speego/shared";
import { InlineAlert } from "@/components/shared/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { ApiError, api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { FinanceSummary } from "./finance-summary";
import { accountPairKey, LedgerAccountDetails } from "./ledger-account-details";
import { useListData } from "./list-query";

export type FinanceGroup = "customer" | "month" | "sale";

type Totals = Pick<ContractFinanceRow, "totalIncome" | "paidIncome" | "dueIncome" | "totalExpense" | "paidExpense" | "dueExpense">;
type Group = Totals & { key: string; label: string; contracts: ContractFinanceRow[]; expectedIncomeDate: string | null; expectedExpenseDate: string | null };

const monthLabel = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;
const groupOf = (row: ContractFinanceRow, by: FinanceGroup) => by === "customer"
  ? { key: row.customerKey, label: row.customerName ?? "Chưa gắn khách hàng" }
  : by === "month" ? { key: row.month, label: monthLabel(row.month) }
  : { key: row.saleId ?? "none", label: row.saleName ?? "Chưa gắn nhân viên sale" };
const earliest = (dates: (string | null)[]) => dates.filter((value): value is string => Boolean(value)).sort()[0] ?? null;
const sum = (rows: ContractFinanceRow[], pick: (row: ContractFinanceRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
const totalsOf = (rows: ContractFinanceRow[]): Totals => ({
  totalIncome: sum(rows, (row) => row.totalIncome), paidIncome: sum(rows, (row) => row.paidIncome), dueIncome: sum(rows, (row) => row.dueIncome),
  totalExpense: sum(rows, (row) => row.totalExpense), paidExpense: sum(rows, (row) => row.paidExpense), dueExpense: sum(rows, (row) => row.dueExpense),
});

function groupAccounts(contracts: ContractFinanceRow[]): LedgerAccountBreakdown[] {
  const totals = new Map<string, LedgerAccountBreakdown>();
  for (const contract of contracts) {
    for (const account of contract.accounts ?? []) {
      const key = accountPairKey(account);
      const total = totals.get(key) ?? { ...account, income: 0, expense: 0 };
      total.income += account.income;
      total.expense += account.expense;
      totals.set(key, total);
    }
  }
  return [...totals.values()];
}

function buildGroups(rows: ContractFinanceRow[], by: FinanceGroup): Group[] {
  const map = new Map<string, Group>();
  for (const row of rows) {
    const { key, label } = groupOf(row, by);
    const group = map.get(key) ?? { key, label, contracts: [], ...totalsOf([]), expectedIncomeDate: null, expectedExpenseDate: null };
    group.contracts.push(row);
    map.set(key, group);
  }
  return [...map.values()].map((group) => ({
    ...group, ...totalsOf(group.contracts),
    expectedIncomeDate: earliest(group.contracts.filter((row) => row.dueIncome > 0).map((row) => row.expectedIncomeDate)),
    expectedExpenseDate: earliest(group.contracts.filter((row) => row.dueExpense > 0).map((row) => row.expectedExpenseDate)),
  })).sort((a, b) => (by === "month" ? b.key.localeCompare(a.key) : a.label.localeCompare(b.label, "vi")));
}

const money = (value: number) => formatMoney(value, "VND");
const profit = (totals: Totals) => totals.totalIncome - totals.totalExpense;
const heads = ["Tổng thu", "Đã thu", "Còn phải thu", "Ngày dự thu", "Tổng chi", "Đã chi", "Còn phải chi", "Ngày dự chi", "Lợi nhuận"];

function Cells({ totals, incomeDate, expenseDate }: { totals: Totals; incomeDate: string | null; expenseDate: string | null }) {
  const right = "whitespace-nowrap px-3 py-2 text-right tabular-nums";
  return <>
    <td className={right}>{money(totals.totalIncome)}</td><td className={right}>{money(totals.paidIncome)}</td><td className={right}>{money(totals.dueIncome)}</td>
    <td className="whitespace-nowrap px-3 py-2">{incomeDate ? formatDate(incomeDate) : "—"}</td>
    <td className={right}>{money(totals.totalExpense)}</td><td className={right}>{money(totals.paidExpense)}</td><td className={right}>{money(totals.dueExpense)}</td>
    <td className="whitespace-nowrap px-3 py-2">{expenseDate ? formatDate(expenseDate) : "—"}</td>
    <td className={`${right} font-semibold`}>{money(profit(totals))}</td>
  </>;
}

/** Báo cáo thu chi theo khách hàng, tháng hoặc nhân viên sale: tổng/đã/còn phải thu-chi, ngày dự thu-chi, lợi nhuận. Mở từng nhóm để nhập ngày dự thu/chi trên hợp đồng. */
export function ContractFinanceReport({ by, filters, canWrite, filterBar }: {
  by: FinanceGroup;
  filters: Record<string, string>;
  canWrite: boolean;
  filterBar: ReactNode;
}) {
  const data = useListData<ContractFinanceRow>("/api/ke-toan/contract-finance", "contracts", filters, "Không tải được báo cáo thu chi theo hợp đồng");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const groups = buildGroups(data.rows, by);
  const all = totalsOf(data.rows);
  const firstHead = by === "customer" ? "Khách hàng" : by === "month" ? "Tháng ký" : "Nhân viên sale";

  const saveDates = async (row: ContractFinanceRow, patch: Partial<Pick<ContractFinanceRow, "expectedIncomeDate" | "expectedExpenseDate">>) => {
    setError(undefined);
    try {
      await api(`/api/ke-toan/contracts/${row.id}/expected-dates`, { method: "PATCH", body: JSON.stringify({
        expectedIncomeDate: row.expectedIncomeDate, expectedExpenseDate: row.expectedExpenseDate, ...patch }) });
      data.reload();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không lưu được ngày dự thu/chi"); }
  };

  return <>
    <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-96 [&_form]:mb-0 [&_form>div]:mb-0">{filterBar}</div>
      <FinanceSummary income={all.totalIncome} expense={all.totalExpense} unavailable={data.loading || Boolean(data.error)} />
    </div>
    <section aria-label="Báo cáo thu chi theo hợp đồng" className="rounded-lg border p-4">
    <p className="mb-3 text-sm text-muted-foreground">Tính theo hợp đồng, quy VND. Tổng thu là giá trị hợp đồng theo tỷ giá kế toán đã nhập; đã thu/đã chi lấy từ sổ thu chi; tổng chi là các đề nghị thanh toán VND đã gửi duyệt. Lợi nhuận = Tổng thu − Tổng chi.</p>
    {(data.error || error) && <InlineAlert className="mb-3">{data.error || error}</InlineAlert>}
    <TableHScroll><table className="w-full min-w-[1100px] text-sm">
      <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
        <th scope="col" className="px-3 py-2 text-left">{firstHead}</th>
        {heads.map((label) => <th key={label} scope="col" className={`px-3 py-2 ${label.startsWith("Ngày") ? "text-left" : "text-right"}`}>{label}</th>)}
        <th scope="col" className="px-3 py-2 text-right">Hợp đồng</th>
        <th scope="col" className="px-3 py-2 text-left">Chi tiết tài khoản</th>
      </tr></thead>
      <tbody>
        {groups.length === 0 && <tr><td colSpan={12} className="p-6 text-center text-muted-foreground">{data.loading ? "Đang tải báo cáo…" : "Không có hợp đồng phù hợp."}</td></tr>}
        {groups.map((group) => <Fragment key={group.key}>
          <tr className="border-b">
            <td className="px-3 py-2 font-medium">{group.label}</td>
            <Cells totals={group} incomeDate={group.expectedIncomeDate} expenseDate={group.expectedExpenseDate} />
            <td className="px-3 py-2 text-right"><Button type="button" size="sm" variant="outline" aria-expanded={open === group.key}
              onClick={() => setOpen(open === group.key ? null : group.key)}>{group.contracts.length} hợp đồng</Button></td>
            <td className="px-3 py-2"><LedgerAccountDetails accounts={groupAccounts(group.contracts)} /></td>
          </tr>
          {open === group.key && group.contracts.map((row) => <tr key={row.id} className="border-b bg-muted/30 text-[13px]">
            <td className="px-3 py-2 pl-6">{row.code}<span className="block text-xs text-muted-foreground">{[by !== "customer" && row.customerName, by !== "sale" && row.saleName, by !== "month" && monthLabel(row.month)].filter(Boolean).join(" · ")}</span></td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.totalIncome)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.paidIncome)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.dueIncome)}</td>
            <td className="px-3 py-2">{canWrite
              ? <Input type="date" aria-label={`Ngày dự thu ${row.code}`} className="h-8 w-36" value={row.expectedIncomeDate ?? ""} onChange={(event) => void saveDates(row, { expectedIncomeDate: event.target.value || null })} />
              : row.expectedIncomeDate ? formatDate(row.expectedIncomeDate) : "—"}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.totalExpense)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.paidExpense)}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money(row.dueExpense)}</td>
            <td className="px-3 py-2">{canWrite
              ? <Input type="date" aria-label={`Ngày dự chi ${row.code}`} className="h-8 w-36" value={row.expectedExpenseDate ?? ""} onChange={(event) => void saveDates(row, { expectedExpenseDate: event.target.value || null })} />
              : row.expectedExpenseDate ? formatDate(row.expectedExpenseDate) : "—"}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{money(profit(row))}</td>
            <td />
            <td className="px-3 py-2"><LedgerAccountDetails accounts={row.accounts} /></td>
          </tr>)}
        </Fragment>)}
        {groups.length > 0 && <tr className="bg-muted/50 font-semibold">
          <td className="px-3 py-2">Tổng cộng</td>
          <Cells totals={all} incomeDate={earliest(data.rows.filter((row) => row.dueIncome > 0).map((row) => row.expectedIncomeDate))} expenseDate={earliest(data.rows.filter((row) => row.dueExpense > 0).map((row) => row.expectedExpenseDate))} />
          <td className="px-3 py-2 text-right">{data.rows.length}</td>
          <td />
        </tr>}
      </tbody>
    </table></TableHScroll>
    </section>
  </>;
}
