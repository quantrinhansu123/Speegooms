import assert from "node:assert/strict";
import test from "node:test";
import { canAccess } from "./roles";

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
