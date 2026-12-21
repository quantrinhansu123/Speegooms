"use client";

import { useEffect, useState } from "react";
import type { CrmLane } from "@speego/shared";
import { hasAnyRole } from "@/config/roles";
import { useSession } from "@/features/auth/session-provider";
import { api } from "@/lib/api";
import { FilterSelect } from "./list-search-bar";
import { crmPath } from "./lane";

/** Chỉ Admin và Trưởng phòng Sale được lọc danh sách theo nhân viên Sale. */
export function SaleFilter({ id, lane, value, onChange }: { id: string; lane: CrmLane; value: string; onChange: (value: string) => void }) {
  const user = useSession();
  const allowed = hasAnyRole(user, ["admin", "sale-vn-lead", "sale-global-lead"]);
  const [sales, setSales] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    void api<{ sales: { id: string; name: string }[] }>(crmPath("/api/crm/sales", lane))
      .then((body) => { if (active) setSales(body.sales); })
      .catch(() => { if (active) setSales([]); });
    return () => { active = false; };
  }, [allowed, lane]);
  if (!allowed) return null;
  return <FilterSelect id={id} label="Nhân viên Sale" value={value} onChange={onChange} options={sales.map((sale) => [sale.id, sale.name] as const)} />;
}
