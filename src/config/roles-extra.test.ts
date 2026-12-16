import assert from "node:assert/strict";
import test from "node:test";
import { canAccess, navigationForRole } from "./roles";

test("canAccess unions primary and extra roles", () => {
  assert.equal(canAccess("sale-global", "/ke-toan"), false);
  assert.equal(canAccess({ role: "sale-global", extraRoles: ["ke-toan"] }, "/ke-toan"), true);
  assert.equal(canAccess({ role: "sale-global", extraRoles: ["ke-toan"] }, "/sale-my"), true);
});

test("Sale Mỹ / Kế toán Mỹ extra roles grant the Sale Global / Kế toán access", () => {
  assert.equal(canAccess({ role: "marketing", extraRoles: ["sale-my"] }, "/sale-my"), true);
  assert.equal(canAccess({ role: "marketing", extraRoles: ["ke-toan-my"] }, "/ke-toan-my"), true);
  assert.equal(canAccess("marketing", "/ke-toan-my"), false);
});

test("Mỹ-only accounts see only the Mỹ sections", () => {
  const hoLong = { role: "ke-toan" as const, department: "Sale Mỹ", extraRoles: ["sale-my", "ke-toan-my"] as const };
  for (const href of ["/sale-my", "/sale-my/mess", "/ke-toan-my", "/ke-toan-my/chuyen-tien", "/dashboard", "/de-xuat"]) assert.equal(canAccess(hoLong, href), true, href);
  for (const href of ["/sale-global", "/ke-toan", "/van-hanh/sourcing-bao-gia", "/marketing/phan-hoi", "/bao-cao-sale", "/crm", "/khieu-nai"]) assert.equal(canAccess(hoLong, href), false, href);
  const titles = navigationForRole(hoLong).flatMap((group) => group.items.map((item) => item.title));
  assert.deepEqual(titles.sort(), ["Kế toán Mỹ", "Sale Mỹ", "Đề xuất", "Đào tạo"].sort());
  // Kế toán thường (phòng ban không phải Mỹ) vẫn đủ quyền.
  assert.equal(canAccess({ role: "ke-toan", department: "Kế toán" }, "/ke-toan"), true);
});
