import type { CrmLane, PublicUser, QuoteDesk, Role } from "@speego/shared";
import type { Request, Response } from "express";
import { can, type Permission } from "../config/permissions";
import { isImportKind } from "../services/crm-import-sheets";
import { AppError } from "../lib/errors";
import type { ContractView } from "../repositories/crm.repository";
import { readContractSearch, readMessageSearch, readPotentialSearch, readQuoteDeskFilter, readQuoteSearch } from "../search/parse-list-search";
import type { CrmService } from "../services/crm.service";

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

function importLanes(req: Request): CrmLane[] {
  const role = req.user?.role;
  if (role === "sale-vn") return ["vn"];
  if (role === "sale-global") return ["global"];
  const raw = req.query.lane;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "vn" || value === "global") return [value];
  return ["vn", "global"];
}

function laneOf(req: Request): CrmLane {
  const raw = req.query.lane;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value !== "vn" && value !== "global") {
    throw new AppError(400, "VALIDATION_ERROR", "Chọn tuyến Việt Nam hoặc Global");
  }
  const role = req.user?.role;
  if (role === "sale-vn" && value !== "vn") throw new AppError(403, "FORBIDDEN", "Sale Việt Nam chỉ thao tác tuyến Việt Nam");
  if (role === "sale-global" && value !== "global") throw new AppError(403, "FORBIDDEN", "Sale Global chỉ thao tác tuyến Global");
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
    res.status(200).json({ messages: await this.crm.listMessages(laneOf(req), readMessageSearch(req), actorOf(req)) });
  };

  createMessage = async (req: Request, res: Response) => {
    res.status(201).json({ message: await this.crm.createMessage(laneOf(req), req.body, roleOf(req), actorOf(req).id) });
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

  listPotentials = async (req: Request, res: Response) => {
    res.status(200).json({ potentials: await this.crm.listPotentials(laneOf(req), readPotentialSearch(req), roleOf(req)) });
  };

  updatePotential = async (req: Request, res: Response) => {
    res.status(200).json({ potential: await this.crm.updatePotential(laneOf(req), one(req.params.id), req.body, actorOf(req)) });
  };

  getQuoteTracking = async (req: Request, res: Response) => {
    res.status(200).json(await this.crm.getQuoteTracking(laneOf(req), one(req.params.id), roleOf(req)));
  };

  deletePotential = async (req: Request, res: Response) => {
    await this.crm.deletePotential(laneOf(req), one(req.params.id));
    res.status(204).end();
  };

  listQuotes = async (req: Request, res: Response) => {
    res.status(200).json({ quotes: await this.crm.listQuotes(laneOf(req), deskOf(req), readQuoteSearch(req), roleOf(req)) });
  };

  contractSource = async (req: Request, res: Response) => {
    res.status(200).json({ quote: await this.crm.contractSource(laneOf(req), one(req.params.id), roleOf(req)) });
  };

  listRfqQuotes = async (req: Request, res: Response) => {
    res.status(200).json({ quotes: await this.crm.listRfqQuotes(laneOf(req), readQuoteSearch(req), readQuoteDeskFilter(req)) });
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
    const orderContent = req.query.orderContent === "1" && can(role, "quote.request");
    const contentOnly = orderContent || (can(role, "quote.content") && !can(role, "quote.ops"));
    res.status(200).json({
      quote: await this.crm.updateQuote(laneOf(req), deskOf(req), one(req.params.id), req.body, { contentOnly, role }),
    });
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
    const sentOnly = req.query.sent === "1" || view === "accounting";
    res.status(200).json({ contracts: await this.crm.listContracts(laneOf(req), sentOnly, view, readContractSearch(req)) });
  };

  createContract = async (req: Request, res: Response) => {
    res.status(201).json({ contract: await this.crm.createContract(laneOf(req), one(req.params.id), req.body, req.user) });
  };

  updateOpsContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.updateOpsContract(laneOf(req), one(req.params.id), req.body) });
  };

  updateAccountingContract = async (req: Request, res: Response) => {
    res.status(200).json({ contract: await this.crm.updateAccountingContract(laneOf(req), one(req.params.id), req.body) });
  };

  deleteContract = async (req: Request, res: Response) => {
    await this.crm.deleteContract(laneOf(req), one(req.params.id));
    res.status(204).end();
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
    const canSale = can(role, "contract.create");
    const canOps = can(role, "contract.ops");
    const requested = req.body.creatorGroup;
    const creatorGroup = role === "admin" ? (requested === "sale" ? "sale" : "ops") : canSale ? "sale" : "ops";
    if (!((creatorGroup === "sale" && canSale) || (creatorGroup === "ops" && canOps))) {
      throw new AppError(403, "FORBIDDEN", "Bạn không có quyền thêm tài liệu cho bên này");
    }
    const input = { ...req.body, creatorGroup };
    res.status(201).json({ document: await this.crm.createContractDocument(laneOf(req), one(req.params.id), input, req.user.id) });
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
    res.status(200).json(await this.crm.importWorkbook(kind, req.body, importLanes(req), actorOf(req).id));
  };
}

function contractView(req: Request): ContractView {
  const raw = req.query.view;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const role = req.user?.role;
  const allowed = (candidate: ContractView) => {
    if (candidate === "sale") return role === "admin" || role === "sale-vn" || role === "sale-global";
    if (candidate === "ops") return role === "admin" || role === "van-hanh" || role === "sourcing";
    return role === "admin" || role === "ke-toan";
  };
  if (value === "sale" || value === "ops" || value === "accounting") {
    if (!allowed(value)) throw new AppError(403, "FORBIDDEN", "Không xem hợp đồng ở bên này");
    return value;
  }
  if (role === "ke-toan") return "accounting";
  if (role === "van-hanh" || role === "sourcing") return "ops";
  if (role === "sale-vn" || role === "sale-global" || role === "admin") return "sale";
  throw new AppError(403, "FORBIDDEN", "Không xem hợp đồng ở bên này");
}

function resendTarget(req: Request): "ops" | "accounting" | "parties" {
  const raw = req.query.to;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const role = req.user?.role;
  if (value === "ops" && (role === "admin" || role === "sale-vn" || role === "sale-global")) return "ops";
  if (value === "accounting" && (role === "admin" || role === "sale-vn" || role === "sale-global" || role === "van-hanh" || role === "sourcing")) return "accounting";
  if (value === "parties" && role === "ke-toan") return "parties";
  throw new AppError(403, "FORBIDDEN", "Không gửi lại hợp đồng cho bên này");
}
