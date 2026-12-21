import { expandExtraRole, hasSalesTeamRole, type CrmLane } from "@speego/shared";
import { crmActor } from "../../lib/crm-actor";

type QuoteTables = { potential: string; sourcing: string; logistics: string };

export const crmTables = {
  vn: {
    message: "crm.tin_nhan_viet_nam",
    potential: "crm.khach_hang_tiem_nang_viet_nam",
    sourcing: "crm.bao_gia_sourcing_viet_nam",
    logistics: "crm.bao_gia_logistics_viet_nam",
  },
  global: {
    message: "crm.tin_nhan_global",
    potential: "crm.khach_hang_tiem_nang_global",
    sourcing: "crm.bao_gia_sourcing_global",
    logistics: "crm.bao_gia_logistics_global",
  },
} as const;

/** Vai trò chính xem được dữ liệu toàn tuyến: kiêm thêm Sale cũng không bị thu hẹp. */
const broadRoles = new Set<string>(["admin", "ban-gd", "van-hanh", "sourcing", "logistics"]);
const salesRoles = new Set<string>(["sale-vn", "sale-global", "sale-vn-lead", "sale-global-lead"]);

export function saleOwnerId(lane: CrmLane): string | undefined {
  const actor = crmActor.getStore();
  if (!actor) return undefined;
  const access = actor.salesAccess;
  if (access?.lane === lane) return access.scope === "own" ? actor.id : undefined;
  if (broadRoles.has(actor.role)) return undefined;
  if (lane === "global" && actor.role === "sale-global-lead") return undefined;
  if (actor.teamRead && hasSalesTeamRole(actor, lane)) return undefined;
  const roles = [actor.role, ...(actor.extraRoles ?? []).map(expandExtraRole)];
  return roles.some((role) => salesRoles.has(role)) ? actor.id : undefined;
}

export function leadOwnerSql(alias: string): string {
  return `coalesce(${alias}.nguoi_xu_ly_id, ${alias}.nguoi_tao_id)`;
}

function saleScope(lane: CrmLane, values: unknown[], predicate: (parameter: string) => string): string {
  const ownerId = saleOwnerId(lane);
  return ownerId ? ` and ${predicate(`$${values.push(ownerId)}`)}` : "";
}

export function leadSaleScope(lane: CrmLane, values: unknown[], alias = "l"): string {
  return saleScope(lane, values, (owner) => `${leadOwnerSql(alias)} = ${owner}`);
}

export function quoteSaleScope(lane: CrmLane, values: unknown[], alias = "q"): string {
  return saleScope(lane, values, (owner) => `exists (select 1 from ${crmTables[lane].potential} l
    where l.id = ${alias}.ma_khach_hang_tiem_nang and l.xoa_luc is null and ${leadOwnerSql("l")} = ${owner})`);
}

export function quoteOwnerSql(tables: QuoteTables, quoteId: string, activeLeadOnly: boolean): string {
  return `(
    select ${leadOwnerSql("owner_lead")} from ${tables.potential} owner_lead
    where owner_lead.id = coalesce(
      (select q.ma_khach_hang_tiem_nang from ${tables.sourcing} q where q.id = ${quoteId}),
      (select q.ma_khach_hang_tiem_nang from ${tables.logistics} q where q.id = ${quoteId})
    )${activeLeadOnly ? " and owner_lead.xoa_luc is null" : ""}
  )`;
}

export function contractOwnerSql(tables: QuoteTables, alias: string): string {
  return `(case when ${alias}.ma_bao_gia is null then ${alias}.nguoi_tao_id else ${quoteOwnerSql(tables, `${alias}.ma_bao_gia`, false)} end)`;
}

export function contractSaleScope(lane: CrmLane, values: unknown[], alias = "h"): string {
  return saleScope(lane, values, (owner) => `${contractOwnerSql(crmTables[lane], alias)} = ${owner}`);
}

/** Lọc theo nhân viên Sale do Trưởng phòng/Admin chọn (thu hẹp thêm, không mở rộng quyền xem). */
export function pickedSaleLead(values: unknown[], saleId: string | undefined, alias = "l"): string {
  return saleId ? ` and ${leadOwnerSql(alias)} = $${values.push(saleId)}` : "";
}

export function pickedSaleContract(lane: CrmLane, values: unknown[], saleId: string | undefined, alias = "h"): string {
  return saleId ? ` and ${contractOwnerSql(crmTables[lane], alias)} = $${values.push(saleId)}` : "";
}
