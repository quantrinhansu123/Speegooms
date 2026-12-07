import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { ReceiptConfirmations } from "@/features/accounting/live/receipt-confirmations";

export const metadata: Metadata = { title: "Đề nghị xác nhận tiền về" };
export const instant = false;

export default function ReceiptConfirmationsPage() {
  return (
    <>
      <PageHeader title="Kế toán Mỹ" description="Kế toán US · 28/11/2026" />
      <ReceiptConfirmations />
    </>
  );
}
