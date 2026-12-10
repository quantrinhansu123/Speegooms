import { z } from "zod";

/** Khớp src/types/role.ts của frontend. */
export const roleSchema = z.enum([
  "admin",
  "ban-gd",
  "marketing",
  "marketing-lead",
  "marketing-content",
  "sale-vn",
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

export const publicUserSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  email: z.string().email(),
  role: roleSchema,
  department: z.string().min(1).max(120),
  title: z.string().min(1).max(120),
  /** Nhóm quyền kiêm nhiệm: quyền = hợp quyền vai trò chính và các vai trò này. */
  extraRoles: z.array(roleSchema).max(roleSchema.options.length).optional(),
});

export type Role = z.infer<typeof roleSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
