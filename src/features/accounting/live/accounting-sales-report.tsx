"use client";

import { useState } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { canPerform } from "@/config/permissions";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/features/auth/session-provider";
import { ListSearchBar, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { ContractFinanceReport, type FinanceGroup } from "./contract-finance-report";

/** Báo cáo cho Kế toán: thu chi theo hợp đồng, gộp theo khách hàng, tháng hoặc nhân viên sale. */
export function AccountingSalesReport() {
  const user = useSession();
  const filters = useAppliedSearch({ q: "", from: "", to: "" });
  const [group, setGroup] = useState<FinanceGroup>("customer");
  return (
    <>
      <PageHeader title="Báo cáo theo khách hàng, tháng và nhân viên sale" description="Tổng thu, đã thu, còn phải thu, ngày dự thu; tổng chi, đã chi, còn phải chi, ngày dự chi; lợi nhuận. Quy VND." />
      <Tabs value={group} onValueChange={(value) => setGroup(value as FinanceGroup)}>
        <TabsList variant="line" aria-label="Loại báo cáo" className="mb-3 h-auto justify-start gap-x-3 border-b">
          <TabsTrigger className="flex-none px-3 py-2" value="customer">Theo khách hàng</TabsTrigger>
          <TabsTrigger className="flex-none px-3 py-2" value="month">Theo tháng</TabsTrigger>
          <TabsTrigger className="flex-none px-3 py-2" value="sale">Theo nhân viên sale</TabsTrigger>
        </TabsList>
      </Tabs>
      <ContractFinanceReport by={group} filters={filters.applied} canWrite={canPerform(user.role, "ledger.write")} filterBar={
        <ListSearchBar q={filters.draft.q} from={filters.draft.from} to={filters.draft.to}
          onQ={(value) => filters.set("q", value)} onFrom={(value) => filters.set("from", value)} onTo={(value) => filters.set("to", value)}
          onSearch={filters.search} onReset={filters.reset} activeCount={filters.activeCount} dateLabel="Ngày ký hợp đồng"
          searchPlaceholder="Tìm mã hợp đồng, tên khách, nhân viên sale…" />
      } />
    </>
  );
}
