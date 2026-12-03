import type { Metadata } from "next";
import { OffsetLedgerView } from "@/features/accounting/live/offset-ledger-view";

export const metadata: Metadata = { title: "Đối trừ nội bộ" };

export const instant = false;

export default function Page() {
  return <OffsetLedgerView />;
}
