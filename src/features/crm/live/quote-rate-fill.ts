import { resolvedFreightCurrency, type QuoteNotes, type QuoteOrder } from "@speego/shared";

/** Tỷ giá chung do Admin cấu hình: số VND cho 1 đơn vị ngoại tệ. */
export type VndRates = Record<string, number>;

/**
 * Điền tỷ giá chung vào mọi ô tỷ giá còn trống theo loại tiền đã chọn (nhân viên không tự nhập tỷ giá).
 * Chỉ điền ô trống, không đè tỷ giá đã lưu; trả về đúng object cũ khi không có gì đổi để dùng được trong effect.
 * `refresh` (Sale yêu cầu báo giá lại): đè cả tỷ giá lần trước bằng tỷ giá chung hiện hành.
 */
export function fillQuoteRates(orders: QuoteOrder[], notes: QuoteNotes, rates: VndRates, refresh = false): { orders: QuoteOrder[]; notes: QuoteNotes } {
  const fill = (code: string | undefined, current: number | null | undefined): number | null | undefined => {
    const currency = (code || "").trim().toUpperCase();
    return (refresh || current == null) && currency && currency !== "VND" && rates[currency] ? rates[currency] : current;
  };
  let changedOrders = false;
  const nextOrders = orders.map((order) => {
    const rate = fill(order.currency, order.rate) ?? null;
    let columnsChanged = false;
    const priceColumns = (order.priceColumns ?? []).map((column) => {
      const next = fill(column.currency, column.rate) ?? null;
      if (next === column.rate) return column;
      columnsChanged = true;
      return { ...column, rate: next };
    });
    if (rate === order.rate && !columnsChanged) return order;
    changedOrders = true;
    return { ...order, rate, priceColumns };
  });

  const main = nextOrders[0]?.currency || "VND";
  const freightCurrency = resolvedFreightCurrency(notes, main);
  const details = <T extends { currency?: string; vndRate?: number | null }>(value: T | undefined): T | undefined => {
    if (!value) return value;
    const vndRate = fill(value.currency, value.vndRate);
    return vndRate === value.vndRate ? value : { ...value, vndRate };
  };
  let nextNotes = notes;
  const freightRate = fill(freightCurrency, notes.freight?.vndRate);
  const freightDetails = details(notes.freight?.originalDetails);
  if (notes.freight && (freightRate !== notes.freight.vndRate || freightDetails !== notes.freight.originalDetails)) {
    nextNotes = { ...nextNotes, freight: { ...notes.freight, vndRate: freightRate, originalDetails: freightDetails } };
  }
  let feesChanged = false;
  const logisticsFees = (notes.logisticsFees ?? []).map((fee) => {
    const vndRate = fee.vndRate === undefined ? fee.vndRate : fill(fee.currency || freightCurrency, fee.vndRate);
    const originalDetails = details(fee.originalDetails);
    if (vndRate === fee.vndRate && originalDetails === fee.originalDetails) return fee;
    feesChanged = true;
    return { ...fee, vndRate, originalDetails };
  });
  if (feesChanged) nextNotes = { ...nextNotes, logisticsFees };

  const payment = notes.payment;
  if (payment && payment.currency !== payment.quoteCurrency && (refresh || payment.exchangeRate == null)) {
    const quote = payment.quoteCurrency === "VND" ? 1 : rates[payment.quoteCurrency];
    const pay = payment.currency === "VND" ? 1 : rates[payment.currency];
    const cross = quote && pay ? Math.round(quote / pay * 1e6) / 1e6 : null;
    if (cross != null && cross !== payment.exchangeRate) nextNotes = { ...nextNotes, payment: { ...payment, exchangeRate: cross } };
  }
  return { orders: changedOrders ? nextOrders : orders, notes: nextNotes };
}
