import { resolvedFreightCurrency, type QuoteNotes, type QuoteOrder, type UpdateQuoteInput } from "@speego/shared";

/** Tỷ giá chung do Admin cấu hình: số VND cho 1 đơn vị ngoại tệ. */
export type VndRates = Record<string, number>;

type QuoteLike = { orders: QuoteOrder[]; notes: QuoteNotes };

/** Các tỷ giá đã lưu trên báo giá hiện tại theo loại tiền: giữ nguyên được, không bị kéo theo tỷ giá chung hôm nay. */
function storedRates(current: QuoteLike): Map<string, Set<number>> {
  const stored = new Map<string, Set<number>>();
  const add = (currency: string | undefined, rate: number | null | undefined) => {
    const code = currency?.trim().toUpperCase();
    if (!code || rate == null) return;
    stored.set(code, (stored.get(code) ?? new Set()).add(rate));
  };
  const main = current.orders[0]?.currency;
  for (const order of current.orders) {
    add(order.currency, order.rate);
    for (const column of order.priceColumns ?? []) add(column.currency, column.rate);
  }
  const notes = current.notes;
  add(resolvedFreightCurrency(notes, main || "VND"), notes.freight?.vndRate);
  add(notes.freight?.originalDetails?.currency, notes.freight?.originalDetails?.vndRate);
  for (const fee of notes.logisticsFees ?? []) {
    add(fee.currency || resolvedFreightCurrency(notes, main || "VND"), fee.vndRate);
    add(fee.originalDetails?.currency, fee.originalDetails?.vndRate);
  }
  return stored;
}

/**
 * Nhân viên chỉ chọn loại tiền, tỷ giá do hệ thống điền từ tỷ giá chung của Admin.
 * Tỷ giá gửi lên khác tỷ giá chung và khác tỷ giá đang lưu trên báo giá (nhập tay) thì bị thay bằng tỷ giá chung;
 * ô còn trống được điền sẵn. Chưa có tỷ giá chung thì chỉ giữ tỷ giá đã lưu.
 */
export function normalizeQuoteRates<T extends Pick<UpdateQuoteInput, "orders" | "notes">>(patch: T, current: QuoteLike, rates: VndRates): T {
  const stored = storedRates(current);
  const vnd = (code: string) => (code === "VND" ? 1 : rates[code]);
  const pick = (currency: string | undefined, incoming: number | null | undefined): number | null => {
    const code = (currency || "VND").trim().toUpperCase();
    if (code === "VND") return incoming ?? null;
    const global = rates[code];
    if (incoming != null && (incoming === global || stored.get(code)?.has(incoming))) return incoming;
    return global ?? incoming ?? null; // Admin chưa nhập tỷ giá chung: giữ số nhân viên nhập
  };
  const main = patch.orders[0]?.currency || "VND";
  const orders = patch.orders.map((order) => ({
    ...order,
    rate: order.currency === "VND" ? order.rate : pick(order.currency, order.rate),
    priceColumns: (order.priceColumns ?? []).map((column) => ({ ...column, rate: pick(column.currency, column.rate) })),
  }));
  const notes: QuoteNotes = { ...patch.notes };
  if (notes.freight) {
    const currency = resolvedFreightCurrency(notes, main);
    notes.freight = {
      ...notes.freight,
      ...(currency !== "VND" ? { vndRate: pick(currency, notes.freight.vndRate) } : {}),
      ...(notes.freight.originalDetails ? { originalDetails: { ...notes.freight.originalDetails, ...(notes.freight.originalDetails.currency && notes.freight.originalDetails.currency !== "VND" ? { vndRate: pick(notes.freight.originalDetails.currency, notes.freight.originalDetails.vndRate) } : {}) } } : {}),
    };
  }
  if (notes.logisticsFees?.length) {
    notes.logisticsFees = notes.logisticsFees.map((fee) => {
      const currency = fee.currency || resolvedFreightCurrency(notes, main);
      return {
        ...fee,
        ...(currency !== "VND" ? { vndRate: pick(currency, fee.vndRate) } : {}),
        ...(fee.originalDetails?.currency && fee.originalDetails.currency !== "VND" ? { originalDetails: { ...fee.originalDetails, vndRate: pick(fee.originalDetails.currency, fee.originalDetails.vndRate) } } : {}),
      };
    });
  }
  if (notes.payment && notes.payment.currency !== notes.payment.quoteCurrency) {
    const quote = vnd(notes.payment.quoteCurrency);
    const pay = vnd(notes.payment.currency);
    const cross = quote && pay ? Math.round(quote / pay * 1e6) / 1e6 : null;
    const incoming = notes.payment.exchangeRate;
    // Tỷ giá thanh toán (1 tiền báo giá = ? tiền thanh toán) suy ra từ tỷ giá chung; không có thì giữ số đang lưu.
    if (cross != null && incoming !== cross && incoming !== current.notes.payment?.exchangeRate) notes.payment = { ...notes.payment, exchangeRate: cross };
    else if (incoming == null && cross != null) notes.payment = { ...notes.payment, exchangeRate: cross };
  }
  return { ...patch, orders, notes };
}
