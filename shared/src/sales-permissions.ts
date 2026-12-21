import { z } from "zod";

export const salesPermissionSections = [
  { label: "Mess", path: "mess", actions: [["mess.view", "Xem"], ["mess.create", "Tạo"], ["mess.edit", "Sửa"]] },
  { label: "Khách tiềm năng", path: "tiem-nang", actions: [["lead.view", "Xem"], ["lead.create", "Tạo"], ["lead.edit", "Sửa"]] },
  { label: "Báo giá", path: "rfq", actions: [["quote.view", "Xem"], ["quote.create", "Tạo"], ["quote.edit", "Sửa thông tin đơn"], ["quote.outcome", "Sửa lý do chưa chốt"]] },
  { label: "Hợp đồng", path: "hop-dong", actions: [["contract.view", "Xem"], ["contract.create", "Tạo"], ["contract.edit", "Sửa thông tin Sale"]] },
] as const;

export type SalesPermission = (typeof salesPermissionSections)[number]["actions"][number][0];
export type SalesLane = "vn" | "global";

export const salesPermissionLabels = Object.fromEntries(salesPermissionSections.flatMap(({ label, actions }) =>
  Array.from<readonly [SalesPermission, string]>(actions).map(([action, verb]) => [action, verb + " · " + label]),
)) as Record<SalesPermission, string>;

const actions = Object.keys(salesPermissionLabels) as [SalesPermission, ...SalesPermission[]];
export const salesGrantSchema = z.object({
  lane: z.enum(["vn", "global"]),
  action: z.enum(actions),
  scope: z.enum(["own", "team"]),
}).strict();
export type SalesGrant = z.infer<typeof salesGrantSchema>;

const grantKey = ({ lane, action }: SalesGrant) => [lane, action].join(".");
export const salesGrantsSchema = z.array(salesGrantSchema).max(actions.length * 2).refine((items) =>
  new Set(items.map(grantKey)).size === items.length, "Mỗi quyền trên một tuyến chỉ được chọn một lần",
);

export const editSalesGrantsSchema = z.object({
  grants: salesGrantsSchema,
  revision: z.number().int().nonnegative(),
}).strict();

export function allowsSaleAction(
  user: { id: string; role: string; salesGrants?: readonly SalesGrant[] },
  lane: SalesLane,
  action: SalesPermission,
  inherited: boolean,
  record?: { saleOwnerId?: string | null },
): boolean {
  const scope = salesGrantFor(user, lane, action);
  if (!scope) return inherited;
  return scope === "team" || !record || record.saleOwnerId === user.id;
}

export type SalesGrantHistory = {
  revision: number;
  changedAt: string;
  actorName: string;
  previous: SalesGrant[];
  current: SalesGrant[];
};

export function salesGrantFor(
  user: { role: string; salesGrants?: readonly SalesGrant[] },
  lane: SalesLane,
  action: SalesPermission,
): SalesGrant["scope"] | undefined {
  if (user.role === "admin") return undefined;
  return user.salesGrants?.find((grant) => grant.lane === lane && grant.action === action)?.scope;
}
