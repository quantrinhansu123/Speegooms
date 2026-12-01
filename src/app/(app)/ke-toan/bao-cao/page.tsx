import type { Metadata } from "next";
import { AccountingSalesReport } from "@/features/accounting/live/accounting-sales-report";

export const metadata: Metadata = { title: "Báo cáo kế toán" };

export const instant = false;

export default function AccountingReportPage() {
  return <AccountingSalesReport />;
}
