import type { Metadata } from "next";
import { ApprovalsView } from "@/features/accounting/components/approvals-view";
import { ReceiptConfirmations } from "@/features/accounting/live/receipt-confirmations";

export const metadata: Metadata = { title: "Duyệt thanh toán" };

export const instant = false;

export default function ApprovalsPage() {
  return (
    <>
      <ApprovalsView />
      <div className="mt-6"><ReceiptConfirmations /></div>
    </>
  );
}
