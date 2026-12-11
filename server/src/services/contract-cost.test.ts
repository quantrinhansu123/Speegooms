import assert from "node:assert/strict";
import test from "node:test";
import { contractCostVnd, directContractAgentCost } from "./contract-cost";

test("contractCostVnd sums goods + shipping cost in VND with the contract's rates", () => {
  const costs = [{ label: "Giá gốc hàng", currency: "CNY", amount: 1000 }, { label: "Giá gốc vận chuyển", currency: "VND", amount: 500000 }];
  assert.equal(contractCostVnd(costs, { CNY: 3900 }), 4400000);
  assert.equal(contractCostVnd(costs, {}), null);
  assert.equal(contractCostVnd([], {}), null);
});

test("direct contract costs use the saved currency and distinguish zero from blank", () => {
  const costs = directContractAgentCost({ currency: "USD", goods: 0, shipping: 25.5 });
  assert.deepEqual(costs.map(({ amount }) => amount), [0, 25.5]);
  assert.equal(contractCostVnd(costs, { USD: 26000 }), 663000);
  assert.deepEqual(directContractAgentCost({ currency: "USD", goods: null, shipping: null }), []);
});
