import type { LedgerAccountBreakdown } from "@speego/shared";
import { formatMoney } from "@/lib/format";

export const accountPairKey = ({ fromAccount, toAccount }: LedgerAccountBreakdown) => JSON.stringify([fromAccount, toAccount]);

export function LedgerAccountDetails({ accounts = [] }: { accounts?: LedgerAccountBreakdown[] }) {
  if (accounts.length === 0) return <span className="text-muted-foreground">—</span>;

  return <table aria-label="Thu chi theo cặp tài khoản" className="w-full min-w-[360px] text-xs">
    <thead className="border-b text-muted-foreground"><tr>
      <th scope="col" className="px-2 py-1 text-left font-medium">Tài khoản đi</th>
      <th scope="col" className="px-2 py-1 text-left font-medium">Tài khoản đến</th>
      <th scope="col" className="px-2 py-1 text-right font-medium">Đã thu</th>
      <th scope="col" className="px-2 py-1 text-right font-medium">Đã chi</th>
    </tr></thead>
    <tbody className="divide-y">
      {accounts.map((account) => <tr key={accountPairKey(account)}>
        <td className="max-w-48 px-2 py-1 break-words">{account.fromAccount ?? "Chưa ghi nhận"}</td>
        <td className="max-w-48 px-2 py-1 break-words">{account.toAccount ?? "Chưa ghi nhận"}</td>
        <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{formatMoney(account.income, "VND")}</td>
        <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">{formatMoney(account.expense, "VND")}</td>
      </tr>)}
    </tbody>
  </table>;
}
