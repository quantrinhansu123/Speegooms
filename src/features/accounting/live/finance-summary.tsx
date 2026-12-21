import { formatMoney } from "@/lib/format";

export function FinanceSummary({ income, expense, due, unavailable, balanceLabel = "Lợi nhuận" }: {
  income: number; expense: number; due?: { income: number; expense: number }; unavailable: boolean; balanceLabel?: string;
}) {
  return <dl aria-label="Tổng hợp thu chi" aria-live="polite" className="flex flex-wrap gap-2">
    {([
      ...(due ? [
        ["Tổng còn phải thu", due.income],
        ["Tổng còn phải chi", due.expense],
      ] as const : []),
      ["Tổng thu", income],
      ["Tổng chi", expense],
      [balanceLabel, income - expense],
    ] as const).map(([label, amount]) => <div key={label} className="flex-1 rounded-lg border bg-card px-3 py-2">
      <dt className="whitespace-nowrap text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-nowrap text-sm font-semibold tabular-nums">{unavailable ? "—" : formatMoney(amount, "VND")}</dd>
    </div>)}
  </dl>;
}
