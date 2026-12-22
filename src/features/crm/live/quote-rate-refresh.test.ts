import assert from "node:assert/strict";
import { test } from "node:test";
import { fillQuoteRates } from "./quote-rate-fill.ts";

const orders = [{ currency: "USD", rate: 25000, priceColumns: [], lines: [] }] as never;
const notes = { freight: { currency: "USD", vndRate: 25000 }, logisticsFees: [] } as never;

test("báo giá lại lấy tỷ giá hiện hành, báo giá thường giữ tỷ giá đã lưu", () => {
  assert.equal(fillQuoteRates(orders, notes, { USD: 26000 }).orders, orders);
  const fresh = fillQuoteRates(orders, notes, { USD: 26000 }, true);
  assert.deepEqual([fresh.orders[0]!.rate, fresh.notes.freight.vndRate], [26000, 26000]);
  // Gọi lại không đổi gì thì trả đúng object cũ, để effect không lặp.
  assert.equal(fillQuoteRates(fresh.orders, fresh.notes, { USD: 26000 }, true).orders, fresh.orders);
});
