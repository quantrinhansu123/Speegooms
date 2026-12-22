import { applyLogisticsDeskSave, preserveQuotePrices, quoteDeskPatch } from "./quote-edit-policy";
import { normalizeQuoteRates, type VndRates } from "./quote-rates";
import { contractQuoteMessage, contractQuoteProblems, createDirectContractSchema, hasSalesTeamRole, isCombinedSourcing, orderShippingChanged, quoteAccessKind, quoteMissingPackagingIssue, quotePackageIssue, quotePaymentSummary, quoteVndRateError } from "@speego/shared";
import {
  canAccessQuoteDesk,
  canEditQuoteDesk,
  type QuoteOrder,
  canViewCustomerKind,
  canViewQuote,
  visibleCustomerKinds,
  visibleKindsForDesk,
  type AccountingContractInput,
  type ConvertMessageInput,
  type CreateContractInput,
  type CreateDirectContractInput,
  type CreateMessageInput,
  type CrmLane,
  type OpsContractInput,
  type PublicUser,
  type QuoteDesk,
  type QuoteTemplateInput,
  type Role,
  type SaleContractPaymentInput,
  type UpdateMessageInput,
  type UpdatePotentialInput,
  type UpdateQuoteInput,
  type UpdateQuoteOutcomeInput,
} from "@speego/shared";
import { can } from "../config/permissions";
import type { PageRequest, QuoteWorkflow, RepeatQuoteInput } from "@speego/shared";
import { emptyPage } from "../lib/pagination";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import { crmActor } from "../lib/crm-actor";
import {
  emptyListSearch,
  type ContractListSearch,
  type MessageListSearch,
  type PotentialListSearch,
  type QuoteListSearch,
} from "../search/crm-list-search";
import type {
  CrmRepository,
  CustomerOrderRecord,
  ContractDocumentGroup,
  ContractDocumentInput,
  ContractDocumentRecord,
  MessageRecord,
  PotentialRecord,
  ContractRecord,
  ContractView,
  QuoteRecord,
  QuoteTemplateRecord,
  RfqQuoteRecord,
} from "../repositories/crm.repository";
import type { PostgresAssignmentRepository } from "../adapters/postgres/chia-don.repository";
import type { NotificationService } from "./notification.service";
import type { CrmImportService, ImportResult } from "./crm-import.service";
import type { ImportKind } from "./crm-import-sheets";
import type { WpAccountService } from "./wp-account.service";

export interface QuoteTracking {
  potential: PotentialRecord | null;
  quotes: RfqQuoteRecord[];
  contracts: ContractRecord[];
}

type MessageActor = Pick<PublicUser, "id" | "role" | "extraRoles"> & { name?: string };

export class CrmService {
  constructor(
    private readonly crm: CrmRepository | null,
    private readonly notifications: NotificationService | null = null,
    private readonly imports: CrmImportService | null = null,
    private readonly assignment: Pick<PostgresAssignmentRepository, "assign" | "assignees"> | null = null,
    private readonly wpAccounts: Pick<WpAccountService, "provisionContract"> | null = null,
    private readonly rates: { map(): Promise<VndRates> } | null = null,
  ) {}

  /** Tỷ giá trên báo giá lấy theo tỷ giá chung của Admin, không nhận số nhân viên nhập tay. */
  private async globalRated<T extends Pick<UpdateQuoteInput, "orders" | "notes">>(input: T, current: QuoteRecord): Promise<T> {
    // Sale yêu cầu báo giá lại: không giữ tỷ giá của lần trước, lấy tỷ giá chung hiện hành.
    const stored = current.quoteStatus === "CHUA_CO_BAO_GIA_LAI" ? { orders: [], notes: {} as QuoteRecord["notes"] } : current;
    return this.rates ? normalizeQuoteRates(input, stored, await this.rates.map()) : input;
  }

  /**
   * Báo giá mới cho Vận hành: chia xoay vòng cho một người (bỏ qua người đang off) và chỉ người đó nhận thông báo.
   * Không chia được (chưa có danh sách, mọi người đang off) thì báo Admin / Vận hành xử lý.
   */
  private async notifyQuoteRequest(
    actor: PublicUser,
    lane: CrmLane,
    desk: QuoteDesk,
    quote: { id: string; code: string; customerKind: string | null },
    kind: string | null,
  ): Promise<void> {
    const assignee = await this.assignment?.assign(lane, desk, quote.id).catch(() => null);
    if (assignee) await this.notifications?.notifyQuoteAssigned(actor, assignee.id, lane, desk, quote.code, quote.id);
    else await this.notifications?.notifyQuoteRequested(actor, lane, desk, quote.code, quote.id, kind);
  }

  /** Sourcing gửi lại báo giá: báo cho người Logistics phụ trách đơn biết có thông tin mới (không chia lại đơn). */
  private async notifyLogisticsQuoteUpdated(actor: PublicUser, lane: CrmLane, quote: { id: string; code: string; customerKind: string | null; quoteWorkflow: QuoteWorkflow }): Promise<void> {
    const assignee = (await this.assignment?.assignees(lane, "logistics").catch(() => null))?.[quote.id];
    if (assignee) await this.notifications?.notifyQuoteUpdatedForLogistics(actor, assignee.id, lane, quote.code, quote.id);
    else await this.notifyQuoteRequest(actor, lane, "logistics", quote, quoteAccessKind(quote));
  }

  private async provisionWpAccount(contractId: string): Promise<void> {
    try {
      await this.wpAccounts?.provisionContract(contractId);
    } catch {
      // The contract is already committed; provisioning can be retried from its status panel.
      logger.warn("WP account provisioning could not start", { contractId });
    }
  }

  /** Dùng danh tính request, cùng nguồn với quyền và lịch sử CRM ở repository. */
  private async assignedQuoteIds(lane: CrmLane): Promise<string[] | undefined> {
    const actor = crmActor.getStore();
    if (!actor || (actor.role !== "sourcing" && actor.role !== "logistics")) return undefined;
    if (!this.assignment) throw new AppError(503, "UNAVAILABLE", "Chia đơn cần kết nối Postgres");
    const assignees = await this.assignment.assignees(lane, actor.role);
    return Object.keys(assignees).filter((id) => assignees[id].id === actor.id);
  }

  private async assertQuoteAssignment(lane: CrmLane, id: string): Promise<void> {
    const ids = await this.assignedQuoteIds(lane);
    if (ids && !ids.includes(id)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
  }

  private async notifyQuoteReturn(actor: PublicUser, lane: CrmLane, desk: QuoteDesk, quote: QuoteRecord): Promise<void> {
    const assignees = await this.assignment?.assignees(lane, desk).catch(() => null);
    const assignee = assignees?.[quote.id];
    await this.notifications?.notifyQuoteReturned(actor, lane, desk, quote.code, quote.id, quoteAccessKind(quote), assignee?.id);
  }

  importTemplate(kind: ImportKind): Promise<{ name: string; body: Buffer }> {
    return this.importer().template(kind);
  }

  importWorkbook(kind: ImportKind, file: Buffer, lanes: readonly CrmLane[], creatorId?: string, source?: "DATA_LAKE"): Promise<ImportResult> {
    return this.importer().importWorkbook(kind, file, lanes, creatorId, source);
  }

  /** Mess chỉ người tạo xem được; Admin và trưởng Sale Global xem tất cả trong tuyến được phép. Không truyền actor = nội bộ, không lọc. */
  listMessages(lane: CrmLane, search: MessageListSearch, actor?: MessageActor): Promise<MessageRecord[]> {
    return this.ready().listMessages(lane, actor && actor.role !== "admin" && !hasSalesTeamRole(actor, lane) ? { ...search, creatorId: actor.id } : search);
  }

  pageMessages(lane: CrmLane, search: MessageListSearch, page: PageRequest, actor: MessageActor) {
    const access = crmActor.getStore()?.salesAccess;
    const team = access?.lane === lane ? access.scope === "team" : actor.role === "admin" || hasSalesTeamRole(actor, lane);
    return this.ready().pageMessages(lane, !team ? { ...search, creatorId: actor.id } : search, page);
  }

  pagePotentials(lane: CrmLane, search: PotentialListSearch, page: PageRequest, role: Role) {
    const action = crmActor.getStore()?.salesAccess?.action;
    const allowedKinds = action === "lead.view" || action === "quote.create" ? null : visibleCustomerKinds(role);
    if (allowedKinds?.length === 0) return Promise.resolve(emptyPage<PotentialRecord>(page));
    return this.ready().pagePotentials(lane, { ...search, allowedKinds }, page);
  }

  async pageQuotes(lane: CrmLane, desk: QuoteDesk, search: QuoteListSearch, page: PageRequest, role: Role, allLanes = false, assigneeId = "") {
    this.assertDeskView(role, desk);
    if (allLanes && (role !== "admin" || desk !== "logistics")) throw new AppError(403, "FORBIDDEN", "Không có quyền xem tất cả tuyến");
    let quoteIds = await this.assignedQuoteIds(lane);
    if (assigneeId) {
      if (!this.assignment) throw new AppError(503, "UNAVAILABLE", "Chia đơn cần kết nối Postgres");
      const byLane = await Promise.all((allLanes ? ["vn", "global"] as const : [lane]).map((item) => this.assignment!.assignees(item, desk)));
      const mine = byLane.flatMap((assignees) => Object.keys(assignees).filter((id) => assignees[id].id === assigneeId));
      quoteIds = quoteIds ? mine.filter((id) => quoteIds!.includes(id)) : mine;
    }
    if (quoteIds?.length === 0) return emptyPage<QuoteRecord & { lane: CrmLane }>(page);
    return this.ready().pageQuotes(allLanes ? ["vn", "global"] : [lane], desk, { ...search, quoteIds }, page, visibleKindsForDesk(role, desk));
  }

  pageRfqQuotes(lane: CrmLane, search: QuoteListSearch, desk: "" | QuoteDesk, page: PageRequest) {
    return this.ready().pageRfqQuotes(lane, search, desk, page);
  }

  async findQuoteAnyDesk(lane: CrmLane, id: string) {
    return await this.ready().findQuote(lane, "sourcing", id) ?? await this.ready().findQuote(lane, "logistics", id);
  }

  pageContracts(lane: CrmLane, sentOnly: boolean, view: ContractView, search: ContractListSearch, page: PageRequest) {
    return this.ready().pageContracts(lane, sentOnly, view, search, page);
  }

  /** Người không phải Admin chạm mess của người khác thì coi như không thấy (404, không lộ sự tồn tại). */
  private async assertMessageAccess(lane: CrmLane, id: string, actor?: MessageActor): Promise<void> {
    if (!actor || actor.role === "admin" || crmActor.getStore()?.salesAccess?.scope === "team") return;
    const creator = await this.ready().messageCreator(lane, id);
    if (creator !== "missing" && creator !== actor.id) throw new AppError(404, "NOT_FOUND", "Không tìm thấy mess");
  }

  /** Chỉ vai trò được chuyển mess mới ghi nháp thông tin đơn hàng; vai trò khác bị bỏ qua, không ghi đè nháp cũ. */
  private withOrderDraft<T extends { order?: unknown }>(input: T, role: Role | undefined): T {
    if (input.order === undefined || (crmActor.getStore()?.salesAccess?.action !== "mess.edit" && role && can(role, "message.convert"))) return input;
    const { order: _ignored, ...rest } = input;
    return rest as T;
  }

  createMessage(lane: CrmLane, input: CreateMessageInput, role?: Role, creatorId?: string): Promise<MessageRecord> {
    return this.ready().createMessage(lane, this.withOrderDraft(input, role), creatorId);
  }

  async createDirectPotential(lane: CrmLane, message: CreateMessageInput, conversion: ConvertMessageInput, actor: PublicUser) {
    const result = await this.ready().createDirectPotential(lane, { ...message, saleName: actor.name }, conversion, actor.id);
    if (conversion.handlerId) await this.notifications?.notifyCrmHandover(actor, lane, result.id, result.fullName ?? result.leadCode, conversion.handlerId).catch(() => undefined);
    return result;
  }

  async updateMessageProcessing(lane: CrmLane, id: string, status: MessageRecord["processingStatus"], actor?: MessageActor): Promise<MessageRecord> {
    await this.assertMessageAccess(lane, id, actor);
    const row = await this.ready().updateMessageProcessing(lane, id, status);
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy mess");
    return row;
  }

  async updateMessage(lane: CrmLane, id: string, input: UpdateMessageInput, role?: Role, actor?: MessageActor): Promise<MessageRecord> {
    await this.assertMessageAccess(lane, id, actor);
    const row = await this.ready().updateMessage(lane, id, this.withOrderDraft(input, role));
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy mess");
    return row;
  }

  async deleteMessage(lane: CrmLane, id: string, actor?: MessageActor): Promise<void> {
    await this.assertMessageAccess(lane, id, actor);
    const result = await this.ready().deleteMessage(lane, id);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy mess");
    if (result === "linked") throw new AppError(409, "CONFLICT", "Hãy xóa khách hàng tiềm năng của mess này trước");
  }

  async convertMessage(lane: CrmLane, id: string, input: ConvertMessageInput, actor?: MessageActor): Promise<{ message: MessageRecord; potential: PotentialRecord }> {
    await this.assertMessageAccess(lane, id, actor);
    const result = await this.ready().convertMessage(lane, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy mess");
    if (result === "lost") throw new AppError(409, "CONFLICT", "Mess đã mất, không chuyển được");
    if (actor && input.handlerId) await this.notifications?.notifyCrmHandover({ id: actor.id, name: actor.name ?? "Nhân viên", role: actor.role }, lane, result.potential.id, result.potential.fullName ?? result.potential.leadCode, input.handlerId).catch(() => undefined);
    return result;
  }

  listPotentials(lane: CrmLane, search: PotentialListSearch, role: Role): Promise<PotentialRecord[]> {
    const allowedKinds = visibleCustomerKinds(role);
    if (allowedKinds && allowedKinds.length === 0) return Promise.resolve([]);
    return this.ready().listPotentials(lane, { ...search, allowedKinds });
  }

  listSales(lane: CrmLane) { return this.ready().listSales(lane); }
  potentialHistory(lane: CrmLane, id: string, role: Role) { return this.ready().potentialHistory(lane, id, crmActor.getStore()?.salesAccess?.action === "lead.view" ? null : visibleCustomerKinds(role)); }

  async updatePotential(lane: CrmLane, id: string, input: UpdatePotentialInput, actor?: PublicUser): Promise<PotentialRecord> {
    const row = await this.ready().updatePotential(lane, id, input);
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
    if (actor && input.handlerId) await this.notifications?.notifyCrmHandover(actor, lane, row.id, row.fullName ?? row.leadCode, input.handlerId).catch(() => undefined);
    return row;
  }

  async savePotentialOrder(lane: CrmLane, id: string, order: QuoteOrder): Promise<void> {
    if (!await this.ready().savePotentialOrder(lane, id, order)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
  }

  async deletePotential(lane: CrmLane, id: string): Promise<void> {
    const ok = await this.ready().deletePotential(lane, id);
    if (!ok) throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
  }

  async listQuotes(lane: CrmLane, desk: QuoteDesk, search: QuoteListSearch, role: Role): Promise<QuoteRecord[]> {
    this.assertDeskView(role, desk);
    const quoteIds = await this.assignedQuoteIds(lane);
    if (quoteIds?.length === 0) return [];
    return this.ready().listQuotes(lane, desk, { ...search, quoteIds, unlimited: role === "admin" && desk === "logistics" }, visibleKindsForDesk(role, desk));
  }

  listRfqQuotes(lane: CrmLane, search: QuoteListSearch, desk: "" | "sourcing" | "logistics"): Promise<RfqQuoteRecord[]> {
    return this.ready().listRfqQuotes(lane, search, desk);
  }

  private assertDeskView(role: Role, desk: QuoteDesk): void {
    if (!canAccessQuoteDesk(role, desk)) throw new AppError(403, "FORBIDDEN", "Không có quyền xem bàn báo giá này");
  }

  private assertDeskEdit(role: Role, desk: QuoteDesk): void {
    if (!canEditQuoteDesk(role, desk)) throw new AppError(403, "FORBIDDEN", "Không có quyền thao tác bàn báo giá này");
  }

  /** Kiểm tra quyền sửa bàn và quyền với nhóm khách của bản ghi. */
  private async assertQuoteEdit(lane: CrmLane, desk: QuoteDesk, id: string, role: Role): Promise<QuoteRecord> {
    this.assertDeskEdit(role, desk);
    await this.assertQuoteAssignment(lane, id);
    const quote = await this.ready().findQuote(lane, desk, id);
    if (!quote) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (!canViewQuote(role, desk, quoteAccessKind(quote))) {
      throw new AppError(403, "FORBIDDEN", "Không có quyền với báo giá này");
    }
    return quote;
  }

  async reassignRfqQuote(lane: CrmLane, id: string, potentialId: string): Promise<QuoteRecord> {
    const result = await this.ready().reassignRfqQuote(lane, id, potentialId);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá hoặc khách hàng tiềm năng trên tuyến này");
    if (result === "kind") throw new AppError(400, "RULE", "Chọn loại khách trước khi báo giá");
    if (result === "desk") throw new AppError(409, "CONFLICT", "Khách này không cùng bàn báo giá trên tuyến đang chọn");
    if (result === "taken") throw new AppError(409, "CONFLICT", "Khách này đã có báo giá");
    return result;
  }

  async deleteRfqQuote(lane: CrmLane, id: string): Promise<void> {
    const ok = await this.ready().deleteRfqQuote(lane, id);
    if (!ok) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá trên tuyến này");
  }

  async requestQuote(
    lane: CrmLane,
    potentialId: string,
    actor?: PublicUser,
  ): Promise<{ quote: QuoteRecord; created: boolean; desk: QuoteDesk }> {
    const result = await this.ready().requestQuote(lane, potentialId);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
    if (result === "kind") throw new AppError(400, "RULE", "Chọn loại khách trước khi báo giá");
    if (result.created && actor) {
      await this.notifyQuoteRequest(actor, lane, result.desk, result.quote, quoteAccessKind(result.quote));
    }
    return result;
  }

  async requestRepeatQuote(lane: CrmLane, sourceId: string, input: RepeatQuoteInput, actor?: PublicUser) {
    const result = await this.ready().requestRepeatQuote(lane, sourceId, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
    if (result === "contract") throw new AppError(400, "RULE", "Khách chưa tạo hợp đồng");
    if (result === "kind") throw new AppError(400, "RULE", "Chọn nhu cầu trước khi báo giá");
    if (result.created && actor) await this.notifyQuoteRequest(actor, lane, result.desk, result.quote, quoteAccessKind(result.quote));
    return result;
  }

  /** Báo giá nguồn để Sale in file hợp đồng từ hợp đồng đã tạo. */
  async contractSource(lane: CrmLane, quoteId: string, role: Role): Promise<QuoteRecord> {
    const sourcing = await this.ready().findQuote(lane, "sourcing", quoteId);
    const desk: QuoteDesk = sourcing ? "sourcing" : "logistics";
    const quote = sourcing ?? await this.ready().findQuote(lane, "logistics", quoteId);
    if (!quote) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    // Sale có contract.create nhưng không vào bàn báo giá: bỏ qua canViewQuote (scope bàn = []).
    if (canAccessQuoteDesk(role, desk) && !canViewQuote(role, desk, quoteAccessKind(quote))) {
      throw new AppError(403, "FORBIDDEN", "Không có quyền với báo giá này");
    }
    return quote;
  }

  /** Logistics mở đơn thuần logistics đã có để nhập giá, không tạo báo giá mới. */
  async potentialLogisticsQuote(lane: CrmLane, potentialId: string, role: Role): Promise<QuoteRecord> {
    this.assertDeskView(role, "logistics");
    const quote = await this.ready().findQuoteByPotential(lane, "logistics", potentialId);
    if (!quote || quote.customerKind !== "LOGISTICS") {
      throw new AppError(404, "NOT_FOUND", "Sale chưa tạo thông tin đơn hàng");
    }
    await this.assertQuoteAssignment(lane, quote.id);
    if (!canViewQuote(role, "logistics", quoteAccessKind(quote))) {
      throw new AppError(403, "FORBIDDEN", "Không có quyền với báo giá này");
    }
    return quote;
  }

  /** Sale đã nhập đơn hàng thuần logistics và chuyển cho bàn Logistics lập báo giá. */
  async handoffLogisticsOrder(lane: CrmLane, quoteId: string, actor: PublicUser): Promise<QuoteRecord> {
    const quote = await this.ready().findQuote(lane, "logistics", quoteId);
    if (!quote) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (quote.customerKind !== "LOGISTICS") throw new AppError(409, "CONFLICT", "Chỉ khách thuần logistics mới chuyển theo luồng này");
    if (quote.shippingMode === "SEA" && quote.logisticsClass === "FCL") {
      const fcl = quote.notes.fcl;
      if (!fcl?.commodity.trim() || !fcl.weight.trim() || !fcl.volume.trim()) {
        throw new AppError(400, "RULE", "Nhập hàng hóa, trọng lượng và số lượng/loại container trước khi chuyển logistics");
      }
    } else if (quote.orders.length === 0 || quote.orders.some((order) => order.lines.length === 0 || order.lines.some((line) => line.packages.length === 0 && !(line.weightKg != null && line.weightKg > 0)))) {
      throw new AppError(400, "RULE", "Nhập đơn hàng và quy cách đóng gói hoặc cân tính cước mỗi dòng trước khi chuyển logistics");
    }
    const requested = await this.ready().recordQuoteRequest(lane, "logistics", quoteId);
    if (!requested) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    await this.notifyQuoteRequest(actor, lane, "logistics", requested, quote.customerKind);
    return requested;
  }

  /** Sale đã nhập mặt hàng tìm hàng và chuyển cho bàn Sourcing lập báo giá. */
  async handoffSourcingOrder(lane: CrmLane, quoteId: string, actor: PublicUser): Promise<QuoteRecord> {
    const quote = await this.ready().findQuote(lane, "sourcing", quoteId);
    if (!quote) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (quote.customerKind !== "SOURCING") throw new AppError(409, "CONFLICT", "Chỉ khách Tìm hàng mới chuyển cho Sourcing");
    const ready = quote.orders.some((order) => order.lines.some((line) => line.productName?.trim() && line.quantity != null && line.quantity > 0));
    if (!ready) throw new AppError(400, "RULE", "Nhập mặt hàng và số lượng trước khi chuyển Sourcing");
    const requested = await this.ready().recordQuoteRequest(lane, "sourcing", quoteId);
    if (!requested) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    await this.notifyQuoteRequest(actor, lane, "sourcing", requested, quote.customerKind);
    return requested;
  }

  async requestLogisticsQuote(
    lane: CrmLane,
    sourcingQuoteId: string,
    actor: PublicUser,
  ): Promise<{ quote: QuoteRecord; created: boolean }> {
    await this.assertQuoteEdit(lane, "sourcing", sourcingQuoteId, actor.role);
    const result = await this.ready().requestLogisticsQuote(lane, sourcingQuoteId);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá Sourcing");
    if (result === "kind") throw new AppError(409, "CONFLICT", "Chỉ khách Sourcing mới tạo báo giá Logistics");
    if (result === "empty") throw new AppError(400, "RULE", "Nhập thông tin đơn hàng ở Sourcing trước khi chuyển sang Logistics");
    await this.notifyQuoteRequest(actor, lane, "logistics", result.quote, quoteAccessKind(result.quote));
    return result;
  }

  /** Ghi chú của Sourcing để Sale và Logistics đọc; chỉ người sửa được bàn Sourcing mới ghi. */
  async updateSourcingNote(lane: CrmLane, id: string, note: string, role: Role): Promise<void> {
    await this.assertQuoteEdit(lane, "sourcing", id, role);
    await this.ready().updateSourcingNote(lane, id, note);
  }

  async updateQuote(
    lane: CrmLane,
    desk: QuoteDesk,
    id: string,
    input: UpdateQuoteInput,
    options: { contentOnly: boolean; role: Role; manualContent?: boolean },
  ): Promise<QuoteRecord> {
    if (options.contentOnly) await this.assertQuoteAssignment(lane, id);
    else await this.assertQuoteEdit(lane, desk, id, options.role);
    const current = await this.ready().findQuote(lane, desk, id);
    if (!current) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    const content = options.contentOnly ? preserveQuotePrices(current, input) : input;
    const deskPatch = quoteDeskPatch(desk, current, content);
    const rawPatch = desk === "logistics"
      ? applyLogisticsDeskSave(current, input, content, deskPatch, {
        contentOnly: options.contentOnly,
        canOps: !options.manualContent && can(options.role, "quote.ops"),
        canRequest: options.manualContent || can(options.role, "quote.request"),
      })
      : deskPatch;
    const patch = await this.globalRated(rawPatch, current);
    const rateError = !options.contentOnly || (desk === "logistics" && can(options.role, "quote.ops"))
      ? quoteVndRateError({ ...current, ...patch }, desk) : null;
    if (rateError) throw new AppError(400, "RULE", rateError);
    const paymentError = desk === "logistics" ? quotePaymentSummary({ ...current, ...patch })?.error : "";
    if (paymentError) throw new AppError(400, "RULE", paymentError);
    const result = await this.ready().updateQuote(lane, desk, id, patch);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (result === "template") throw new AppError(400, "RULE", "Mẫu không thuộc bàn báo giá này");
    return result;
  }

  async updateQuoteOutcome(
    lane: CrmLane,
    desk: QuoteDesk,
    id: string,
    input: UpdateQuoteOutcomeInput,
  ): Promise<QuoteRecord> {
    const result = await this.ready().updateQuoteOutcome(lane, desk, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (result === "locked") throw new AppError(409, "CONFLICT", "Không thể sửa lý do sau khi đã tạo hợp đồng");
    return result;
  }

  async sendQuote(
    lane: CrmLane,
    desk: QuoteDesk,
    id: string,
    input: UpdateQuoteInput,
    actor: PublicUser,
  ): Promise<QuoteRecord> {
    const current = await this.assertQuoteEdit(lane, desk, id, actor.role);
    const patched = quoteDeskPatch(desk, current, input);
    if (!patched.notes.validityDays) throw new AppError(400, "RULE", "Nhập số ngày hiệu lực báo giá trước khi gửi");
    let orders = patched.orders.length > 0 ? patched.orders : current.orders;
    if (orders.length === 0 && current.sourcingContext?.order) {
      orders = [{ ...current.sourcingContext.order, selected: true }];
    }
    if (orders.length > 0 && !orders.some((order) => order.selected)) {
      orders = orders.map((order, index) => ({ ...order, selected: index === 0 }));
    }
    const packageIssue = orders.find((order) => order.selected);
    const issue = packageIssue ? quotePackageIssue(packageIssue, current.customerKind) : null;
    if (issue) throw new AppError(400, "RULE", issue);
    const missingPackaging = desk === "sourcing" && isCombinedSourcing(current) && packageIssue ? quoteMissingPackagingIssue(packageIssue) : null;
    if (missingPackaging) throw new AppError(400, "RULE", missingPackaging);
    const sendInput = await this.globalRated({ ...patched, orders }, current);
    const rateError = quoteVndRateError({ ...current, ...sendInput }, desk);
    if (rateError) throw new AppError(400, "RULE", rateError);
    const paymentError = desk === "logistics" ? quotePaymentSummary({ ...current, ...sendInput })?.error : "";
    if (paymentError) throw new AppError(400, "RULE", paymentError);
    const result = await this.ready().sendQuote(lane, desk, id, sendInput);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (result === "empty") throw new AppError(400, "RULE", "Tạo thông tin đơn hàng trước khi gửi báo giá");
    if (result === "selection") throw new AppError(400, "RULE", "Chọn một mẫu báo giá trước khi gửi");
    if (result === "template") throw new AppError(400, "RULE", "Mẫu không thuộc bàn báo giá này");
    await this.notifications?.notifyQuoteSent(actor, lane, desk, result.code, result.id);
    if (desk === "sourcing" && isCombinedSourcing(result)) {
      if (!current.sentQuote) await this.notifyQuoteRequest(actor, lane, "logistics", result, quoteAccessKind(result));
      else await this.notifyLogisticsQuoteUpdated(actor, lane, result);
    }
    const reopened = await this.reopenLogisticsAfterSourcingChange(lane, desk, current, orders.find((order) => order.selected), actor);
    return reopened ?? result;
  }

  /**
   * KH Sourcing luồng gộp: Sourcing gửi lại với đơn hàng đổi phần ảnh hưởng tới cước thì báo giá Logistics đã gửi
   * không còn khớp. Đưa phiếu Logistics về "Chưa có báo giá lại" và báo Logistics làm lại, để hợp đồng chờ cước mới.
   */
  private async reopenLogisticsAfterSourcingChange(
    lane: CrmLane,
    desk: QuoteDesk,
    current: QuoteRecord,
    sentOrder: UpdateQuoteInput["orders"][number] | undefined,
    actor: PublicUser,
  ): Promise<QuoteRecord | null> {
    if (desk !== "sourcing" || !isCombinedSourcing(current) || !sentOrder) return null;
    const logistics = current.logisticsSheet;
    if (!logistics?.sentQuote || (logistics.quoteStatus !== "DA_CO_BAO_GIA" && logistics.quoteStatus !== "DA_CO_BAO_GIA_LAI")) return null;
    if (!orderShippingChanged(current.sentQuote?.order, sentOrder)) return null;
    const reopened = await this.ready().returnQuote(lane, "logistics", current.id);
    if (typeof reopened === "string") return null;
    await this.notifyQuoteReturn(actor, lane, "logistics", reopened);
    return this.ready().findQuote(lane, "sourcing", current.id);
  }

  async returnQuote(lane: CrmLane, desk: QuoteDesk, id: string, actor?: PublicUser): Promise<QuoteRecord> {
    const result = await this.ready().returnQuote(lane, desk, id);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    if (result === "state") throw new AppError(409, "CONFLICT", "Báo giá chưa được vận hành gửi");
    if (result === "contract") throw new AppError(409, "CONFLICT", "Báo giá đã tạo hợp đồng nên không gửi lại được. Xóa hoặc sửa hợp đồng trước.");
    if (actor) {
      await this.notifyQuoteReturn(actor, lane, desk, result);
    }
    return result;
  }

  listQuoteTemplates(desk: QuoteDesk, role: Role): Promise<QuoteTemplateRecord[]> {
    this.assertDeskView(role, desk);
    return this.ready().listQuoteTemplates(desk);
  }

  async createQuoteTemplate(desk: QuoteDesk, input: QuoteTemplateInput, role: Role): Promise<QuoteTemplateRecord> {
    this.assertDeskEdit(role, desk);
    const result = await this.ready().createQuoteTemplate(desk, input);
    if (result === "duplicate") throw new AppError(409, "CONFLICT", "Đã có mẫu này");
    return result;
  }

  async updateQuoteTemplate(desk: QuoteDesk, id: string, input: QuoteTemplateInput, role: Role): Promise<QuoteTemplateRecord> {
    this.assertDeskEdit(role, desk);
    const result = await this.ready().updateQuoteTemplate(desk, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy mẫu báo giá");
    if (result === "duplicate") throw new AppError(409, "CONFLICT", "Đã có mẫu này");
    return result;
  }

  async deleteQuoteTemplate(desk: QuoteDesk, id: string, role: Role): Promise<void> {
    this.assertDeskEdit(role, desk);
    const result = await this.ready().deleteQuoteTemplate(desk, id);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy mẫu báo giá");
    if (result === "used") throw new AppError(409, "CONFLICT", "Mẫu đang được dùng trong báo giá");
  }

  listContracts(lane: CrmLane, sentOnly: boolean, view: ContractView, search: ContractListSearch): Promise<ContractRecord[]> {
    return this.ready().listContracts(lane, sentOnly, view, search);
  }

  listCustomerOrdersByPhone(phone: string): Promise<CustomerOrderRecord[]> {
    return this.ready().listCustomerOrdersByPhone(phone);
  }

  /** Hồ sơ một khách: tiềm năng, báo giá và hợp đồng liên kết — Sale xem đủ; bàn ops lọc theo ACL. */
  async getQuoteTracking(lane: CrmLane, potentialId: string, role: Role): Promise<QuoteTracking> {
    const potentialIds = [potentialId];
    const quoteSearch = { ...emptyListSearch, quoteStatus: "", contractStatus: "", customerKind: "", potentialIds };
    const [potentials, quotes] = await Promise.all([
      this.ready().listPotentials(lane, { ...emptyListSearch, source: "", potential: "", customerKind: "", customerType: "", potentialIds }),
      this.listTrackingQuotes(lane, quoteSearch, role),
    ]);
    const potential = potentials[0] ?? null;
    // Menu KH tiềm năng / theo dõi: thuần LOGISTICS thì sourcing không xem được.
    if (potential && !canViewCustomerKind(role, potential.customerKind) && !can(role, "quote.rfq")) {
      throw new AppError(403, "FORBIDDEN", "Không có quyền xem hồ sơ khách hàng này");
    }
    const quoteIds = [...new Set(quotes.flatMap((quote) => [quote.id, quote.logisticsQuoteId].filter((id): id is string => Boolean(id))))];
    const contracts = quoteIds.length
      ? await this.ready().listContracts(lane, false, "sale", { ...emptyListSearch, opsStatus: "", accountingStatus: "", quoteIds })
      : [];
    return { potential, quotes, contracts };
  }

  /** Sale/RFQ: đủ hai bàn. Sourcing/Logistics/VH: chỉ phần được phép theo desk policy. */
  private async listTrackingQuotes(
    lane: CrmLane,
    search: QuoteListSearch,
    role: Role,
  ): Promise<RfqQuoteRecord[]> {
    if (can(role, "quote.rfq")) {
      return this.ready().listRfqQuotes(lane, search, "");
    }
    const [sourcing, logistics] = await Promise.all([
      canAccessQuoteDesk(role, "sourcing")
        ? this.listQuotes(lane, "sourcing", search, role)
        : Promise.resolve([]),
      canAccessQuoteDesk(role, "logistics")
        ? this.listQuotes(lane, "logistics", search, role)
        : Promise.resolve([]),
    ]);
    const sourcingRows = sourcing.map((quote) => ({ ...quote, desk: "sourcing" as const }));
    const covered = new Set(sourcingRows.map((quote) => quote.id));
    const logisticsRows = logistics
      .filter((quote) => !isCombinedSourcing(quote) || !covered.has(quote.id))
      .map((quote) => ({ ...quote, desk: "logistics" as const }));
    return [...sourcingRows, ...logisticsRows].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async createDirectContract(lane: CrmLane, input: CreateDirectContractInput, actor: PublicUser): Promise<ContractRecord> {
    const access = crmActor.getStore()?.salesAccess;
    const granted = access?.lane === lane && access.action === "contract.create";
    if (!granted && !can(actor.role, "contract.create")) throw new AppError(403, "FORBIDDEN", "Bạn không có quyền tạo hợp đồng");
    const roles = [actor.role, ...(actor.extraRoles ?? [])];
    const allowedLane = lane === "vn" ? roles.includes("sale-vn") || roles.includes("sale-vn-lead") : roles.includes("sale-global") || roles.includes("sale-global-lead");
    if (!granted && actor.role !== "admin" && !allowedLane) {
      throw new AppError(403, "FORBIDDEN", "Chỉ tạo hợp đồng trên tuyến của bạn");
    }
    const parsed = createDirectContractSchema.parse({ ...input, saleName: actor.name });
    const result = await this.ready().createDirectContract(lane, parsed);
    await this.provisionWpAccount(result.id);
    await this.notifications?.notifyContractCreated(actor, lane, result.code, result.id);
    return result;
  }

  async createContract(
    lane: CrmLane,
    quoteId: string,
    input: CreateContractInput,
    actor?: PublicUser,
  ): Promise<ContractRecord> {
    const source = await this.ready().findQuote(lane, "sourcing", quoteId) ?? await this.ready().findQuote(lane, "logistics", quoteId);
    if (!source) throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    const problems = contractQuoteProblems(source);
    if (problems.length > 0) throw new AppError(409, "CONFLICT", contractQuoteMessage(problems));
    const result = await this.ready().createContract(lane, quoteId, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy báo giá");
    // Hợp đồng đã commit trước khi gọi WP; lỗi đồng bộ không làm mất hợp đồng.
    await this.provisionWpAccount(result.id);
    if (actor) await this.notifications?.notifyContractCreated(actor, lane, result.code, result.id);
    return result;
  }

  async updateOpsContract(lane: CrmLane, id: string, input: OpsContractInput, actor?: PublicUser): Promise<ContractRecord> {
    const result = await this.ready().updateOpsContract(lane, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (actor) await this.notifications?.notifyContractOpsUpdated(actor, lane, result.code, result.id).catch(() => undefined);
    return result;
  }

  async updateAccountingContract(lane: CrmLane, id: string, input: AccountingContractInput): Promise<ContractRecord> {
    const result = await this.ready().updateAccountingContract(lane, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (result === "pending") throw new AppError(409, "CONFLICT", "Vận hành chưa gửi hợp đồng sang kế toán");
    return result;
  }

  async updateDirectContract(lane: CrmLane, id: string, input: CreateDirectContractInput, actor: PublicUser): Promise<ContractRecord> {
    const parsed = createDirectContractSchema.parse({ ...input, saleName: actor.name });
    const result = await this.ready().updateDirectContract(lane, id, parsed);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (result === "invalid") throw new AppError(400, "VALIDATION", "Hợp đồng đã quá ngày xuất container, không thể chỉnh sửa");
    return result;
  }

  async updateCommercialContract(lane: CrmLane, id: string, input: SaleContractPaymentInput): Promise<ContractRecord> {
    const result = await this.ready().updateCommercialContract(lane, id, input);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (result === "invalid") throw new AppError(400, "VALIDATION", "Tổng đã thanh toán (quy đổi VND) không được lớn hơn tổng giá trị hợp đồng");
    return result;
  }

  async sendAccountingFeedback(lane: CrmLane, id: string, actor: PublicUser, message: string): Promise<void> {
    const contract = await this.ready().findContractById(lane, id, "accounting");
    if (!contract) throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (!contract.sentToAccountingAt) throw new AppError(409, "CONFLICT", "Vận hành chưa gửi hợp đồng sang kế toán");
    if (!this.notifications) throw new AppError(503, "UNAVAILABLE", "Chưa thể gửi thông báo");
    await this.notifications.notifyContractResent(actor, lane, "parties", contract.code, contract.id, message);
  }

  async resendContract(
    lane: CrmLane,
    id: string,
    target: "ops" | "accounting" | "parties" | "ops-review",
    actor?: PublicUser,
  ): Promise<ContractRecord> {
    const repo = this.ready();
    const result = target === "ops-review"
      ? await repo.findContractById(lane, id, "accounting")
      : await repo.resendContract(lane, id, target);
    if (!result || result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    if (result === "pending") throw new AppError(409, "CONFLICT", "Vận hành chưa gửi hợp đồng sang kế toán");
    if (actor) await this.notifications?.notifyContractResent(actor, lane, target, result.code, result.id);
    return result;
  }

  async listContractDocuments(lane: CrmLane, id: string): Promise<ContractDocumentRecord[]> {
    const result = await this.ready().listContractDocuments(lane, id);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    return result;
  }

  async createContractDocument(lane: CrmLane, id: string, input: ContractDocumentInput, creatorId: string): Promise<ContractDocumentRecord> {
    const result = await this.ready().createContractDocument(lane, id, input, creatorId);
    if (result === "missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    return result;
  }

  async deleteContractDocument(lane: CrmLane, id: string, documentId: string, groups: ContractDocumentGroup[]): Promise<void> {
    if (!await this.ready().deleteContractDocument(lane, id, documentId, groups)) {
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy tài liệu có thể xóa");
    }
  }

  private ready(): CrmRepository {
    if (!this.crm) throw new AppError(503, "UNAVAILABLE", "CRM cần kết nối Postgres");
    return this.crm;
  }

  private importer(): CrmImportService {
    if (!this.imports) throw new AppError(503, "UNAVAILABLE", "Import cần kết nối Postgres");
    return this.imports;
  }
}
