import type { CrmContacts, CrmHandler, IndustryCategory, QuoteWorkflow } from "@speego/shared";
import type { QuoteBank, QuoteDesk, QuoteNotes, QuoteOrder, SentQuote } from "@speego/shared";

export interface MessageRecord extends CrmHandler {
  saleOwnerId?: string | null;
  id: string;
  messCode: string;
  processingStatus: import("@speego/shared").MessageProcessingStatus;
  source: string;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  status: string;
  goods: string | null;
  industry: IndustryCategory | null;
  demand: string | null;
  customerType: string | null;
  note: string | null;
  market: string | null;
  classification: string | null;
  saleName: string | null;
  painPoint: string | null;
  linkMess: string | null;
  address: string | null;
  /** Nguồn của mess; khách tiềm năng chuyển từ mess lấy nguồn này. */
  brand: string | null;
  /** Nháp thông tin sản phẩm/đơn hàng do Sale nhập trên mess. */
  order: QuoteOrder | null;
  receivedAt: string;
  leadId: string | null;
  leadCode: string | null;
}

export interface PotentialRecord extends CrmHandler {
  saleOwnerId?: string | null;
  id: string;
  leadCode: string;
  /** Đơn hàng Sale nhập cho khách chưa có báo giá. */
  order?: QuoteOrder | null;
  messId: string | null;
  messCode: string | null;
  fullName: string | null;
  companyName: string | null;
  phone: string | null;
  email: string | null;
  source: string;
  productInterest: string | null;
  industry: IndustryCategory | null;
  quantityNote: string | null;
  address: string | null;
  saleNote: string | null;
  potential: string;
  status: string;
  sourcingQuoteStatus: string | null;
  logisticsQuoteStatus: string | null;
  contracted?: boolean;
  customerKind: string | null;
  quoteWorkflow: QuoteWorkflow;
  customerType: string | null;
  brand: string | null;
  careChannel: string | null;
  classification: string | null;
  packSpec: string | null;
  packageDimensions: string | null;
  weightKg: string | null;
  logisticsClass: string | null;
  shippingMode: "AIR" | "SEA" | null;
  shipFromAddress: string | null;
  shipToAddress: string | null;
  linkMess: string | null;
  requirements: string | null;
  requirementImages: string[];
  convertReason: string | null;
  createdAt: string;
}

/** Nguồn khi tạo khách tiềm năng mới (không từ Mess). */
export const leadCreateBrandOptions = [
  ["FACEBOOK_PERSONAL", "Facebook cá nhân", "bg-[#dbeafe] text-[#1e40af]"],
  ["FANPAGE_ORGANIC", "Fanpage Organic", "bg-[#e0e7ff] text-[#3730a3]"],
  ["TIKTOK", "TikTok", "bg-[#f1f5f9] text-[#0f172a]"],
  ["INSTAGRAM", "Instagram", "bg-[#fce7f3] text-[#9d174d]"],
  ["FACEBOOK_GROUP", "Facebook Group", "bg-[#cffafe] text-[#155e75]"],
  ["SELF_SOURCED", "Tự tìm kiếm", "bg-[#f1f5f9] text-[#334155]"],
  ["OTHER", "Khác", "bg-[#f1f5f9] text-[#475569]"],
] as const;

/** Nguồn của Mess. */
export const messBrandOptions = [
  ["SPEEGO_NAIL", "SPEEGO NAIL", "bg-[#fde2e4] text-[#9f1239]"],
  ["SPEEGO_US", "SPEEGO US", "bg-[#fef3c7] text-[#92400e]"],
  ["SPEEGO_CA", "SPEEGO CA", "bg-[#dbeafe] text-[#1e3a8a]"],
  ["SPEEGO_AU", "SPEEGO ÚC", "bg-[#ede9fe] text-[#5b21b6]"],
  ["SPEEGO_EU", "SPEEGO EU", "bg-[#e0f2fe] text-[#0c4a6e]"],
  ["SPEEGO_BUSINESS", "SPEEGO BUSINESS", "bg-[#f3e8ff] text-[#6b21a8]"],
  ["SPEEGO_RETAIL", "SPEEGO RETAIL", "bg-[#dcfce7] text-[#166534]"],
  ["SOURCING", "SOURCING", "bg-[#e0f2fe] text-[#075985]"],
  ["LOGISTICS", "LOGISTICS", "bg-[#ffe4e6] text-[#be123c]"],
  ["FANPAGE_ORGANIC", "Fanpage Organic", "bg-[#e0e7ff] text-[#3730a3]"],
  ["FACEBOOK_GROUP", "Facebook Group", "bg-[#cffafe] text-[#155e75]"],
  ["SELF_SOURCED", "Tự tìm", "bg-[#f1f5f9] text-[#334155]"],
] as const;

/** Mọi nguồn để hiển thị nhãn và sửa khách tiềm năng. */
export const brandOptions = [...messBrandOptions, ...leadCreateBrandOptions.filter(([value]) => !messBrandOptions.some(([mess]) => mess === value))] as const;

export const demandOptions = [
  ["SHIPPING", "Vận chuyển"],
  ["SOURCING", "Tìm hàng"],
] as const;

export const messageClassificationOptions = [
  ["HOT", "Hot"],
  ["WARM", "Warm"],
  ["COLD", "Cold"],
  ["DEAD", "Dead"],
] as const;

export const customerTypeOptions = [
  ["INDIVIDUAL", "Cá nhân"],
  ["PRINCIPAL", "Chủ tiệm"],
  ["ENTERPRISE", "Doanh nghiệp"],
] as const;

export const customerKindOptions = [
  ["SOURCING", "Sourcing"],
  ["LOGISTICS", "Thuần logistics"],
] as const;

export const classificationOptions = [
  ["LCL", "LCL"],
  ["FCL", "FCL"],
] as const;

export const careChannelOptions = [
  ["FACEBOOK", "FACEBOOK"],
  ["ZALO", "ZALO"],
  ["WHATSAPP", "WHATSAPP"],
  ["VIBER", "VIBER"],
] as const;

export interface RfqQuoteRecord extends QuoteRecord {
  desk: "sourcing" | "logistics";
}

export interface QuoteRecord extends CrmHandler {
  saleOwnerId?: string | null;
  contacts?: CrmContacts;
  id: string;
  code: string;
  potentialId: string;
  leadCode: string;
  customerName: string | null;
  companyName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  customerKind: string | null;
  quoteWorkflow: QuoteWorkflow;
  customerType: string | null;
  brand: string | null;
  potential: string | null;
  careChannel: string | null;
  classification: string | null;
  goods: string | null;
  industry: IndustryCategory | null;
  nonCloseReason: string | null;
  quantityNote: string | null;
  saleNote: string | null;
  packSpec: string | null;
  packageDimensions: string | null;
  weightKg: string | null;
  logisticsClass: string | null;
  shippingMode: "AIR" | "SEA" | null;
  shipFromAddress: string | null;
  shipToAddress: string | null;
  messCode: string | null;
  linkMess: string | null;
  templateId: string | null;
  templateName: string | null;
  opsNote: string | null;
  quoteStatus: string;
  contractStatus: string;
  orders: QuoteOrder[];
  notes: QuoteNotes;
  bank: QuoteBank;
  sentQuote: SentQuote | null;
  logisticsQuoteId: string | null;
  logisticsSheet: QuoteSheet | null;
  sourcingContext: { order: QuoteOrder; opsNote: string | null; draftChanged?: boolean } | null;
  sourcingNote?: string | null;
  requirements: string | null;
  requirementImages: string[];
  createdAt: string;
  requestedAt?: string;
}

export interface QuoteSheet {
  templateId: string | null;
  templateName: string | null;
  opsNote: string | null;
  quoteStatus: string;
  contractStatus: string;
  orders: QuoteOrder[];
  notes: QuoteNotes;
  bank: QuoteBank;
  sentQuote: SentQuote | null;
}

export interface QuoteTemplateRecord {
  id: string;
  name: string;
  content: string | null;
  createdAt: string;
}

export const quoteStatusOptions = [
  ["CHUA_CO_BAO_GIA", "Chưa có báo giá"],
  ["DA_CO_BAO_GIA", "Đã có báo giá"],
  ["CHUA_CO_BAO_GIA_LAI", "Chưa có báo giá lại"],
  ["DA_CO_BAO_GIA_LAI", "Đã có báo giá lại"],
] as const;

export const contractStatusOptions = [
  ["CHUA_TAO", "Chưa tạo"],
  ["DA_TAO", "Đã tạo"],
] as const;

export const potentialOptions = [
  ["POTENTIAL", "Tiềm năng"],
  ["CLOSING", "Đang chốt"],
  ["DEPOSITED", "Đã cọc"],
  ["NOT_ORDERED", "Không đặt"],
] as const;

export const messageStatusLabels: Record<string, string> = {
  NEW: "Mới",
  CONTACTED: "Đã liên hệ",
  QUALIFIED: "Đủ điều kiện",
  CONVERTED: "Đã chuyển",
  LOST: "Mất",
  DORMANT: "Ngủ",
};

export function labelOf(options: readonly (readonly [string, string])[], value: string | null): string {
  return options.find((item) => item[0] === value)?.[1] ?? value ?? "—";
}

export const deskLabels: Record<QuoteDesk, string> = {
  sourcing: "Sourcing",
  logistics: "Logistics",
};

export function deskLabel(desk: QuoteDesk): string {
  return deskLabels[desk];
}
