"use client";

import { useState } from "react";
import type { CashflowPeriod, CashflowRow } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { Input } from "@/components/ui/input";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { formatMoney } from "@/lib/format";
import { FinanceSummary } from "./finance-summary";
import { LedgerAccountDetails } from "./ledger-account-details";
import { useListData } from "./list-query";

const periodLabels: Record<CashflowPeriod, string> = { day: "Ngày", week: "Tuần", month: "Tháng", quarter: "Quý", year: "Năm" };
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

function periodText(period: CashflowPeriod, start: string): string {
  if (period === "day") return dmy(start);
  if (period === "year") return start.slice(0, 4);
  if (period === "month") return `${start.slice(5, 7)}/${start.slice(0, 4)}`;
  if (period === "quarter") return `Quý ${Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1}/${start.slice(0, 4)}`;
  const end = new Date(`${start}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${dmy(start)} – ${dmy(end.toISOString().slice(0, 10))}`;
}

/** Mặc định xem 12 kỳ gần nhất. */
function defaultFrom(period: CashflowPeriod): string {
  const date = new Date();
  if (period === "day") date.setDate(date.getDate() - 30);
  else if (period === "week") date.setDate(date.getDate() - 7 * 12);
  else if (period === "month") date.setMonth(date.getMonth() - 11, 1);
  else if (period === "quarter") date.setMonth(date.getMonth() - 21, 1);
  else date.setFullYear(date.getFullYear() - 4, 0, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const money = (value: number) => formatMoney(value, "VND");

/** Báo cáo dòng tiền theo ngày, tuần, tháng, quý, năm: thu, chi, chênh lệch, lũy kế (thực tế) và dự thu, dự chi (dự kiến theo ngày trên hợp đồng). */
export function CashflowReport() {
  const [period, setPeriod] = useState<CashflowPeriod>("month");
  const [from, setFrom] = useState(() => defaultFrom("month"));
  const [to, setTo] = useState("");
  const data = useListData<CashflowRow>("/api/ke-toan/cashflow", "cashflow", { period, from, to }, "Không tải được báo cáo dòng tiền");
  const rows = [];
  const total = { income: 0, expense: 0, expectedIncome: 0, expectedExpense: 0 };
  for (const row of data.rows) {
    total.income += row.income;
    total.expense += row.expense;
    total.expectedIncome += row.expectedIncome;
    total.expectedExpense += row.expectedExpense;
    rows.push({ ...row, running: total.income - total.expense });
  }
  const right = "whitespace-nowrap px-3 py-2 text-right tabular-nums";

  return <>
    <PageHeader title="Báo cáo dòng tiền" description="Thu, chi thực tế từ sổ thu chi (không gồm thu chi nội bộ và đối trừ nội bộ). Lợi nhuận là chênh lệch thu − chi thực tế. Dự thu, dự chi lấy từ ngày dự thu/chi trên hợp đồng. Quy VND." />
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Xem theo" htmlFor="cashflow-period">
          <NativeSelect id="cashflow-period" value={period} onChange={(event) => { const next = event.target.value as CashflowPeriod; setPeriod(next); setFrom(defaultFrom(next)); }}>
            {(Object.keys(periodLabels) as CashflowPeriod[]).map((value) => <option key={value} value={value}>{periodLabels[value]}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Từ ngày" htmlFor="cashflow-from"><Input id="cashflow-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Đến ngày" htmlFor="cashflow-to"><Input id="cashflow-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
      </div>
      <FinanceSummary income={total.income} expense={total.expense} unavailable={data.loading || Boolean(data.error)} />
    </div>
    {data.error && <InlineAlert className="mb-3">{data.error}</InlineAlert>}
    <TableHScroll><table className="w-full min-w-[820px] text-sm">
      <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
        <th scope="col" className="px-3 py-2 text-left">{periodLabels[period]}</th>
        {["Thu", "Chi", "Chênh lệch thu − chi", "Lũy kế", "Dự thu", "Dự chi"].map((label) => <th key={label} scope="col" className="px-3 py-2 text-right">{label}</th>)}
        <th scope="col" className="px-3 py-2 text-left">Chi tiết tài khoản</th>
      </tr></thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">{data.loading ? "Đang tải…" : "Không có dữ liệu trong khoảng này."}</td></tr>}
        {rows.map((row) => <tr key={row.period} className="border-b last:border-0">
          <td className="whitespace-nowrap px-3 py-2">{periodText(period, row.period)}</td>
          <td className={right}>{money(row.income)}</td><td className={right}>{money(row.expense)}</td>
          <td className={`${right} font-medium`}>{money(row.income - row.expense)}</td><td className={right}>{money(row.running)}</td>
          <td className={right}>{money(row.expectedIncome)}</td><td className={right}>{money(row.expectedExpense)}</td>
          <td className="px-3 py-2"><LedgerAccountDetails accounts={row.accounts} /></td>
        </tr>)}
        {rows.length > 0 && <tr className="bg-muted/50 font-semibold">
          <td className="px-3 py-2">Tổng cộng</td>
          <td className={right}>{money(total.income)}</td><td className={right}>{money(total.expense)}</td>
          <td className={right}>{money(total.income - total.expense)}</td><td className={right}>{money(total.income - total.expense)}</td>
          <td className={right}>{money(total.expectedIncome)}</td><td className={right}>{money(total.expectedExpense)}</td>
          <td />
        </tr>}
      </tbody>
    </table></TableHScroll>
  </>;
}
