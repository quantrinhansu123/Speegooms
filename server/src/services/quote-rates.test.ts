import assert from "node:assert/strict";
import test from "node:test";
import { normalizeQuoteRates } from "./quote-rates";

const order = (rate: number | null, currency = "USD") => ({ id: "o", name: "x", selected: true, currency, rate, priceColumns: [], lines: [] });
const notes = (vndRate: number | null, currency = "CNY") => ({ freight: { currency, vndRate, rate: null, cbmRate: null, basis: "kg", total: null, totalManual: false } });
const quote = (rate: number | null, freight: number | null) => ({ orders: [order(rate)], notes: notes(freight) }) as never;
const rates = { USD: 26000, CNY: 3700 };

test("hand-typed rates are replaced by the global rate, empty ones are filled", () => {
  const out = normalizeQuoteRates(quote(1_000, null), quote(null, null), rates) as { orders: { rate: number }[]; notes: { freight: { vndRate: number } } };
  assert.equal(out.orders[0].rate, 26000);
  assert.equal(out.notes.freight.vndRate, 3700);
});

test("rates already stored on the quote stay when unchanged (old quotes are not repriced)", () => {
  const out = normalizeQuoteRates(quote(25000, 3900), quote(25000, 3900), rates) as { orders: { rate: number }[]; notes: { freight: { vndRate: number } } };
  assert.equal(out.orders[0].rate, 25000);
  assert.equal(out.notes.freight.vndRate, 3900);
});

test("without a global rate only already stored rates survive", () => {
  const out = normalizeQuoteRates(quote(25000, 123), quote(25000, null), {}) as { orders: { rate: number }[]; notes: { freight: { vndRate: number | null } } };
  assert.equal(out.orders[0].rate, 25000);
  assert.equal(out.notes.freight.vndRate, null);
});
