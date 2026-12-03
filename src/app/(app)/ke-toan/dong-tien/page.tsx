import type { Metadata } from "next";
import { CashflowReport } from "@/features/accounting/live/cashflow-report";

export const metadata: Metadata = { title: "Báo cáo dòng tiền" };

export const instant = false;

export default function Page() {
  return <CashflowReport />;
}
