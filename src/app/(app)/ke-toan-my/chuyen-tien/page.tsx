import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { UsTransfers } from "@/features/accounting/live/us-transfers";

export const metadata: Metadata = { title: "Đề nghị chuyển tiền" };
export const instant = false;

export default function UsTransfersPage() {
  return (
    <>
      <PageHeader title="Kế toán Mỹ" description="Kế toán US · 28/11/2026" />
      <UsTransfers />
    </>
  );
}
