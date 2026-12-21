import { navigation } from "@/config/navigation";
import { type ExtraRole, type SalesGrant, salesGrantFor, salesPermissionSections, canManageFreightRates, canManageKpis, canViewSalesReport, manageableTargetDepartments } from "@speego/shared";
import type { NavGroup } from "@/types/navigation";
import type { Department, Role } from "@/types/role";

export interface RoleConfig {
  label: string;
  /**
   * Phạm vi dashboard:
   * - all: toàn công ty, được lọc theo phòng
   * - department: khóa theo phòng của vai trò
   * - tasks-only: chưa có chỉ số nghiệp vụ, chỉ hiện công việc
   */
  dashboard: "all" | "department" | "tasks-only";
  department?: Department;
  /** Menu cấp 1 được truy cập; "*" là tất cả */
  modules: string[] | "*";
}

/** Cấu hình phân quyền menu tập trung, mock cho demo, không phải kiểm soát truy cập thật. */
export const roleConfig: Record<Role, RoleConfig> = {
  admin: { label: "Admin", dashboard: "all", modules: "*" },
  "ban-gd": {
    label: "Ban Giám đốc",
    dashboard: "all",
    modules: [
      "/dashboard",
      "/coa",
      "/khach-hang-dieu-phoi",
      "/crm",
      "/marketing",
      "/sale-viet-nam",
      "/sale-global",
      "/van-hanh",
      "/fulfillment",
      "/ke-toan",
      "/ke-toan-my",
      "/hcns",
      "/phap-che",
      "/khieu-nai",
      "/de-xuat",
    ],
  },
  marketing: { label: "Marketing", dashboard: "department", department: "marketing", modules: ["/dashboard", "/marketing", "/crm/mess", "/de-xuat"] },
  "marketing-lead": { label: "Leader Marketing", dashboard: "department", department: "marketing", modules: ["/dashboard", "/marketing", "/crm/mess", "/de-xuat"] },
  "marketing-content": { label: "Marketing Content", dashboard: "department", department: "marketing", modules: ["/dashboard", "/marketing", "/de-xuat"] },
  "sale-vn": {
    label: "Sale Việt Nam",
    dashboard: "department",
    department: "sale-vn",
    modules: ["/dashboard", "/crm", "/sale-viet-nam", "/khach-hang-dieu-phoi", "/marketing/phan-hoi", "/khieu-nai", "/de-xuat"],
  },
  "sale-intern": { label: "Sales Intern", dashboard: "tasks-only", modules: ["/dashboard", "/sale-viet-nam/data-lanh", "/de-xuat"] },
  "sale-vn-lead": {
    label: "Trưởng phòng Sale Việt Nam",
    dashboard: "department",
    department: "sale-vn",
    modules: ["/dashboard", "/crm", "/sale-viet-nam", "/marketing/phan-hoi", "/khieu-nai", "/de-xuat"],
  },
  "sale-global-lead": {
    label: "Trưởng phòng Sale Global",
    dashboard: "department",
    department: "sale-global",
    modules: ["/dashboard", "/crm", "/sale-global", "/marketing/phan-hoi", "/khieu-nai", "/de-xuat"],
  },
  "sale-global": {
    label: "Sale Global",
    dashboard: "department",
    department: "sale-global",
    modules: ["/dashboard", "/crm", "/sale-global", "/khach-hang-dieu-phoi", "/marketing/phan-hoi", "/khieu-nai", "/de-xuat"],
  },
  "van-hanh": {
    label: "Vận hành",
    dashboard: "department",
    department: "van-hanh",
    modules: [
      "/dashboard",
      "/van-hanh",
      "/fulfillment",
      "/sale-viet-nam/tiem-nang",
      "/sale-global/tiem-nang",
      "/khieu-nai",
      "/ke-toan/de-nghi-thanh-toan",
      "/ke-toan/duyet-thanh-toan",
      "/ke-toan-my",
      "/de-xuat",
    ],
  },
  sourcing: {
    label: "Sourcing",
    dashboard: "department",
    department: "van-hanh",
    modules: [
      "/dashboard",
      "/van-hanh/sourcing-bao-gia",
      "/van-hanh/don-hang",
      "/van-hanh/nha-cung-cap",
      "/van-hanh/po",
      "/sale-viet-nam/tiem-nang",
      "/sale-global/tiem-nang",
      "/khieu-nai",
      "/de-xuat",
    ],
  },
  logistics: {
    label: "Logistics",
    dashboard: "department",
    department: "van-hanh",
    modules: [
      "/dashboard",
      "/van-hanh/sourcing-bao-gia",
      "/van-hanh/bao-cao",
      "/van-hanh/logistics-bao-gia",
      "/sale-viet-nam/tiem-nang",
      "/sale-global/tiem-nang",
      "/khieu-nai",
      "/de-xuat",
    ],
  },
  "ke-toan": { label: "Kế toán", dashboard: "department", department: "ke-toan", modules: ["/dashboard", "/ke-toan", "/ke-toan-my", "/crm/hop-dong", "/van-hanh/sourcing-bao-gia", "/van-hanh/logistics-bao-gia", "/de-xuat"] },
  hcns: { label: "HCNS", dashboard: "department", department: "hcns", modules: ["/dashboard", "/hcns", "/de-xuat"] },
  "phap-che": { label: "Pháp chế", dashboard: "department", department: "phap-che", modules: ["/dashboard", "/phap-che", "/de-xuat"] },
};

/** Theo dõi báo giá theo tuyến: /theo-doi-bao-gia/vn|global/:potentialId */
const TRACKING_HREF = /^\/theo-doi-bao-gia\/(vn|global)(\/|$)/;

/** Vai trò chính hoặc người dùng có thêm vai trò kiêm nhiệm: được truy cập nếu bất kỳ vai trò nào được phép. */
export type RoleSubject = Role | { role: Role; department?: string; extraRoles?: readonly ExtraRole[]; salesGrants?: readonly SalesGrant[] };

/**
 * Quyền Mỹ chỉ mở đúng phần Mỹ, không kéo theo Sale Global / Kế toán đầy đủ.
 * Vai trò chính sale-global / ke-toan mà phòng ban chứa "Mỹ" (cách chọn "Sale Mỹ" / "Kế toán Mỹ" trong form tài khoản) cũng chỉ là quyền Mỹ.
 */
type Grant = Role | "sale-my" | "ke-toan-my";
const usModules: Record<"sale-my" | "ke-toan-my", string[]> = {
  "sale-my": ["/dashboard", "/dao-tao", "/sale-my", "/theo-doi-bao-gia/global", "/de-xuat"],
  "ke-toan-my": ["/dashboard", "/dao-tao", "/ke-toan-my", "/de-xuat"],
};
const inUs = (department?: string) => /mỹ/i.test((department ?? "").normalize("NFC"));

function grantsOf(subject: RoleSubject): Grant[] {
  if (typeof subject === "string") return [subject];
  const us = inUs(subject.department);
  const primary: Grant = us && subject.role === "sale-global" ? "sale-my" : us && subject.role === "ke-toan" ? "ke-toan-my" : subject.role;
  return [primary, ...(subject.extraRoles ?? [])];
}

export function canAccess(subject: RoleSubject, href: string): boolean {
  if (typeof subject !== "string") {
    const segments = href.split("/");
    const lane = segments[1] === "sale-viet-nam" ? "vn" : segments[1] === "sale-global" ? "global" : undefined;
    const section = salesPermissionSections.find(({ path }) => path === segments[2]);
    if (lane && section && salesGrantFor(subject, lane, section.actions[0][0])) return true;
  }
  return grantsOf(subject).some((grant) => grant === "sale-my" || grant === "ke-toan-my"
    ? usModules[grant].some((m) => href === m || href.startsWith(`${m}/`))
    : canAccessRole(grant, href));
}

function canAccessRole(role: Role, href: string): boolean {
  if (href === "/sale-my" || href.startsWith("/sale-my/")) {
    return canAccessRole(role, `/sale-global${href.slice("/sale-my".length)}`);
  }
  if (href === "/tai-khoan") return true;
  if (href === "/dao-tao" || href.startsWith("/dao-tao/")) return true;
  if (href === "/wp-accounts" || href.startsWith("/wp-accounts/")) return role === "admin";
  if (href === "/bao-cao-sale") return canViewSalesReport(role) || role === "ke-toan";
  if (href === "/giao-muc-tieu") return manageableTargetDepartments(role).length > 0;
  if (href === "/ty-gia") return role === "admin";
  if (href === "/cai-dat" || href.startsWith("/cai-dat/")) return canManageKpis(role) || canManageFreightRates(role);
  if (["/reports", "/demo-guide", "/coa", "/khach-hang-dieu-phoi"].some((path) => href === path || href.startsWith(`${path}/`))) return role === "admin";
  if (TRACKING_HREF.test(href)) {
    if (role === "sale-global-lead") return /^\/theo-doi-bao-gia\/global(\/|$)/.test(href);
    if (role === "sale-vn-lead") return /^\/theo-doi-bao-gia\/vn(\/|$)/.test(href);
    return role === "admin" || role === "ban-gd" || role === "sale-vn" || role === "sale-global" || role === "van-hanh" || role === "sourcing" || role === "logistics";
  }
  const { modules } = roleConfig[role];
  return modules === "*" || modules.some((m) => href === m || href.startsWith(`${m}/`));
}

/** Menu sidebar đã lọc theo vai trò (cả mục con); bỏ mục/nhóm rỗng. */
export function navigationForRole(role: RoleSubject): NavGroup[] {
  return navigation
    .filter((g) => grantsOf(role).includes("admin") || !g.items.some((item) => item.href === "/reports"))
    .map((g) => ({
      ...g,
      items: g.items
        .filter((i) => i.href !== "/crm" && i.href !== "/fulfillment")
        .map((i) => ({ ...i, children: i.children?.filter((c) => canAccess(role, c.href)) }))
        .filter((i) => (i.children ? i.children.length > 0 : canAccess(role, i.href))),
    }))
    .filter((g) => g.items.length > 0);
}

/** Người dùng có vai trò chính hoặc vai trò kiêm nhiệm nằm trong danh sách. */
export function hasAnyRole(user: { role: Role; extraRoles?: readonly string[] }, roles: readonly Role[]): boolean {
  return roles.includes(user.role) || (user.extraRoles ?? []).some((role) => (roles as readonly string[]).includes(role));
}
