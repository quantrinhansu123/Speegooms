import assert from "node:assert/strict";
import test from "node:test";
import { contractCostVnd } from "./contract-cost";

test("contractCostVnd sums goods + shipping cost in VND with the contract's rates", () => {
  const costs = [{ label: "Giá gốc hàng", currency: "CNY", amount: 1000 }, { label: "Giá gốc vận chuyển", currency: "VND", amount: 500000 }];
  assert.equal(contractCostVnd(costs, { CNY: 3900 }), 4400000);
  assert.equal(contractCostVnd(costs, {}), null);
  assert.equal(contractCostVnd([], {}), null);
});
