import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteAmount, quoteOrderSchema, emptyQuoteFreight } from "@speego/shared";

const quoteLineSchema = quoteOrderSchema.shape.lines.element;
const line = (pricePerSet: number, lineTotal: number) => quoteLineSchema.parse({ stt: "1", productName: "x", quantity: 1, pricePerSet, lineTotal, weightKg: null, spec: "", note: "" });

test("dòng khấu trừ có đơn giá âm được lưu và trừ vào tổng báo giá", () => {
  const orders = [{ currency: "VND", rate: null, priceColumns: [], selected: true, lines: [line(1000, 1000), line(-200, -200)] }];
  const notes = { totalLabel: "", shippingLabel: "", logisticsFees: [], freight: emptyQuoteFreight } as never;
  assert.equal(quoteAmount({ orders, notes }, "sourcing").amount, 800);
  assert.equal(quoteLineSchema.safeParse({ ...line(1, 1), quantity: -1 }).success, false);
});
