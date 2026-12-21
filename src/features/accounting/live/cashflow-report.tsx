"use client";

import { Fragment, useState } from "react";
import { ledgerCategoryLabels, type CashflowPeriod, type CashflowRow, type ledgerKinds } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { MultiCombobox } from "@/components/shared/multi-combobox";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { formatMoney, formatMoneyGrouped } from "@/lib/format";
import { FinanceSummary } from "./finance-summary";
import { accountPairKey } from "./ledger-account-details";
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
const right = "whitespace-nowrap px-2.5 py-2 text-right tabular-nums";
const accountName = (account: string | null) => account ?? "Chưa ghi nhận";
type LedgerKind = typeof ledgerKinds[number];
type Entry = CashflowRow["accounts"][number]["entries"][number];

function foreignTotals(entries: readonly Entry[] = []) {
  const totals = { THU: new Map<string, number>(), CHI: new Map<string, number>() };
  for (const { currency, originalAmount, kind } of entries) {
    if (!currency || currency === "VND" || originalAmount == null) continue;
    const cents = totals[kind];
    cents.set(currency, (cents.get(currency) ?? 0) + Math.round(originalAmount * 100));
  }
  return totals;
}

function ForeignAmount({ cents, currency }: { cents: number; currency: string }) {
  return <div className="text-xs text-muted-foreground">{formatMoneyGrouped(cents / 100)} {currency}</div>;
}

export function CashflowReport() {
  const [period, setPeriod] = useState<CashflowPeriod>("month");
  const [from, setFrom] = useState(() => defaultFrom("month"));
  const [to, setTo] = useState("");
  const [kind, setKind] = useState<LedgerKind | "">("");
  const [outgoing, setOutgoing] = useState<string[]>([]);
  const [incoming, setIncoming] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const data = useListData<CashflowRow>("/api/ke-toan/cashflow", "cashflow", { period, from, to }, "Không tải được báo cáo dòng tiền");
  const outgoingOptions = new Set<string>();
  const incomingOptions = new Set<string>();
  const total = { income: 0, expense: 0 };
  const rows = [];
  for (const row of data.rows) {
    const accounts = [];
    for (const account of row.accounts) {
      const fromName = accountName(account.fromAccount);
      const toName = accountName(account.toAccount);
      outgoingOptions.add(fromName);
      incomingOptions.add(toName);
      if ((outgoing.length && !outgoing.includes(fromName)) || (incoming.length && !incoming.includes(toName))) continue;

      const income = kind === "CHI" ? 0 : account.income;
      const expense = kind === "THU" ? 0 : account.expense;
      if (kind && income === 0 && expense === 0) continue;
      total.income += income;
      total.expense += expense;
      accounts.push({ ...account, income, expense, entries: kind ? account.entries?.filter((entry) => entry.kind === kind) : account.entries });
    }
    if (accounts.length) rows.push({ period: row.period, accounts });
  }

  return <>
    <PageHeader title="Báo cáo dòng tiền" description="Tổng hợp giao dịch từ Thu chi & đối soát, Thu chi nội bộ VN, Thu chi nội bộ US, Thu chi ngân hàng và Đối trừ nội bộ. Ngoại tệ gốc hiển thị dưới số tiền quy đổi VND." />
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3 [&_label]:block">
        <Field label="Xem theo" htmlFor="cashflow-period">
          <NativeSelect id="cashflow-period" value={period} onChange={(event) => { const next = event.target.value as CashflowPeriod; setPeriod(next); setFrom(defaultFrom(next)); }}>
            {(Object.keys(periodLabels) as CashflowPeriod[]).map((value) => <option key={value} value={value}>{periodLabels[value]}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Từ ngày" htmlFor="cashflow-from"><Input id="cashflow-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Đến ngày" htmlFor="cashflow-to"><Input id="cashflow-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <Field label="Loại giao dịch" htmlFor="cashflow-kind">
          <NativeSelect id="cashflow-kind" value={kind} onChange={(event) => setKind(event.target.value as LedgerKind | "")}>
            <option value="">Thu và chi</option>
            <option value="THU">Thu</option>
            <option value="CHI">Chi</option>
          </NativeSelect>
        </Field>
        <Field label="Tài khoản đi" htmlFor="cashflow-outgoing" className="w-48">
          <div className="[&>button]:h-10">
            <MultiCombobox id="cashflow-outgoing" options={[...outgoingOptions].sort((a, b) => a.localeCompare(b, "vi"))}
              value={outgoing} onChange={setOutgoing} placeholder="Tất cả tài khoản đi" searchPlaceholder="Tìm tài khoản đi…" />
          </div>
        </Field>
        <Field label="Tài khoản đến" htmlFor="cashflow-incoming" className="w-48">
          <div className="[&>button]:h-10">
            <MultiCombobox id="cashflow-incoming" options={[...incomingOptions].sort((a, b) => a.localeCompare(b, "vi"))}
              value={incoming} onChange={setIncoming} placeholder="Tất cả tài khoản đến" searchPlaceholder="Tìm tài khoản đến…" />
          </div>
        </Field>
        {(kind || outgoing.length > 0 || incoming.length > 0) && <Button type="button" variant="ghost" className="h-10"
          onClick={() => { setKind(""); setOutgoing([]); setIncoming([]); }}>Xóa lọc thu chi</Button>}
      </div>
      <FinanceSummary income={total.income} expense={total.expense} balanceLabel="Chênh lệch thu − chi" unavailable={data.loading || Boolean(data.error)} />
    </div>
    {data.error && <InlineAlert className="mb-3">{data.error}</InlineAlert>}
    <TableHScroll><table className="w-full min-w-[1100px] table-fixed text-sm">
      <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
        <th scope="col" className="w-[12%] px-2.5 py-2 text-left">Tài khoản đi</th>
        <th scope="col" className="w-[12%] px-2.5 py-2 text-left">Tài khoản đến</th>
        <th scope="col" className="px-2.5 py-2 text-left">Nội dung thu chi</th>
        <th scope="col" className={`w-[10%] ${right}`}>Thu</th>
        <th scope="col" className={`w-[10%] ${right}`}>Chi</th>
        <th scope="col" className={`w-[15%] ${right}`}>Chênh lệch thu − chi</th>
        <th scope="col" className="w-[8.25rem] px-2.5 py-2 text-center whitespace-nowrap">Chi tiết tài khoản</th>
      </tr></thead>
      {rows.length === 0 && <tbody><tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{data.loading ? "Đang tải…" : "Không có giao dịch phù hợp."}</td></tr></tbody>}
      {rows.map((row) => <tbody key={row.period}>
        <tr className="border-y bg-muted/50">
          <th scope="rowgroup" colSpan={7} className="px-3 py-2 text-left">
            {periodText(period, row.period)}
          </th>
        </tr>
        {row.accounts.map((account) => {
          const key = JSON.stringify([period, from, to, row.period, accountPairKey(account)]);
          const open = expanded === key;
          const fromName = accountName(account.fromAccount);
          const toName = accountName(account.toAccount);
          const contents = [...new Set(account.entries?.map((entry) => entry.content?.trim()).filter(Boolean))];
          const foreign = foreignTotals(account.entries);
          return <Fragment key={key}>
            <tr className="border-b">
              <td className="px-2.5 py-2 wrap-anywhere">{fromName}</td>
              <td className="px-2.5 py-2 wrap-anywhere">{toName}</td>
              <td className="px-2.5 py-2 wrap-anywhere">
                {contents.length > 0 ? contents.map((content) => <div key={content}>{content}</div>) : "—"}
              </td>
              <td className={right}>{money(account.income)}
                {[...foreign.THU].map(([currency, cents]) => <ForeignAmount key={currency} cents={cents} currency={currency} />)}
              </td>
              <td className={right}>{money(account.expense)}
                {[...foreign.CHI].map(([currency, cents]) => <ForeignAmount key={currency} cents={cents} currency={currency} />)}
              </td>
              <td className={`${right} font-medium`}>{money(account.income - account.expense)}</td>
              <td className="px-2.5 py-2 align-middle">
                <div className="flex justify-center">
                  <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setExpanded(open ? null : key)}>
                    {open ? "Ẩn chi tiết" : "Xem chi tiết"}
                  </Button>
                </div>
              </td>
            </tr>
            {open && <tr className="border-b bg-muted/30">
              <td />
              <td colSpan={6} className="py-2 pr-2.5">
                <div className="overflow-x-auto rounded-md border bg-card" role="region" aria-label={`Chi tiết giao dịch từ ${fromName} đến ${toName}`} tabIndex={0}>
                  <table className="w-full min-w-[640px] text-xs" aria-label={`Giao dịch từ ${fromName} đến ${toName}`}>
                    <thead className="border-b text-muted-foreground"><tr>
                      {["Ngày giao dịch", "Khoản mục", "Tài khoản đi", "Tài khoản đến"].map((label) => <th key={label} scope="col" className="px-2.5 py-2 text-left">{label}</th>)}
                      <th scope="col" className={right}>Thu</th>
                      <th scope="col" className="px-2.5 py-2 text-left">Chi</th>
                    </tr></thead>
                    <tbody className="divide-y">
                      {!account.entries?.length && <tr><td colSpan={6} className="px-3 py-2 text-muted-foreground">Chưa có chi tiết giao dịch.</td></tr>}
                      {account.entries?.map((entry) => {
                        const foreign = entry.currency && entry.currency !== "VND" && entry.originalAmount != null
                          ? <ForeignAmount cents={Math.round(entry.originalAmount * 100)} currency={entry.currency} />
                          : null;
                        return <tr key={entry.id}>
                          <td className="whitespace-nowrap px-2.5 py-2">{dmy(entry.date)}</td>
                          <td className="px-2.5 py-2">{ledgerCategoryLabels[entry.category]}</td>
                          <td className="max-w-48 px-2.5 py-2 wrap-anywhere">{fromName}</td>
                          <td className="max-w-48 px-2.5 py-2 wrap-anywhere">{toName}</td>
                          <td className={right}>{entry.kind === "THU" ? <>{money(entry.amount)}{foreign}</> : "—"}</td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-left tabular-nums">{entry.kind === "CHI" ? <>{money(entry.amount)}{foreign}</> : "—"}</td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>
              </td>
            </tr>}
          </Fragment>;
        })}
      </tbody>)}
    </table></TableHScroll>
  </>;
}
