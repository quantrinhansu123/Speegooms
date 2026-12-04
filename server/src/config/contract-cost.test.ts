import assert from "node:assert/strict";
import test from "node:test";
import { contractAgentCost } from "../services/contract-cost";
import type { QuoteRecord } from "../repositories/crm.repository";

test("giá gốc hợp đồng = tổng giá gốc × số lượng, bỏ dòng thiếu giá", () => {
  const line = (originalPrice: number | undefined, quantity: number) => ({ basis: "unit", quantity, originalPrice, weightKg: null, cbm: null, areaM2: null });
  const quote = { customerKind: "SOURCING", logisticsSheet: null, orders: [{ selected: true, currency: "USD", lines: [line(10, 3), line(5, 2), line(undefined, 9)] }] } as unknown as QuoteRecord;
  assert.deepEqual(contractAgentCost(quote), [{ label: "Giá gốc hàng", currency: "USD", amount: 40 }]);
  assert.deepEqual(contractAgentCost(null), []);
});

test("giá gốc hàng dùng số lượng của mẫu đã gửi và lấy giá mới nhập khi khớp dòng hàng", () => {
  const line = { stt: "1", productName: "Ghế", basis: "unit", quantity: 3 };
  const sentOrder = { id: "sent", currency: "USD", lines: [line] };
  const quote = {
    customerKind: "SOURCING", logisticsSheet: null, sentQuote: { order: sentOrder },
    orders: [
      { ...sentOrder, id: "other", selected: true, lines: [{ ...line, originalPrice: 999 }] },
      { ...sentOrder, lines: [{ ...line, quantity: 5, originalPrice: 10, originalCurrency: "CNY" }] },
    ],
  } as unknown as QuoteRecord;
  assert.deepEqual(contractAgentCost(quote), [{ label: "Giá gốc hàng", currency: "CNY", amount: 30 }]);
});
