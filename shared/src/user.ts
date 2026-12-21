import { z } from "zod";
import { salesGrantsSchema } from "./sales-permissions";

/** Khớp src/types/role.ts của frontend. */
export const roleSchema = z.enum([
  "admin",
  "ban-gd",
  "marketing",
  "marketing-lead",
  "marketing-content",
  "sale-vn",
  "sale-vn-lead",
  "sale-global",
  "sale-global-lead",
  "sale-intern",
  "van-hanh",
  "sourcing",
  "logistics",
  "ke-toan",
  "hcns",
  "phap-che",
]);

/** Nhóm quyền kiêm nhiệm tách riêng cho Mỹ; hiện cấp cùng quyền với Sale Global / Kế toán. */
export const extraRoleSchema = z.enum([...roleSchema.options, "sale-my", "ke-toan-my"]);
export type ExtraRole = z.infer<typeof extraRoleSchema>;
export const extraRoleLabels = { "sale-my": "Sale Mỹ", "ke-toan-my": "Kế toán Mỹ" } as const;
export function expandExtraRole(role: ExtraRole): Role {
  return role === "sale-my" ? "sale-global" : role === "ke-toan-my" ? "ke-toan" : role;
}

/** Các đơn một tài khoản đang phụ trách; phải chuyển cho người khác trước khi xóa tài khoản. */
export type UserAssignments = { potentials: number; quotes: number; dataLanh: number; total: number };

export const publicUserSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  email: z.string().email(),
  role: roleSchema,
  department: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  /** Nhóm quyền kiêm nhiệm: quyền = hợp quyền vai trò chính và các vai trò này. */
  salesGrants: salesGrantsSchema.optional(),
  extraRoles: z.array(extraRoleSchema).max(extraRoleSchema.options.length).optional(),
});

export type Role = z.infer<typeof roleSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;

export function hasSalesTeamRole(user: Pick<PublicUser, "role" | "extraRoles">, lane: "vn" | "global"): boolean {
  const role = lane === "vn" ? "sale-vn-lead" : "sale-global-lead";
  return user.role === role || (user.extraRoles ?? []).includes(role);
}
