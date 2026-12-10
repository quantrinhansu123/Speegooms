import assert from "node:assert/strict";
import test from "node:test";
import { can } from "./permissions";
import { requestRoles } from "../lib/request-roles";

test("can() adds extra roles only for the current request user's own role", () => {
  assert.equal(can("sale-global", "payment.read"), false);
  requestRoles.run({ role: "sale-global", extraRoles: ["ke-toan"] }, () => {
    assert.equal(can("sale-global", "payment.read"), true);
    assert.equal(can("sale-vn", "payment.read"), false);
  });
});
