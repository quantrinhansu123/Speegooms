import assert from "node:assert/strict";
import test from "node:test";
import { canAccess } from "./roles";

test("canAccess unions primary and extra roles", () => {
  assert.equal(canAccess("sale-global", "/ke-toan"), false);
  assert.equal(canAccess({ role: "sale-global", extraRoles: ["ke-toan"] }, "/ke-toan"), true);
  assert.equal(canAccess({ role: "sale-global", extraRoles: ["ke-toan"] }, "/sale-my"), true);
});
