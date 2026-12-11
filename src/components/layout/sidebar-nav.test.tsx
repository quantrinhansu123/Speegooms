import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { SessionProvider } from "@/features/auth/session-provider";
import { SidebarNav } from "./sidebar-nav";
import { canAccess, navigationForRole, roleConfig } from "@/config/roles";
import type { Role } from "@/types/role";
import { getBreadcrumbs } from "@/config/navigation";
import { isImplemented } from "@/config/modules";

test("Kế toán Mỹ có hai tiểu mục riêng ngay sau Kế toán", () => {
  const children = ["/ke-toan-my/xac-nhan-tien-ve", "/ke-toan-my/chuyen-tien"];
  for (const role of Object.keys(roleConfig) as Role[]) {
    const items = navigationForRole(role).flatMap((group) => group.items);
    const allowed = ["admin", "ban-gd", "ke-toan", "van-hanh"].includes(role);
    const index = items.findIndex((item) => item.href === "/ke-toan-my");
    assert.equal(index >= 0, allowed, role);
    for (const href of children) assert.equal(canAccess(role, href), allowed, role);
    if (!allowed) continue;
    assert.equal(items[index - 1]?.href, "/ke-toan");
    assert.deepEqual(items[index].children?.map((item) => item.href), children);
    assert.ok(children.every(isImplemented));
  }
});

test("Sale Mỹ appears immediately below Sale Global with the same workflow links and permissions", () => {
  for (const role of Object.keys(roleConfig) as Role[]) {
    const items = navigationForRole(role).flatMap((group) => group.items);
    const globalIndex = items.findIndex((item) => item.href === "/sale-global");
    const usIndex = items.findIndex((item) => item.href === "/sale-my");
    assert.equal(usIndex >= 0, globalIndex >= 0, role);
    if (usIndex < 0) continue;
    assert.equal(usIndex, globalIndex + 1, role);
    const globalSections = items[globalIndex].children ?? [];
    const usSections = items[usIndex].children?.filter((section) => section.href !== "/sale-my") ?? [];
    assert.deepEqual(usSections, globalSections.map((section) => ({ ...section, href: section.href.replace("/sale-global", "/sale-my") })));
    for (const section of usSections) {
      assert.ok(isImplemented(section.href));
      assert.deepEqual(getBreadcrumbs(section.href).slice(1).map((crumb) => crumb.href), ["/sale-my", section.href]);
    }
  }
  assert.equal(canAccess("sale-vn", "/sale-my/mess"), false);
});

test("Customer data appears under each sales team's own menu and breadcrumb", () => {
  for (const [role, bases] of [
    ["sale-global", ["/sale-global", "/sale-my"]],
    ["sale-vn", ["/sale-viet-nam"]],
    ["sale-intern", ["/sale-viet-nam"]],
    ["admin", ["/sale-viet-nam", "/sale-global", "/sale-my"]],
    ["ban-gd", ["/sale-viet-nam", "/sale-global", "/sale-my"]],
  ] as const) {
    const items = navigationForRole(role).flatMap((group) => group.items);
    const links = items.flatMap((item) => item.children ?? []).filter((item) => item.title === "Data khách hàng");
    assert.deepEqual(links.map((item) => item.href), bases.map((base) => `${base}/data-lanh`), role);
    for (const base of bases) {
      const href = `${base}/data-lanh`;
      assert.equal(canAccess(role, href), true);
      assert.equal(isImplemented(href), true);
      assert.deepEqual(getBreadcrumbs(href).slice(1).map((crumb) => crumb.href), [base, href]);
    }
  }
  assert.equal(canAccess("sale-global", "/sale-viet-nam/data-lanh"), false);
  assert.equal(canAccess("sale-vn", "/sale-global/data-lanh"), false);
});

test("HRM pages are sub-menus of one HCNS entry and preserve the HCNS role boundary", () => {
  for (const role of Object.keys(roleConfig) as Role[]) {
    const hrm = navigationForRole(role).flatMap((group) => group.items).filter((item) => item.href === "/hcns");
    const allowed = ["admin", "ban-gd", "hcns"].includes(role);
    assert.equal(hrm.length, allowed ? 1 : 0, role);
    assert.equal(canAccess(role, "/hcns"), allowed, role);
    if (allowed) {
      assert.ok(hrm[0].children?.length, role);
      for (const child of hrm[0].children ?? []) {
        assert.ok(child.href.startsWith("/hcns/"), role);
        assert.equal(isImplemented(child.href), true, child.href);
        assert.equal(canAccess(role, child.href), true, child.href);
      }
      assert.equal(isImplemented(hrm[0].href), true, role);
    }
  }
});

test("KPI managers see Settings; executive menus remain admin-only", () => {
  for (const role of Object.keys(roleConfig) as Role[]) {
    const groups = navigationForRole(role).map((group) => group.label);
    const settingsAllowed = ["admin", "ban-gd", "marketing-lead"].includes(role);
    assert.equal(groups.includes("Hệ thống"), settingsAllowed, role);
    assert.equal(groups.includes("Điều hành"), role === "admin", role);
    assert.equal(navigationForRole(role).flatMap(group => group.items).some(item => item.href === "/cai-dat"), settingsAllowed, role);
    for (const suffix of ["", "/example"]) assert.equal(canAccess(role, "/cai-dat" + suffix), settingsAllowed, role);
    for (const path of ["/reports", "/demo-guide", "/coa", "/khach-hang-dieu-phoi"]) {
      for (const suffix of ["", "/example"]) assert.equal(canAccess(role, path + suffix), role === "admin", `${role}: ${path + suffix}`);
    }
    assert.equal(canAccess(role, "/dashboard"), true, role);
    assert.equal(canAccess(role, "/tai-khoan"), true, role);
    assert.equal(isImplemented("/tai-khoan"), true);
    assert.equal(getBreadcrumbs("/tai-khoan").at(-1)?.title, "Tài khoản cá nhân");
  }
});

for (const role of ["van-hanh", "sourcing"] as const) {
  test(`Sourcing stays expanded on its list and detail pages for ${role}`, () => {
    for (const page of ["don-hang", "nha-cung-cap", "po"]) {
      for (const suffix of ["", "/example"]) {
        const pathname = `/van-hanh/${page}${suffix}`;
        const html = renderToStaticMarkup(
          <PathnameContext.Provider value={pathname}>
            <SessionProvider user={{ id: "test", name: "Test", email: "test@example.com", role, department: "", title: "" }}>
              <SidebarNav />
            </SessionProvider>
          </PathnameContext.Provider>,
        );
        const sourcing = [...html.matchAll(/<button\b[^>]*aria-expanded="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)]
          .find((match) => match[2].includes(">Sourcing</span>"));
        assert.equal(sourcing?.[1], "true", pathname);
        for (const sibling of ["don-hang", "nha-cung-cap", "po"]) {
          assert.ok(html.includes(`href="/van-hanh/${sibling}"`), `Missing ${sibling} on ${pathname}`);
        }
      }
    }
  });
}

test("Horizontal navigation keeps the same role-filtered entries and marks active Sourcing", () => {
  for (const role of Object.keys(roleConfig) as Role[]) {
    const html = renderToStaticMarkup(
      <PathnameContext.Provider value="/van-hanh/po/example">
        <SessionProvider user={{ id: "test", name: "Test", email: "test@example.com", role, department: "", title: "" }}>
          <SidebarNav horizontal />
        </SessionProvider>
      </PathnameContext.Provider>,
    );
    const entries = [...html.matchAll(/<(button|a)\b([^>]*)>([\s\S]*?)<\/\1>/g)];
    const expected = navigationForRole(role).flatMap((group) => group.items);
    assert.equal(entries.length, expected.length, role);
    expected.forEach((item, index) => {
      const [, element, attributes, content] = entries[index];
      assert.ok(content.includes(item.title.replaceAll("&", "&amp;")), `${role}: ${item.title}`);
      assert.equal(element, item.children ? "button" : "a");
      if (item.children) assert.ok(attributes.includes('aria-haspopup="menu"'));
      else assert.ok(attributes.includes(`href="${item.href}"`));
      if (item.title === "Sourcing" && item.children?.some((child) => child.href === "/van-hanh/po")) {
        assert.ok(attributes.includes("bg-sidebar-accent"), role);
      }
    });
  }
});

test("Global lead opens every Global page and stays outside admin and VN routes", () => {
  const role = "sale-global-lead";
  for (const page of ["", "/mess", "/tiem-nang", "/rfq", "/hop-dong", "/sale-my", "/data-lanh"]) assert.equal(canAccess(role, "/sale-global" + page), true);
  assert.equal(canAccess(role, "/theo-doi-bao-gia/global/id"), true);
  for (const path of ["/theo-doi-bao-gia/vn/id", "/sale-viet-nam", "/cai-dat", "/reports", "/ke-toan", "/van-hanh"]) assert.equal(canAccess(role, path), false);
});
