import { expandExtraRole, type CrmLane, type ExtraRole, type PublicUser, type QuoteDesk, type Role } from "@speego/shared";
import type { Request, Response } from "express";
import { readPagination } from "../lib/pagination";
import { can, type Permission } from "../config/permissions";
import { isImportKind } from "../services/crm-import-sheets";
import { crmActor } from "../lib/crm-actor";
import { AppError } from "../lib/errors";
import { contractAgentCost, mergedContractCost } from "../services/contract-cost";
import type { ContractDocumentGroup, ContractView } from "../repositories/crm.repository";
import { readContractSearch, readMessageSearch, readPotentialSearch, readQuoteDeskFilter, readQuoteSearch } from "../search/parse-list-search";
import type { CrmService } from "../services/crm.service";

const documentPermissions = {
  sale: "contract.create",
  ops: "contract.ops",
  accounting: "contract.accounting",
} as const satisfies Record<ContractDocumentGroup, Permission>;

function manageableDocumentGroups(role: Role): ContractDocumentGroup[] {
  const groups = (Object.keys(documentPermissions) as ContractDocumentGroup[])
    .filter(group => can(role, documentPermissions[group]));
  if (can(role, "contract.ops") || can(role, "contract.accounting")) groups.push("sale");
  return [...new Set(groups)];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function one(value: string | string[] | undefined): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id || !UUID.test(id)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy");
  return id;
}

const importPermissions = {
  messages: "message.write",
  potentials: "potential.write",
  quotes: "quote.request",
  contracts: "contract.create",
} as const satisfies Record<string, Permission>;

function importKindOf(value: string | string[] | undefined) {
  const kind = Array.isArray(value) ? value[0] : value;
  if (!kind || !isImportKind(kind)) throw new AppError(404, "NOT_FOUND", "Không có mẫu import này");
  return kind;
}

function assertImport(req: Request, kind: keyof typeof importPermissions) {
  const role = req.user?.role;
  if (!role || !can(role, importPermissions[kind])) throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện");
}

/** Tuyến Sale bị giới hạn theo vai trò chính + vai trò kiêm nhiệm; kiêm cả hai tuyến thì không bị giới hạn. */
function lockedLane(req: Request): CrmLane | null {
  if (!req.user) return null;
  const roles = [req.user.role, ...(req.user.extraRoles ?? []).map(expandExtraRole)];
  const vn = roles.includes("sale-vn") || roles.includes("sale-vn-lead");
  const global = roles.includes("sale-global") || roles.includes("sale-global-lead");
  return vn && !global ? "vn" : global && !vn ? "global" : null;
}

function importLanes(req: Request): CrmLane[] {
  const locked = lockedLane(req);
  if (locked) return [locked];
  const raw = req.query.lane;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "vn" || value === "global") return [value];
  return ["vn", "global"];
}

/** `anyLane`: bỏ giới hạn tuyến của Sale (dùng khi tạo mess: tạo cho tuyến nào cũng được). */
function laneOf(req: Request, anyLane = false): CrmLane {
  const raw = req.query.lane;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value !== "vn" && value !== "global") {
    throw new AppError(400, "VALIDATION_ERROR", "Chọn tuyến Việt Nam hoặc Global");
  }
  const grantedLane = crmActor.getStore()?.salesAccess?.lane;
  const locked = anyLane || grantedLane === value ? null : lockedLane(req);
  if (locked === "vn" && value !== "vn") throw new AppError(403, "FORBIDDEN", "Sale Việt Nam chỉ thao tác tuyến Việt Nam");
  if (locked === "global" && value !== "global") throw new AppError(403, "FORBIDDEN", "Sale Global chỉ thao tác tuyến Global");
  return value;
}

function actorOf(req: Request): PublicUser {
  if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Chưa đăng nhập");
  return req.user;
}

function roleOf(req: Request): Role {
  return actorOf(req).role;
}

function deskOf(req: Request): QuoteDesk {
  const raw = req.query.desk;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value !== "sourcing" && value !== "logistics") {
    throw new AppError(400, "VALIDATION_ERROR", "Chọn bàn Sourcing hoặc Logistics");
  }
  return value;
}

export class CrmController {
  constructor(private readonly crm: CrmService) {}

  customerOrdersByPhone = async (req: Request, res: Response) => {
    const rawPhone = req.body?.phone;
    const phone = typeof rawPhone === "string" ? rawPhone.replace(/\D/g, "") : "";
    if (phone.length < 8 || phone.length > 15) throw new AppError(400, "VALIDATION_ERROR", "Số điện thoại không hợp lệ");
    res.setHeader("Cache-Control", "no-store, private");
    res.status(200).json({ orders: await this.crm.listCustomerOrdersByPhone(phone) });
  };

  listSales = async (req: Request, res: Response) => {
    res.json({ sales: await this.crm.listSales(laneOf(req)) });
  };

  potentialHistory = async (req: Request, res: Response) => {
    res.json({ history: await this.crm.potentialHistory(laneOf(req), one(req.params.id), roleOf(req)) });
  };

  listMessages = async (req: Request, res: Response) => {
    const result = await this.crm.pageMessages(laneOf(req), readMessageSearch(req), readPagination(req), actorOf(req));
    res.status(200).json({ messages: result.rows, pagination: result.pagination });
  };

  createMessage = async (req: Request, res: Response) => {
    res.status(201).json({ message: await this.crm.createMessage(laneOf(req, true), req.body, roleOf(req), actorOf(req).id) });
  };

  updateMessageProcessing = async (req: Request, res: Response) => {
    res.json({ message: await this.crm.updateMessageProcessing(laneOf(req), one(req.params.id), req.body.processingStatus, actorOf(req)) });
  };

  updateMessage = async (req: Request, res: Response) => {
    res.status(200).json({ message: await this.crm.updateMessage(laneOf(req), one(req.params.id), req.body, roleOf(req), actorOf(req)) });
  };

  deleteMessage = async (req: Request, res: Response) => {
    await this.crm.deleteMessage(laneOf(req), one(req.params.id), actorOf(req));
    res.status(204).end();
  };

  convertMessage = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.convertMessage(laneOf(req), one(req.params.id), req.body, actorOf(req)));
  };

  createDirectPotential = async (req: Request, res: Response) => {
    const potential = await this.crm.createDirectPotential(laneOf(req), req.body.message, req.body.conversion, actorOf(req));
    res.status(201).json({ potential });
  };

  listPotentials = async (req: Request, res: Response) => {
    const result = await this.crm.pagePotentials(laneOf(req), readPotentialSearch(req), readPagination(req), roleOf(req));
    res.status(200).json({ potentials: result.rows, pagination: result.pagination });
  };

  quotePotentialOptions = async (req: Request, res: Response) => {
    const result = await this.crm.pagePotentials(laneOf(req), readPotentialSearch(req), readPagination(req), roleOf(req));
    const potentials = result.rows.map(({ id, leadCode, fullName, companyName, phone, email, address, productInterest, customerKind, quoteWorkflow, contracted }) =>
      ({ id, leadCode, fullName, companyName, phone, email, address, productInterest, customerKind, quoteWorkflow, contracted }),
    );
    res.json({ potentials, pagination: result.pagination });
  };

  updatePotential = async (req: Request, res: Response) => {
    res.status(200).json({ potential: await this.crm.updatePotential(laneOf(req), one(req.params.id), req.body, actorOf(req)) });
  };

  savePotentialOrder = async (req: Request, res: Response) => {
    await this.crm.savePotentialOrder(laneOf(req), one(req.params.id), req.body.order);
    res.status(204).end();
  };

  getQuoteTracking = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.getQuoteTracking(laneOf(req), one(req.params.id), roleOf(req)));
  };

  deletePotential = async (req: Request, res: Response) => {
    await this.crm.deletePotential(laneOf(req), one(req.params.id));
    res.status(204).end();
  };

  listQuotes = async (req: Request, res: Response) => {
    const result = await this.crm.pageQuotes(laneOf(req), deskOf(req), readQuoteSearch(req), readPagination(req), roleOf(req), req.query.allLanes === "1", typeof req.query.assignee === "string" ? req.query.assignee : "");
    res.status(200).json({ quotes: result.rows, pagination: result.pagination });
  };

  contractSource = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.contractSource(laneOf(req), one(req.params.id), roleOf(req)) });
  };

  listRfqQuotes = async (req: Request, res: Response) => {
    const result = await this.crm.pageRfqQuotes(laneOf(req), readQuoteSearch(req), readQuoteDeskFilter(req), readPagination(req));
    res.status(200).json({ quotes: result.rows, pagination: result.pagination });
  };

  reassignRfqQuote = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.reassignRfqQuote(laneOf(req), one(req.params.id), req.body.potentialId) });
  };

  deleteRfqQuote = async (req: Request, res: Response) => {
    await this.crm.deleteRfqQuote(laneOf(req), one(req.params.id));
    res.status(204).end();
  };

  requestQuote = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.requestQuote(laneOf(req), one(req.params.id), req.user));
  };

  requestRepeatQuote = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.requestRepeatQuote(laneOf(req), one(req.params.id), req.body, req.user));
  };

  potentialLogisticsQuote = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.potentialLogisticsQuote(laneOf(req), one(req.params.id), roleOf(req)) });
  };

  handoffLogisticsOrder = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.handoffLogisticsOrder(laneOf(req), one(req.params.id), actorOf(req)) });
  };

  handoffSourcingOrder = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.handoffSourcingOrder(laneOf(req), one(req.params.id), actorOf(req)) });
  };

  requestLogisticsQuote = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.requestLogisticsQuote(laneOf(req), one(req.params.id), actorOf(req)));
  };

  updateQuote = async (req: Request, res: Response) => {
    const role = roleOf(req);
    const manualContent = crmActor.getStore()?.salesAccess?.action === "quote.edit";
    const orderContent = req.query.orderContent === "1" && can(role, "quote.request");
    const contentOnly = manualContent || orderContent || (can(role, "quote.content") && !can(role, "quote.ops"));
    res.status(200).json({
      quote: await this.crm.updateQuote(laneOf(req), deskOf(req), one(req.params.id), req.body, { contentOnly, role, manualContent }),
    });
  };

  updateSourcingNote = async (req: Request, res: Response) => {
    await this.crm.updateSourcingNote(laneOf(req), one(req.params.id), req.body.note, roleOf(req));
    res.status(204).end();
  };

  updateQuoteOutcome = async (req: Request, res: Response) => {
    res.status(200).json({
      quote: await this.crm.updateQuoteOutcome(laneOf(req), deskOf(req), one(req.params.id), req.body),
    });
  };

  sendQuote = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.sendQuote(laneOf(req), deskOf(req), one(req.params.id), req.body, actorOf(req)) });
  };

  returnQuote = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.returnQuote(laneOf(req), deskOf(req), one(req.params.id), req.user) });
  };

  listQuoteTemplates = async (req: Request, res: Response) => {
    res.status(200).json({ templates: await this.crm.listQuoteTemplates(deskOf(req), roleOf(req)) });
  };

  createQuoteTemplate = async (req: Request, res: Response) => {
    res.status(201).json({ template: await this.crm.createQuoteTemplate(deskOf(req), req.body, roleOf(req)) });
  };

  updateQuoteTemplate = async (req: Request, res: Response) => {
    res.status(200).json({ template: await this.crm.updateQuoteTemplate(deskOf(req), one(req.params.id), req.body, roleOf(req)) });
  };

  deleteQuoteTemplate = async (req: Request, res: Response) => {
    await this.crm.deleteQuoteTemplate(deskOf(req), one(req.params.id), roleOf(req));
    res.status(204).end();
  };

  listContracts = async (req: Request, res: Response) => {
    const view = contractView(req);
    // Accounting needs every contract for reconciliation, including older clients sending sent=1.
    const sentOnly = view !== "accounting" && req.query.sent === "1";
    const result = await this.crm.pageContracts(laneOf(req), sentOnly, view, readContractSearch(req), readPagination(req));
    const lane = laneOf(req);
    // Kế toán và Vận hành xem giá gốc: Vận hành nhập tay thì ưu tiên, khoản nào chưa nhập thì lấy theo báo giá.
    const rows = view === "accounting" || view === "ops" ? await Promise.all(result.rows.map(async row => {
      const fromQuote = row.quoteId ? contractAgentCost(await this.crm.findQuoteAnyDesk(lane, row.quoteId)) : [];
      const agentCost = mergedContractCost(row.directCosts, fromQuote);
      return agentCost.length > 0 ? { ...row, agentCost } : row;
    })) : result.rows;
    res.status(200).json({ contracts: rows, pagination: result.pagination });
  };

  createDirectContract = async (req: Request, res: Response) => {
    const { directCosts, ...commercial } = req.body;
    const input = crmActor.getStore()?.salesAccess ? commercial : { ...commercial, directCosts };
    res.status(201).json({ contract: await this.crm.createDirectContract(laneOf(req), input, actorOf(req)) });
  };

  createContract = async (req: Request, res: Response) => {
    res.status(201).json({ contract: await this.crm.createContract(laneOf(req), one(req.params.id), req.body, req.user) });
  };

  updateOpsContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.updateOpsContract(laneOf(req), one(req.params.id), req.body, actorOf(req)) });
  };

  updateAccountingContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.updateAccountingContract(laneOf(req), one(req.params.id), req.body) });
  };

  updateDirectContract = async (req: Request, res: Response) => {
    const { directCosts, ...commercial } = req.body;
    const input = crmActor.getStore()?.salesAccess ? commercial : { ...commercial, directCosts };
    res.status(200).json({ contract: await this.crm.updateDirectContract(laneOf(req), one(req.params.id), input, actorOf(req)) });
  };

  updateCommercialContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.updateCommercialContract(laneOf(req), one(req.params.id), req.body) });
  };

  listContractDocuments = async (req: Request, res: Response) => {
    res.status(200).json({ documents: await this.crm.listContractDocuments(laneOf(req), one(req.params.id)) });
  };

  createContractDocument = async (req: Request, res: Response) => {
    const role = req.user?.role;
    if (!role || !req.user) throw new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập lại");
    const creatorGroup: ContractDocumentGroup = req.body.creatorGroup;
    if (!can(role, documentPermissions[creatorGroup])) {
      throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thêm tài liệu cho bên này");
    }
    const input = { ...req.body, creatorGroup };
    res.status(201).json({ document: await this.crm.createContractDocument(laneOf(req), one(req.params.id), input, req.user.id) });
  };

  deleteContractDocument = async (req: Request, res: Response) => {
    const role = req.user?.role;
    if (!role) throw new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập lại");
    const groups = manageableDocumentGroups(role);
    await this.crm.deleteContractDocument(laneOf(req), one(req.params.id), one(req.params.documentId), groups);
    res.status(204).end();
  };

  sendAccountingFeedback = async (req: Request, res: Response) => {
    await this.crm.sendAccountingFeedback(laneOf(req), one(req.params.id), actorOf(req), req.body.message);
    res.status(204).end();
  };

  resendContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.resendContract(laneOf(req), one(req.params.id), resendTarget(req), req.user) });
  };

  importTemplate = async (req: Request, res: Response) => {
    const kind = importKindOf(req.params.kind);
    assertImport(req, kind);
    const file = await this.crm.importTemplate(kind);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${file.name}"`);
    res.send(file.body);
  };

  importWorkbook = async (req: Request, res: Response) => {
    const kind = importKindOf(req.params.kind);
    assertImport(req, kind);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, "VALIDATION_ERROR", "Chọn file Excel");
    const creatorId = actorOf(req).id;
    const result = req.query?.source === "data-lake"
      ? await this.crm.importWorkbook(kind, req.body, importLanes(req), creatorId, "DATA_LAKE")
      : await this.crm.importWorkbook(kind, req.body, importLanes(req), creatorId);
    res.status(200).json(result);
  };
}

function contractRoleView(role: ExtraRole | undefined): ContractView | undefined {
  if (role === "sale-vn" || role === "sale-vn-lead" || role === "sale-global" || role === "sale-global-lead") return "sale";
  if (role === "van-hanh" || role === "sourcing") return "ops";
  if (role === "ke-toan") return "accounting";
}

function hasContractView(req: Request, view: ContractView): boolean {
  const user = req.user;
  if (!user) return false;
  if (view === "sale" && crmActor.getStore()?.salesAccess?.action === "contract.view") return true;
  return [user.role, ...(user.extraRoles ?? [])].some((role) => role === "admin" || contractRoleView(role) === view);
}

function contractView(req: Request): ContractView {
  const raw = req.query.view;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "sale" || value === "ops" || value === "accounting") {
    if (!hasContractView(req, value)) throw new AppError(403, "FORBIDDEN", "Không xem hợp đồng ở bên này");
    return value;
  }
  const primary = req.user?.role;
  const defaultView = primary === "admin" ? "sale" : contractRoleView(primary);
  if (defaultView) return defaultView;
  for (const view of ["sale", "ops", "accounting"] as const) {
    if (hasContractView(req, view)) return view;
  }
  throw new AppError(403, "FORBIDDEN", "Không xem hợp đồng ở bên này");
}

function resendTarget(req: Request) {
  const raw = req.query.to;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const role = req.user?.role;
  if (value === "ops-review" && role && can(role, "contract.accounting")) return "ops-review";
  if (value === "ops" && hasContractView(req, "sale")) return "ops";
  if (value === "accounting" && (hasContractView(req, "sale") || hasContractView(req, "ops"))) return "accounting";
  if (value === "parties" && (role === "ke-toan" || req.user?.extraRoles?.includes("ke-toan"))) return "parties";
  throw new AppError(403, "FORBIDDEN", "Không gửi lại hợp đồng cho bên này");
}
