import { logisticsQuoteFinancials, type DirectContractCosts } from "@speego/shared";
import type { QuoteRecord } from "../repositories/crm.repository";

type Cost = { label: string; currency: string; amount: number };

export function directContractAgentCost(costs: DirectContractCosts | undefined): Cost[] {
  if (!costs) return [];
  const rows: Cost[] = [];
  if (costs.goods != null) rows.push({ label: "Giá gốc hàng", currency: costs.currency, amount: costs.goods });
  if (costs.shipping != null) rows.push({ label: "Giá gốc vận chuyển", currency: costs.shippingCurrency ?? costs.currency, amount: costs.shipping });
  return rows;
}

/** Giá gốc Vận hành nhập tay (directCosts) thay giá gốc lấy theo báo giá từng khoản; khoản chưa nhập thì dùng giá theo báo giá. */
export function mergedContractCost(direct: DirectContractCosts | undefined, fromQuote: Cost[]): Cost[] {
  const own = directContractAgentCost(direct);
  const overridden = new Set(own.map((cost) => cost.label));
  return [...own, ...fromQuote.filter((cost) => !overridden.has(cost.label))];
}

/** Giá gốc phải trả agent theo báo giá gắn với hợp đồng. Thiếu giá gốc thì bỏ dòng, không tính bằng 0. Chỉ Kế toán xem, không in. */
export function contractAgentCost(quote: QuoteRecord | null): Cost[] {
  if (!quote) return [];
  const costs: Cost[] = [];
  const sentOrder = quote.sentQuote?.order;
  const draftOrder = sentOrder
    ? quote.orders.find(row => row.id === sentOrder.id)
    : quote.orders.find(row => row.selected) ?? quote.orders[0];
  const order = sentOrder ?? draftOrder;
  const byCurrency = new Map<string, number>();
  order?.lines.forEach((line, index) => {
    const draftLine = draftOrder?.lines[index];
    const pricedLine = line.originalPrice != null ? line
      : draftLine && draftLine.stt === line.stt && draftLine.productName === line.productName && draftLine.basis === line.basis
        ? draftLine : null;
    if (pricedLine?.originalPrice == null) return;
    const metric = line.basis === "kg" ? line.weightKg : line.basis === "m2" ? line.areaM2 : line.basis === "cbm" ? line.cbm : 1;
    const amount = line.basis === "lump" ? pricedLine.originalPrice : line.quantity == null || metric == null ? null : line.quantity * metric * pricedLine.originalPrice;
    const currency = pricedLine.originalCurrency || (pricedLine === line ? order.currency : draftOrder?.currency) || order.currency;
    if (amount != null) byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + amount);
  });
  for (const [currency, sum] of byCurrency) costs.push({ label: "Giá gốc hàng", currency, amount: Math.round(sum * 1000) / 1000 });
  const sheet = quote.customerKind === "LOGISTICS" ? quote : quote.logisticsSheet;
  const logistics = sheet && logisticsQuoteFinancials(sheet).cost;
  if (logistics != null) costs.push({ label: "Giá gốc vận chuyển", currency: "VND", amount: logistics });
  return costs;
}

/** Chi phí giá vốn quy VND (giá gốc hàng + vận chuyển) theo tỷ giá của hợp đồng. Null khi chưa có giá gốc hoặc thiếu tỷ giá. */
export function contractCostVnd(costs: Cost[], vndRates: Record<string, number>): number | null {
  if (costs.length === 0) return null;
  let total = 0;
  for (const cost of costs) {
    const rate = cost.currency === "VND" ? 1 : Number(vndRates[cost.currency]);
    if (!(rate > 0)) return null;
    total += cost.amount * rate;
  }
  return Math.round(total);
}
