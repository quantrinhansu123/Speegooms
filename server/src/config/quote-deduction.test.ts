import assert from "node:assert/strict";
import { test } from "node:test";
import { quoteAmount, quoteOrderSchema, emptyQuoteFreight, logisticsFeeSchema } from "@speego/shared";

const quoteLineSchema = quoteOrderSchema.shape.lines.element;
const line = (pricePerSet: number, lineTotal: number) => quoteLineSchema.parse({ stt: "1", productName: "x", quantity: 1, pricePerSet, lineTotal, weightKg: null, spec: "", note: "" });

test("dòng khấu trừ có đơn giá âm được lưu và trừ vào tổng báo giá", () => {
  const orders = [{ currency: "VND", rate: null, priceColumns: [], selected: true, lines: [line(1000, 1000), line(-200, -200)] }];
  const notes = { totalLabel: "", shippingLabel: "", logisticsFees: [], freight: emptyQuoteFreight } as never;
  assert.equal(quoteAmount({ orders, notes }, "sourcing").amount, 800);
  assert.equal(quoteLineSchema.safeParse({ ...line(1, 1), quantity: -1 }).success, false);
});

test("dòng phí Logistics khấu trừ (đơn giá và giá gốc âm) được lưu", () => {
  const fee = { label: "Phí chênh lệch cân nặng", value: "-500", currency: "CNY", rate: -500, weightKg: 1, originalPrice: -408,
    originalDetails: { currency: "CNY", vndRate: 3950, rate: -408, quantity: 1 } };
  assert.equal(logisticsFeeSchema.safeParse(fee).success, true);
  assert.equal(logisticsFeeSchema.safeParse({ ...fee, weightKg: -1 }).success, false);
});
