import type { Metadata } from "next";
import { PayrollLiveView } from "@/features/accounting/live/payroll-live-view";

export const metadata: Metadata = { title: "Thu chi và đối soát" };

export const instant = false;

export default function LedgerPage() {
  return <PayrollLiveView defaultTab="bank" />;
}
