import type { CreateInternalExpenseInput, CreateLedgerEntryInput, CreatePaymentRequestInput, CreatePayrollInput, CreateReceiptRequestInput, ConfirmReceiptInput, ReceiptRequestRecord, CreatePaymentRecipientInput, PaymentRecipient, CreateStatementInput, UpdatePayrollInput } from "@speego/shared";
import { AppError } from "../lib/errors";
import type { CashflowPeriod, ConfirmUsTransferInput, CreateUsTransferInput, ExpectedDatesInput, LedgerReportGroup, PageRequest } from "@speego/shared";
import type {
  InternalExpenseRecord,
  LedgerRecord,
  StatementRecord,
  KeToanRepository,
  PaymentOrderOption,
  PaymentEmployeeOption,
  PaymentRequestRecord,
  PayrollRecord,
} from "../repositories/ke-toan.repository";
import type { ExpenseListSearch, PaymentListSearch, PayrollListSearch, LedgerListSearch, LedgerScope } from "../search/ke-toan-list-search";

/** Kế toán: đề nghị thanh toán, bảng lương, chi phí nội bộ. Quyền kiểm ở route. */
export class KeToanService {
  constructor(private readonly repo: KeToanRepository | null) {}

  pagePayments(search: PaymentListSearch, page: PageRequest) { return this.repository().pagePayments(search, page); }
  pageLedger(search: LedgerListSearch, page: PageRequest) { return this.repository().pageLedger(search, page); }
  pageLedgerReport(search: LedgerListSearch, group: LedgerReportGroup, page: PageRequest) { return this.repository().pageLedgerReport(search, group, page); }
  listContractFinance(q: string, from: string, to: string) { return this.repository().listContractFinance(q, from, to); }
  setExpectedDates(contractId: string, input: ExpectedDatesInput) { return this.repository().setExpectedDates(contractId, input); }
  cashflow(period: CashflowPeriod, from: string, to: string) { return this.repository().cashflow(period, from, to); }
  pageStatements(page: PageRequest, candidateFor?: string) { return this.repository().pageStatements(page, candidateFor); }
  pagePayroll(search: PayrollListSearch, page: PageRequest) { return this.repository().pagePayroll(search, page); }
  pageExpenses(search: ExpenseListSearch, page: PageRequest) { return this.repository().pageExpenses(search, page); }

  listLedgerCounterparties(scope: LedgerScope = {}): Promise<string[]> { return this.repository().listLedgerCounterparties(scope); }
  listReceivingAccounts(): Promise<string[]> { return this.repository().listReceivingAccounts(); }
  createReceivingAccount(name: string): Promise<string> { return this.repository().createReceivingAccount(name); }
  listLedger(): Promise<LedgerRecord[]> { return this.repository().listLedger(); }
  listStatements(): Promise<StatementRecord[]> { return this.repository().listStatements(); }
  pageLedgerOrders(query: string, page: PageRequest) { return this.repository().pageLedgerOrders(query, page); }
  createStatement(input: CreateStatementInput): Promise<StatementRecord> { return this.repository().createStatement(input); }
  createLedger(input: CreateLedgerEntryInput): Promise<LedgerRecord> { return this.repository().createLedger(input); }
  reconcileLedger(id: string, statementId: string): Promise<LedgerRecord> { return this.repository().reconcileLedger(id, statementId); }
  updateLedger(id: string, input: CreateLedgerEntryInput): Promise<LedgerRecord> { return this.repository().updateLedger(id, input); }
  deleteLedger(id: string): Promise<void> { return this.repository().deleteLedger(id); }

  listPaymentOrders(): Promise<PaymentOrderOption[]> {
    return this.repository().listPaymentOrders();
  }

  listPaymentEmployees(): Promise<PaymentEmployeeOption[]> {
    return this.repository().listPaymentEmployees();
  }

  listPayments(search: PaymentListSearch): Promise<PaymentRequestRecord[]> {
    return this.repository().listPayments(search);
  }

  async createPayment(input: CreatePaymentRequestInput, actorName: string): Promise<PaymentRequestRecord> {
    const created = await this.repository().createPayment(input, actorName);
    if (created.result === "order_missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng");
    if (created.result === "deposit_missing") {
      throw new AppError(409, "RULE", "Đơn chưa có xác nhận Đã cọc của Kế toán, chưa thể lập đề nghị chi");
    }
    if (created.result === "employee_missing") throw new AppError(404, "NOT_FOUND", "Không tìm thấy nhân viên");
    return created.payment;
  }

  listPayroll(search: PayrollListSearch): Promise<PayrollRecord[]> {
    return this.repository().listPayroll(search);
  }

  createPayroll(input: CreatePayrollInput): Promise<PayrollRecord> {
    return this.repository().createPayroll(input);
  }

  listPaymentRecipients(kind?: string): Promise<PaymentRecipient[]> {
    return this.repository().listPaymentRecipients(kind);
  }

  listUsRecipients() { return this.repository().listUsRecipients(); }
  createUsRecipient(input: CreatePaymentRecipientInput) { return this.repository().createUsRecipient(input); }
  pageUsTransfers(page: PageRequest) { return this.repository().pageUsTransfers(page); }
  createUsTransfer(input: CreateUsTransferInput, actor: string) { return this.repository().createUsTransfer(input, actor); }
  confirmUsTransfer(id: string, input: ConfirmUsTransferInput, actor: string) { return this.repository().confirmUsTransfer(id, input, actor); }
  updateUsTransfer(id: string, input: CreateUsTransferInput) { return this.repository().updateUsTransfer(id, input); }
  deleteUsTransfer(id: string) { return this.repository().deleteUsTransfer(id); }
  updateReceipt(id: string, input: CreateReceiptRequestInput) { return this.repository().updateReceipt(id, input); }
  deleteReceipt(id: string) { return this.repository().deleteReceipt(id); }

  createPaymentRecipient(input: CreatePaymentRecipientInput): Promise<PaymentRecipient> {
    return this.repository().createPaymentRecipient(input);
  }

  listReceipts(): Promise<ReceiptRequestRecord[]> {
    return this.repository().listReceipts();
  }

  createReceipt(input: CreateReceiptRequestInput, actor: string): Promise<ReceiptRequestRecord> {
    return this.repository().createReceipt(input, actor);
  }

  confirmReceipt(id: string, input: ConfirmReceiptInput, actor: string): Promise<ReceiptRequestRecord | null> {
    return this.repository().confirmReceipt(id, input, actor);
  }

  updatePayroll(id: string, input: UpdatePayrollInput): Promise<PayrollRecord | null> {
    return this.repository().updatePayroll(id, input);
  }

  listExpenses(search: ExpenseListSearch): Promise<InternalExpenseRecord[]> {
    return this.repository().listExpenses(search);
  }

  createExpense(input: CreateInternalExpenseInput): Promise<InternalExpenseRecord> {
    return this.repository().createExpense(input);
  }

  private repository(): KeToanRepository {
    if (!this.repo) throw new AppError(503, "UNAVAILABLE", "Kế toán cần kết nối Postgres");
    return this.repo;
  }
}
