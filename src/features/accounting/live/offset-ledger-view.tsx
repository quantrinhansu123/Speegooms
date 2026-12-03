"use client";

import { PageHeader } from "@/components/shared/page-header";
import { canPerform } from "@/config/permissions";
import { useSession } from "@/features/auth/session-provider";
import { InternalLedgerSection } from "./internal-ledger-section";

/** Đối trừ nội bộ: cùng cách nhập với thu chi nội bộ, tách riêng một mục menu Kế toán. */
export function OffsetLedgerView() {
  const user = useSession();
  return (
    <>
      <PageHeader title="Đối trừ nội bộ" description="Ghi nhận khoản đối trừ nội bộ giữa các phòng ban, nhập giống thu chi nội bộ." />
      <InternalLedgerSection offset canWrite={canPerform(user.role, "ledger.write")} />
    </>
  );
}
