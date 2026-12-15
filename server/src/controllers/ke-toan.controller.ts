import type { Request, Response } from "express";
import { cashflowPeriods, type CashflowPeriod, type CrmLane } from "@speego/shared";
import { AppError } from "../lib/errors";
import { readPagination } from "../lib/pagination";
import { readExpenseSearch, readPaymentSearch, readPayrollSearch, readLedgerSearch, readLedgerOrderQuery, readLedgerReportGroup, readLedgerScope } from "../search/parse-list-search";
import { contractAgentCost, contractCostVnd, mergedContractCost } from "../services/contract-cost";
import type { QuoteRecord } from "../repositories/crm.repository";
import type { KeToanService } from "../services/ke-toan.service";

function uuidParam(req: Request): string {
  const id = String(req.params.id);
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new AppError(400, "VALIDATION_ERROR", "Mã không hợp lệ");
  return id;
}

function actorName(req: Request): string {
  const user = req.user;
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Chưa đăng nhập");
  return user.name;
}

export class KeToanController {
  constructor(private readonly keToan: KeToanService, private readonly quoteOf?: (lane: CrmLane, id: string) => Promise<QuoteRecord | null>) {}

  listLedgerCounterparties = async (req: Request, res: Response) => {
    res.status(200).json({ counterparties: await this.keToan.listLedgerCounterparties(readLedgerScope(req)) });
  };

  listReceivingAccounts = async (_req: Request, res: Response) => {
    res.status(200).json({ accounts: await this.keToan.listReceivingAccounts() });
  };
  createReceivingAccount = async (req: Request, res: Response) => {
    res.status(201).json({ account: await this.keToan.createReceivingAccount(req.body.name) });
  };
  listLedger = async (req: Request, res: Response) => {
    const result = await this.keToan.pageLedger(readLedgerSearch(req), readPagination(req));
    res.status(200).json({ entries: result.rows, pagination: result.pagination });
  };
  listLedgerReport = async (req: Request, res: Response) => {
    const result = await this.keToan.pageLedgerReport(readLedgerSearch(req), readLedgerReportGroup(req), readPagination(req));
    res.status(200).json({ report: result.rows, pagination: result.pagination });
  };
  listContractFinance = async (req: Request, res: Response) => {
    const text = (key: string) => (typeof req.query[key] === "string" ? String(req.query[key]).trim().slice(0, 200) : "");
    const rows = await this.keToan.listContractFinance(text("q"), text("from"), text("to"));
    // Tổng chi = chi phí giá vốn (giá gốc hàng + vận chuyển) của hợp đồng; chưa có giá gốc thì giữ số theo đề nghị thanh toán.
    const contracts = await Promise.all(rows.map(async ({ costSource, ...row }) => {
      if (!costSource) return row;
      const fromQuote = costSource.quoteId && this.quoteOf ? contractAgentCost(await this.quoteOf(costSource.lane, costSource.quoteId)) : [];
      const costs = mergedContractCost(costSource.directCosts, fromQuote);
      const cost = contractCostVnd(costs, costSource.vndRates);
      if (cost == null) return row;
      const totalExpense = Math.max(cost, row.paidExpense);
      return { ...row, totalExpense, dueExpense: totalExpense - row.paidExpense };
    }));
    res.status(200).json({ contracts });
  };
  setExpectedDates = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError(400, "VALIDATION_ERROR", "Hợp đồng không hợp lệ");
    await this.keToan.setExpectedDates(id, req.body);
    res.status(204).end();
  };
  cashflow = async (req: Request, res: Response) => {
    const period = String(req.query.period ?? "month") as CashflowPeriod;
    if (!cashflowPeriods.includes(period)) throw new AppError(400, "VALIDATION_ERROR", "Kỳ báo cáo không hợp lệ");
    const day = (key: string) => { const value = String(req.query[key] ?? ""); return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""; };
    res.status(200).json({ cashflow: await this.keToan.cashflow(period, day("from"), day("to")) });
  };
  listStatements = async (req: Request, res: Response) => {
    const candidateFor = req.query.candidateFor;
    if (candidateFor !== undefined && (typeof candidateFor !== "string" || !/^[0-9a-f-]{36}$/i.test(candidateFor))) throw new AppError(400, "VALIDATION_ERROR", "Khoản thu chi không hợp lệ");
    const result = await this.keToan.pageStatements(readPagination(req), candidateFor);
    res.status(200).json({ statements: result.rows, pagination: result.pagination });
  };
  listLedgerOrders = async (req: Request, res: Response) => {
    const result = await this.keToan.pageLedgerOrders(readLedgerOrderQuery(req), readPagination(req));
    res.status(200).json({ orders: result.rows, pagination: result.pagination });
  };
  createStatement = async (req: Request, res: Response) => {
    res.status(201).json({ statement: await this.keToan.createStatement(req.body) });
  };
  createLedger = async (req: Request, res: Response) => {
    res.status(201).json({ entry: await this.keToan.createLedger(req.body) });
  };
  updateLedger = async (req: Request, res: Response) => {
    res.status(200).json({ entry: await this.keToan.updateLedger(String(req.params.id), req.body) });
  };
  deleteLedger = async (req: Request, res: Response) => {
    await this.keToan.deleteLedger(String(req.params.id));
    res.status(204).end();
  };
  reconcileLedger = async (req: Request, res: Response) => {
    res.status(200).json({ entry: await this.keToan.reconcileLedger(String(req.params.id), req.body.statementId) });
  };

  listPaymentOrders = async (_req: Request, res: Response) => {
    res.status(200).json({ orders: await this.keToan.listPaymentOrders() });
  };

  listPaymentEmployees = async (_req: Request, res: Response) => {
    res.status(200).json({ employees: await this.keToan.listPaymentEmployees() });
  };

  listPayments = async (req: Request, res: Response) => {
    const result = await this.keToan.pagePayments(readPaymentSearch(req), readPagination(req));
    res.status(200).json({ payments: result.rows, pagination: result.pagination });
  };

  createPayment = async (req: Request, res: Response) => {
    res.status(201).json({ payment: await this.keToan.createPayment(req.body, actorName(req)) });
  };

  listPayroll = async (req: Request, res: Response) => {
    const result = await this.keToan.pagePayroll(readPayrollSearch(req), readPagination(req));
    res.status(200).json({ payroll: result.rows, pagination: result.pagination });
  };

  listPaymentRecipients = async (req: Request, res: Response) => {
    res.status(200).json({ recipients: await this.keToan.listPaymentRecipients(typeof req.query.kind === "string" ? req.query.kind : undefined) });
  };

  createPaymentRecipient = async (req: Request, res: Response) => {
    res.status(201).json({ recipient: await this.keToan.createPaymentRecipient(req.body) });
  };

  listUsRecipients = async (_req: Request, res: Response) => {
    res.json({ recipients: await this.keToan.listUsRecipients() });
  };

  createUsRecipient = async (req: Request, res: Response) => {
    await this.keToan.createUsRecipient(req.body);
    res.status(204).end();
  };

  listUsTransfers = async (req: Request, res: Response) => {
    const result = await this.keToan.pageUsTransfers(readPagination(req));
    res.json({ transfers: result.rows, pagination: result.pagination });
  };

  createUsTransfer = async (req: Request, res: Response) => {
    await this.keToan.createUsTransfer(req.body, actorName(req));
    res.status(204).end();
  };

  confirmUsTransfer = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      throw new AppError(400, "VALIDATION_ERROR", "Mã đề nghị không hợp lệ");
    }
    if (!await this.keToan.confirmUsTransfer(id, req.body, actorName(req))) {
      throw new AppError(409, "CONFLICT", "Đề nghị không tồn tại hoặc đã được xác nhận");
    }
    res.status(204).end();
  };

  updateUsTransfer = async (req: Request, res: Response) => {
    if (!await this.keToan.updateUsTransfer(uuidParam(req), req.body)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đề nghị chuyển tiền");
    res.status(204).end();
  };

  deleteUsTransfer = async (req: Request, res: Response) => {
    if (!await this.keToan.deleteUsTransfer(uuidParam(req))) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đề nghị chuyển tiền");
    res.status(204).end();
  };

  updateReceipt = async (req: Request, res: Response) => {
    if (!await this.keToan.updateReceipt(uuidParam(req), req.body)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đề nghị xác nhận tiền về");
    res.status(204).end();
  };

  deleteReceipt = async (req: Request, res: Response) => {
    if (!await this.keToan.deleteReceipt(uuidParam(req))) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đề nghị xác nhận tiền về");
    res.status(204).end();
  };

  listReceipts = async (_req: Request, res: Response) => {
    res.status(200).json({ receipts: await this.keToan.listReceipts() });
  };

  createReceipt = async (req: Request, res: Response) => {
    res.status(201).json({ receipt: await this.keToan.createReceipt(req.body, req.user?.name ?? "") });
  };

  confirmReceipt = async (req: Request, res: Response) => {
    const receipt = await this.keToan.confirmReceipt(String(req.params.id), req.body, req.user?.name ?? "");
    if (!receipt) throw new AppError(409, "CONFLICT", "Đề nghị không tồn tại hoặc đã được xác nhận");
    res.status(200).json({ receipt });
  };

  updatePayroll = async (req: Request, res: Response) => {
    const payroll = await this.keToan.updatePayroll(String(req.params.id), req.body);
    if (!payroll) throw new AppError(404, "NOT_FOUND", "Không tìm thấy dòng lương");
    res.status(200).json({ payroll });
  };

  createPayroll = async (req: Request, res: Response) => {
    res.status(201).json({ payroll: await this.keToan.createPayroll(req.body) });
  };

  listExpenses = async (req: Request, res: Response) => {
    const result = await this.keToan.pageExpenses(readExpenseSearch(req), readPagination(req));
    res.status(200).json({ expenses: result.rows, pagination: result.pagination });
  };

  createExpense = async (req: Request, res: Response) => {
    res.status(201).json({ expense: await this.keToan.createExpense(req.body) });
  };
}
