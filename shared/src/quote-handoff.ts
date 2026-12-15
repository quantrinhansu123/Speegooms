import { quoteLineImages, type QuoteLine, type QuoteNotes, type QuoteOrder } from "./crm";
import { resolvedFreightCurrency } from "./quote-amounts";

/** Hàng bảo hiểm thuần Logistics dùng cùng loại tiền và tỷ giá với cước; không đổi số giá đã nhập. */
export function withInsuranceCurrency(orders: QuoteOrder[], source: { customerKind: string | null; shippingMode?: string | null; logisticsClass?: string | null; notes: QuoteNotes }): QuoteOrder[] {
  if (source.customerKind !== "LOGISTICS") return orders;
  const selected = orders.find((order) => order.selected) ?? orders[0];
  const currency = source.shippingMode === "SEA" && source.logisticsClass === "FCL"
    ? source.notes.payment?.quoteCurrency ?? "USD"
    : resolvedFreightCurrency(source.notes, selected?.currency ?? "VND");
  return orders.map((order) => order.insurance === true ? {
    ...order, currency, rate: currency === "VND" ? null : source.notes.freight.vndRate ?? null,
    priceColumns: [],
  } : order);
}

type NamedLine = { stt: string; productName?: string };
const lineName = (line: NamedLine) => (line.productName ?? "").trim().toLowerCase();

/**
 * Ghép từng dòng của `lines` với dòng tương ứng ở `candidates` (cùng một mặt hàng).
 * Số thứ tự (stt) đổi khi thêm/xóa dòng ở giữa nên không dùng làm khóa chính: ghép theo tên mặt hàng trước,
 * chỉ dòng còn lại mới ghép theo stt hoặc vị trí, và chỉ khi dòng ứng viên không phải mặt hàng khác đang có trong danh sách.
 */
export function alignLines<T extends NamedLine>(candidates: T[], lines: NamedLine[]): (T | undefined)[] {
  const taken = new Set<number>();
  const result: (T | undefined)[] = lines.map(() => undefined);
  const claim = (lineIndex: number, candidateIndex: number) => {
    if (candidateIndex < 0) return;
    taken.add(candidateIndex);
    result[lineIndex] = candidates[candidateIndex];
  };
  const names = new Set(lines.map(lineName).filter(Boolean));
  // 1) cùng tên mặt hàng; 2) cùng STT (chỉ khi dòng cũ không phải mặt hàng khác đang có trong danh sách); 3) cùng vị trí.
  lines.forEach((line, index) => {
    const name = lineName(line);
    if (name) claim(index, candidates.findIndex((item, at) => !taken.has(at) && lineName(item) === name));
  });
  lines.forEach((line, index) => {
    if (!result[index]) claim(index, candidates.findIndex((item, at) => !taken.has(at) && item.stt === line.stt && !names.has(lineName(item))));
  });
  lines.forEach((line, index) => {
    if (!result[index] && candidates[index] && !taken.has(index) && !names.has(lineName(candidates[index]))) claim(index, index);
  });
  return result;
}

/** Carry product information across desks; transport pricing is entered independently. */
export function logisticsOrderFromSourcing(order: QuoteOrder, previous?: QuoteOrder): QuoteOrder {
  const alignedPrevious = previous?.id === order.id ? alignLines(previous.lines, order.lines) : [];
  return {
    ...order,
    selected: true,
    lines: order.lines.map((line, index) => {
      const price = previous?.id === order.id ? alignedPrevious[index] : undefined;
      return { ...line, originalPrice: price?.originalPrice ?? null, pricePerSet: price?.pricePerSet ?? null, lineTotal: price?.lineTotal ?? null,
        lineTotalManual: price?.lineTotalManual ?? false, prices: price?.prices ?? [], basis: price?.basis ?? "unit" };
    }),
  };
}

function lineHasContent(line: QuoteLine): boolean {
  return Boolean(
    line.stt.trim()
    || line.spec.trim()
    || line.note.trim()
    || line.quantity != null
    || line.packages.length > 0
    || quoteLineImages(line).length > 0,
  );
}

/** Đơn hàng có ít nhất một dòng hàng có thông tin thật. */
export function orderHasContent(order: Pick<QuoteOrder, "lines">): boolean {
  return order.lines.some(lineHasContent);
}

/**
 * Đơn hàng Sourcing chuyển sang Logistics: báo giá đã gửi, nếu chưa gửi thì mẫu đang chọn, rồi mẫu có thông tin đầu tiên.
 * Trả null khi Sourcing chưa nhập thông tin đơn hàng nào, lúc đó chưa được chuyển.
 */
export function sourcingHandoffOrder(quote: { sentQuote?: { order: QuoteOrder } | null; orders: QuoteOrder[] }): QuoteOrder | null {
  const candidates = quote.sentQuote ? [quote.sentQuote.order] : [...quote.orders.filter((order) => order.selected), ...quote.orders];
  return candidates.find(orderHasContent) ?? null;
}
