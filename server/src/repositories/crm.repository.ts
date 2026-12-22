import type { CrmContacts, CrmHandler, QuoteWorkflow, ListPage, PageRequest, RepeatQuoteInput } from "@speego/shared";
import type {
  ContractListSearch,
  MessageListSearch,
  PotentialListSearch,
  QuoteListSearch,
} from "../search/crm-list-search";
import type {
  AccountingContractInput,
  CreateContractInput,
  CreateDirectContractInput,
  DirectContractCosts,
  ConvertMessageInput,
  CreateMessageInput,
  CrmLane,
  IndustryCategory,
  OpsContractInput,
  QuoteCurrency,
  QuoteBank,
  QuoteDesk,
  QuoteNotes,
  QuoteOrder,
  SaleContractPaymentInput,
  SentQuote,
  QuoteTemplateInput,
  UpdateMessageInput,
  UpdatePotentialInput,
  UpdateQuoteInput,
  UpdateQuoteOutcomeInput,
} from "@speego/shared";

export type { CrmLane, QuoteDesk };

export type ContractView = "sale" | "ops" | "accounting";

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
  /** Nguồn của mess (SPEEGO NAIL, SPEEGO US…); khách tiềm năng lấy theo. */
  brand: string | null;
  /** Nháp thông tin sản phẩm/đơn hàng của Sale; chuyển sang báo giá khi bấm Chuyển. */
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
  /** Đã có báo giá tạo hợp đồng. */
  contracted: boolean;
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
  sourcingNote?: string | null;
  quoteStatus: string;
  contractStatus: string;
  orders: QuoteOrder[];
  notes: QuoteNotes;
  bank: QuoteBank;
  sentQuote: SentQuote | null;
  logisticsQuoteId: string | null;
  logisticsSheet: QuoteSheet | null;
  sourcingContext: { order: QuoteOrder; opsNote: string | null; draftChanged?: boolean } | null;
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

export interface RfqQuoteRecord extends QuoteRecord {
  desk: QuoteDesk;
}

export type ReassignQuoteResult = QuoteRecord | "missing" | "kind" | "desk" | "taken";

export type QuoteRequestResult =
  | { quote: QuoteRecord; created: boolean; desk: QuoteDesk }
  | "missing"
  | "kind";

export type LogisticsQuoteRequestResult =
  | { quote: QuoteRecord; created: boolean }
  | "missing"
  | "kind"
  | "empty";

export interface ContractPaymentLine {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  paidOn: string | null;
  note: string;
  images: string[];
}

export interface ContractConfirmationLine {
  amount: number;
  currency: string;
  exchangeRate: number | null;
  note: string;
  images: string[];
}

export interface ContractRecord {
  saleOwnerId?: string | null;
  contacts?: CrmContacts;
  id: string;
  code: string;
  lane: CrmLane;
  quoteId: string | null;
  quoteCode: string | null;
  quoteDesk: QuoteDesk | null;
  customerName: string;
  saleName: string | null;
  shipTo: string | null;
  product: string | null;
  industry: IndustryCategory | null;
  quantity: number | null;
  currency: QuoteCurrency;
  productValue: number;
  shippingCost: number;
  /** Giá và cước theo loại tiền đã nhập. Không quy đổi chung. */
  amounts: { product: { currency: string; amount: number; converted?: number }[]; shipping: { currency: string; amount: number; converted?: number }[]; vndRates?: Record<string, number> };
  totalValue: number;
  paidAmount: number;
  payments: ContractPaymentLine[];
  balance: number;
  signedOn: string | null;
  dataLakeDate?: string | null;
  opsStatus: string;
  tracking: string;
  trackingInternational: string;
  trackingDomestic: string;
  note1: string;
  note2: string;
  chinaWarehouseOn: string | null;
  containerOn: string | null;
  shipDepartedOn: string | null;
  inTransitOn: string | null;
  arrivalOn: string | null;
  customsClearedOn: string | null;
  deliveryOn: string | null;
  sentToAccountingAt: string | null;
  sentToOpsAt: string | null;
  confirmedBackAt: string | null;
  confirmedAmount: number | null;
  accountingStatus: string | null;
  /** Giá gốc trả agent, chỉ gắn khi Kế toán xem; không in. */
  agentCost?: { label: string; currency: string; amount: number }[];
  directCosts?: DirectContractCosts;
  /** Các lần kế toán xác nhận (số tiền + ảnh về TK). */
  confirmations: ContractConfirmationLine[];
  images: string[];
  createdAt: string;
  updatedAt: string;
}

export type ContractDocumentGroup = "sale" | "ops" | "accounting";

export interface ContractDocumentRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  publicId: string;
  resourceType: "image" | "raw";
  creatorId: string | null;
  creatorGroup: ContractDocumentGroup;
  /** ho_so: ảnh, bản scan, CCCD của hợp đồng; tai_lieu: tài liệu thanh toán / vận hành. */
  kind: "tai_lieu" | "ho_so";
  createdAt: string;
}

export interface ContractDocumentInput {
  kind?: "tai_lieu" | "ho_so";
  name: string;
  mimeType: string;
  size: number;
  url: string;
  publicId: string;
  resourceType: "image" | "raw";
  creatorGroup: ContractDocumentGroup;
}

export interface CustomerOrderRecord {
  contractId: string;
  signedOn: string | null;
  quantity: string | null;
  orderId: string;
  createdAt: string;
  destination: string | null;
  product: string | null;
  status: string | null;
  tracking: string | null;
  trackingInternational: string | null;
  trackingDomestic: string | null;
  chinaWarehouseOn: string | null;
  shipDepartedOn: string | null;
  inTransitOn: string | null;
  arrivalOn: string | null;
  customsClearedOn: string | null;
  expectedDelivery: string | null;
  documents: Pick<ContractDocumentRecord, "id" | "name" | "mimeType" | "size" | "url" | "createdAt">[];
}

export interface CrmRepository {
  pageMessages(lane: CrmLane, search: MessageListSearch, page: PageRequest): Promise<ListPage<MessageRecord>>;
  pagePotentials(lane: CrmLane, search: PotentialListSearch, page: PageRequest): Promise<ListPage<PotentialRecord>>;
  pageQuotes(lanes: readonly CrmLane[], desk: QuoteDesk, search: QuoteListSearch, page: PageRequest, allowedKinds?: readonly string[] | null): Promise<ListPage<QuoteRecord & { lane: CrmLane }>>;
  pageRfqQuotes(lane: CrmLane, search: QuoteListSearch, desk: "" | QuoteDesk, page: PageRequest): Promise<ListPage<RfqQuoteRecord>>;
  pageContracts(lane: CrmLane, sentOnly: boolean, view: ContractView, search: ContractListSearch, page: PageRequest): Promise<ListPage<ContractRecord>>;
  listSales(lane: CrmLane): Promise<{ id: string; name: string }[]>;
  potentialHistory(lane: CrmLane, id: string, allowedKinds?: readonly string[] | null): Promise<import("@speego/shared").CrmActivity[]>;
  listMessages(lane: CrmLane, search: MessageListSearch): Promise<MessageRecord[]>;
  createDirectPotential(lane: CrmLane, message: CreateMessageInput, conversion: ConvertMessageInput, creatorId: string): Promise<PotentialRecord>;
  createMessage(lane: CrmLane, input: CreateMessageInput, creatorId?: string): Promise<MessageRecord>;
  /** Người tạo mess: id, null nếu chưa rõ, "missing" nếu không có mess. */
  messageCreator(lane: CrmLane, id: string): Promise<string | null | "missing">;
  updateMessageProcessing(lane: CrmLane, id: string, status: MessageRecord["processingStatus"]): Promise<MessageRecord | null>;
  updateMessage(lane: CrmLane, id: string, input: UpdateMessageInput): Promise<MessageRecord | null>;
  deleteMessage(lane: CrmLane, id: string): Promise<"ok" | "missing" | "linked">;
  convertMessage(lane: CrmLane, id: string, input: ConvertMessageInput): Promise<{ message: MessageRecord; potential: PotentialRecord } | "missing" | "lost">;
  listPotentials(lane: CrmLane, search: PotentialListSearch): Promise<PotentialRecord[]>;
  updatePotential(lane: CrmLane, id: string, input: UpdatePotentialInput): Promise<PotentialRecord | null>;
  savePotentialOrder(lane: CrmLane, id: string, order: QuoteOrder): Promise<boolean>;
  deletePotential(lane: CrmLane, id: string): Promise<boolean>;
  listQuotes(
    lane: CrmLane,
    desk: QuoteDesk,
    search: QuoteListSearch,
    allowedKinds?: readonly string[] | null,
  ): Promise<QuoteRecord[]>;
  listRfqQuotes(lane: CrmLane, search: QuoteListSearch, desk: "" | "sourcing" | "logistics"): Promise<RfqQuoteRecord[]>;
  reassignRfqQuote(lane: CrmLane, id: string, potentialId: string): Promise<ReassignQuoteResult>;
  deleteRfqQuote(lane: CrmLane, id: string): Promise<boolean>;
  requestQuote(lane: CrmLane, potentialId: string, source?: "DATA_LAKE"): Promise<QuoteRequestResult>;
  requestRepeatQuote(lane: CrmLane, sourceId: string, input: RepeatQuoteInput): Promise<QuoteRequestResult | "contract">;
  recordQuoteRequest(lane: CrmLane, desk: QuoteDesk, id: string): Promise<QuoteRecord | null>;
  requestLogisticsQuote(lane: CrmLane, sourcingQuoteId: string): Promise<LogisticsQuoteRequestResult>;
  findQuote(lane: CrmLane, desk: QuoteDesk, id: string): Promise<QuoteRecord | null>;
  findQuoteByPotential(lane: CrmLane, desk: QuoteDesk, potentialId: string): Promise<QuoteRecord | null>;
  updateSourcingNote(lane: CrmLane, id: string, note: string): Promise<void>;
  updateQuote(lane: CrmLane, desk: QuoteDesk, id: string, input: UpdateQuoteInput): Promise<QuoteRecord | "missing" | "template">;
  updateQuoteOutcome(lane: CrmLane, desk: QuoteDesk, id: string, input: UpdateQuoteOutcomeInput): Promise<QuoteRecord | "missing" | "locked">;
  sendQuote(lane: CrmLane, desk: QuoteDesk, id: string, input: UpdateQuoteInput): Promise<QuoteRecord | "missing" | "empty" | "selection" | "template">;
  returnQuote(lane: CrmLane, desk: QuoteDesk, id: string): Promise<QuoteRecord | "missing" | "state" | "contract">;
  listQuoteTemplates(desk: QuoteDesk): Promise<QuoteTemplateRecord[]>;
  createQuoteTemplate(desk: QuoteDesk, input: QuoteTemplateInput): Promise<QuoteTemplateRecord | "duplicate">;
  updateQuoteTemplate(desk: QuoteDesk, id: string, input: QuoteTemplateInput): Promise<QuoteTemplateRecord | "missing" | "duplicate">;
  deleteQuoteTemplate(desk: QuoteDesk, id: string): Promise<"ok" | "missing" | "used">;
  listContracts(lane: CrmLane, sentOnly: boolean, view: ContractView, search: ContractListSearch): Promise<ContractRecord[]>;
  listCustomerOrdersByPhone(phone: string): Promise<CustomerOrderRecord[]>;
  listContractDocuments(lane: CrmLane, id: string): Promise<ContractDocumentRecord[] | "missing">;
  createContractDocument(lane: CrmLane, id: string, input: ContractDocumentInput, creatorId: string): Promise<ContractDocumentRecord | "missing">;
  deleteContractDocument(lane: CrmLane, id: string, documentId: string, groups: ContractDocumentGroup[]): Promise<boolean>;
  findContractById(lane: CrmLane, id: string, view: ContractView): Promise<ContractRecord | null>;
  createContract(lane: CrmLane, quoteId: string, input: CreateContractInput, source?: "DATA_LAKE"): Promise<ContractRecord | "missing">;
  createDirectContract(lane: CrmLane, input: CreateDirectContractInput): Promise<ContractRecord>;
  updateOpsContract(lane: CrmLane, id: string, input: OpsContractInput): Promise<ContractRecord | "missing">;
  updateAccountingContract(lane: CrmLane, id: string, input: AccountingContractInput): Promise<ContractRecord | "missing" | "pending">;
  updateDirectContract(lane: CrmLane, id: string, input: CreateDirectContractInput): Promise<ContractRecord | "missing" | "invalid">;
  updateCommercialContract(lane: CrmLane, id: string, input: SaleContractPaymentInput): Promise<ContractRecord | "missing" | "invalid">;
  resendContract(lane: CrmLane, id: string, target: "ops" | "accounting" | "parties"): Promise<ContractRecord | "missing" | "pending">;
}
