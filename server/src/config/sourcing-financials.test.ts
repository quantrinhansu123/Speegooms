import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyQuoteFreight, quoteMarkupPercent, sourcingQuoteFinancials } from "@speego/shared";

const draft = (originalPrice: number | null, rate: number | null = 25000) => ({
  notes: { totalLabel: "", shippingLabel: "", weightNote: "", validityNote: "", deposit: [], logisticsFees: [], freight: emptyQuoteFreight } as never,
  orders: [{ selected: true, currency: "USD", rate, priceColumns: [],
    lines: [{ productName: "Ghế", quantity: 10, pricePerSet: 12, lineTotal: 120, originalPrice, basis: "unit" }] }] as never,
});

test("giá gốc, giá báo khách và chênh lệch của bàn Sourcing", () => {
  const { cost, revenue } = sourcingQuoteFinancials(draft(10));
  assert.deepEqual([cost, revenue, quoteMarkupPercent(cost, revenue)], [2_500_000, 3_000_000, 20]);
});

test("thiếu giá gốc hoặc tỷ giá thì không tính bằng 0", () => {
  assert.equal(sourcingQuoteFinancials(draft(null)).cost, null);
  assert.equal(sourcingQuoteFinancials(draft(10, null)).cost, null);
});
