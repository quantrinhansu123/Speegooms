import { z } from "zod";
import type { Role } from "./user";

const postalRuleSchema = z.string().trim().regex(/^\d{1,2}(?:-\d{1,2})?$/, "Mã ZIP phải là 1–2 số hoặc một dải như 84-96").superRefine((rule, ctx) => {
  const parts = rule.split("-");
  if (parts.length === 2) {
    if (parts[0]!.length !== parts[1]!.length) ctx.addIssue({ code: "custom", message: "Hai đầu của dải ZIP phải cùng số chữ số" });
    if (Number(parts[0]) > Number(parts[1])) ctx.addIssue({ code: "custom", message: "Đầu ZIP bắt đầu phải nhỏ hơn hoặc bằng đầu ZIP kết thúc" });
  }
});

export const freightRateTierSchema = z.object({ fromKg: z.number().finite().positive("Khối lượng phải lớn hơn 0") }).strict();
export const freightRateZoneSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().max(80),
  postalRules: z.array(postalRuleSchema).max(30),
  rates: z.array(z.number().finite().positive().nullable()).max(12),
}).strict();

export const freightRateRouteSchema = z.object({
  id: z.string().min(1).max(80),
  origin: z.enum(["cn", "vn"]),
  destination: z.enum(["us", "au"]),
  mode: z.enum(["sea", "air"]),
  currency: z.enum(["USD", "VND"]),
  enabled: z.boolean(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  volumetricDivisor: z.number().finite().positive(),
  salesFromWeightKg: z.number().finite().positive().nullable(),
  tiers: z.array(freightRateTierSchema).max(12),
  zones: z.array(freightRateZoneSchema).max(30),
}).strict().superRefine((route, ctx) => {
  for (let i = 1; i < route.tiers.length; i++) {
    if (route.tiers[i]!.fromKg <= route.tiers[i - 1]!.fromKg) {
      ctx.addIssue({ code: "custom", path: ["tiers", i, "fromKg"], message: "Các bậc cân nặng phải tăng dần" });
    }
  }
  const zoneIds = new Set<string>();
  for (const [index, zone] of route.zones.entries()) {
    if (zoneIds.has(zone.id)) ctx.addIssue({ code: "custom", path: ["zones", index, "id"], message: "Mã vùng ZIP bị trùng" });
    zoneIds.add(zone.id);
    if (zone.rates.length !== route.tiers.length) ctx.addIssue({ code: "custom", path: ["zones", index, "rates"], message: "Mỗi vùng ZIP cần một mức giá cho từng bậc cân nặng" });
    if (route.enabled && (!zone.name || zone.postalRules.length === 0 || zone.rates.some(rate => rate === null))) {
      ctx.addIssue({ code: "custom", path: ["zones", index], message: "Bảng đang áp dụng cần tên vùng, quy tắc ZIP và đủ giá cho từng bậc" });
    }
  }
  if (route.enabled && route.tiers.length === 0) ctx.addIssue({ code: "custom", path: ["tiers"], message: "Thêm ít nhất một bậc cân nặng trước khi áp dụng tuyến" });
  if (route.enabled && route.zones.length === 0) ctx.addIssue({ code: "custom", path: ["zones"], message: "Thêm ít nhất một vùng ZIP trước khi áp dụng tuyến" });
  if (route.salesFromWeightKg !== null && route.tiers.length && route.salesFromWeightKg <= route.tiers[route.tiers.length - 1]!.fromKg) {
    ctx.addIssue({ code: "custom", path: ["salesFromWeightKg"], message: "Ngưỡng liên hệ Sale phải lớn hơn bậc giá cuối" });
  }
  if (route.effectiveFrom && route.effectiveTo && route.effectiveTo < route.effectiveFrom) {
    ctx.addIssue({ code: "custom", path: ["effectiveTo"], message: "Ngày hết hiệu lực phải sau ngày bắt đầu" });
  }
});

export const freightRateSettingsSchema = z.object({
  version: z.number().int().positive(),
  routes: z.array(freightRateRouteSchema).max(16),
}).strict().superRefine((settings, ctx) => {
  const ids = new Set<string>();
  const routes = new Set<string>();
  settings.routes.forEach((route, index) => {
    const routeKey = `${route.origin}-${route.destination}-${route.mode}`;
    if (ids.has(route.id) || routes.has(routeKey)) ctx.addIssue({ code: "custom", path: ["routes", index], message: "Mỗi tuyến và phương thức chỉ được cấu hình một lần" });
    ids.add(route.id);
    routes.add(routeKey);
  });
});

export type FreightRateTier = z.infer<typeof freightRateTierSchema>;
export type FreightRateZone = z.infer<typeof freightRateZoneSchema>;
export type FreightRateRoute = z.infer<typeof freightRateRouteSchema>;
export type FreightRateSettings = z.infer<typeof freightRateSettingsSchema>;
export type FreightRateSettingsRecord = FreightRateSettings & { updatedAt: string | null; updatedByName: string | null };

export function canManageFreightRates(role: Role): boolean {
  return role === "admin" || role === "ban-gd" || role === "van-hanh" || role === "logistics";
}

export function freightRouteIsEffective(route: FreightRateRoute, date: string): boolean {
  return route.enabled && (!route.effectiveFrom || route.effectiveFrom <= date) && (!route.effectiveTo || route.effectiveTo >= date);
}
