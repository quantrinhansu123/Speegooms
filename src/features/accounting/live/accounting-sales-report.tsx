"use client";

import { useState } from "react";
import type { LedgerReportGroup } from "@speego/shared";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ListSearchBar, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { LedgerReport } from "./ledger-report";

/** Báo cáo cho Kế toán ở trang Báo cáo Sale: theo khách hàng và theo tháng. */
export function AccountingSalesReport() {
  const filters = useAppliedSearch({ q: "", from: "", to: "" });
  const [group, setGroup] = useState<LedgerReportGroup>("customer");
  return (
    <>
      <PageHeader title="Báo cáo theo khách hàng và theo tháng" description="Thu, chi và chênh lệch tính theo VND từ sổ thu chi." />
      <Tabs value={group === "month" ? "month" : "customer"} onValueChange={(value) => setGroup(value as LedgerReportGroup)}>
        <TabsList variant="line" aria-label="Loại báo cáo" className="mb-3 h-auto justify-start gap-x-3 border-b">
          <TabsTrigger className="flex-none px-3 py-2" value="customer">Theo khách hàng</TabsTrigger>
          <TabsTrigger className="flex-none px-3 py-2" value="month">Theo tháng</TabsTrigger>
        </TabsList>
      </Tabs>
      <ListSearchBar q={filters.draft.q} from={filters.draft.from} to={filters.draft.to}
        onQ={(value) => filters.set("q", value)} onFrom={(value) => filters.set("from", value)} onTo={(value) => filters.set("to", value)}
        onSearch={filters.search} onReset={filters.reset} activeCount={filters.activeCount} dateLabel="Ngày ghi sổ"
        searchPlaceholder="Tìm đối tượng, mã đơn, tên khách…" />
      <LedgerReport filters={filters.applied} group={group} onGroupChange={setGroup} onViewEntry={() => {}} />
    </>
  );
}
