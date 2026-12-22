"use client";

import Link from "next/link";
import { manageableTargetDepartments } from "@speego/shared";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session-provider";

const tabs = [
  { id: "tasks", path: "giao-viec", label: "Giao việc" },
  { id: "reports", path: "bao-cao-thuc-hien", label: "Báo cáo thực hiện" },
  { id: "mkt", path: "bao-cao-mkt", label: "BC Ads" },
  { id: "media", path: "bao-cao-media", label: "BC Media" },
  { id: "content", path: "bao-cao-content", label: "BC Content" },
  { id: "kpi", path: "tong-hop-kpi", label: "Tổng hợp KPI" },
] as const;

export function MarketingWorkspaceNav({ page }: { page: (typeof tabs)[number]["id"] }) {
  const { role } = useSession();
  return (
    <nav aria-label="Marketing" className="mb-5 flex flex-wrap gap-2">
      {tabs.map(({ id, path, label }) => (
        <Button key={id} nativeButton={false} variant={page === id ? "default" : "outline"}
          render={<Link href={`/marketing/${path}`} aria-current={page === id ? "page" : undefined} />}>
          {label}
        </Button>
      ))}
      {manageableTargetDepartments(role).includes("marketing") && (
        <Button nativeButton={false} variant="outline" render={<Link href="/giao-muc-tieu" />}>
          Giao mục tiêu tháng, tuần
        </Button>
      )}
    </nav>
  );
}
