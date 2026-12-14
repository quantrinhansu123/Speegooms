import type { CreateInternalExpenseInput, CreateLedgerEntryInput, CreatePaymentRequestInput, CreatePayrollInput, CreateReceiptRequestInput, ConfirmReceiptInput, ReceiptRequestRecord, CreatePaymentRecipientInput, PaymentRecipient, CreateStatementInput, UpdatePayrollInput } from "@speego/shared";
import type { ConfirmUsTransferInput, CreateUsTransferInput, UsTransferRecord } from "@speego/shared";
import type { ExpenseListSearch, PaymentListSearch, PayrollListSearch, LedgerListSearch, LedgerScope } from "../search/ke-toan-list-search";
import type { CashflowPeriod, CashflowRow, ContractFinanceRow, ExpectedDatesInput, LedgerReportGroup, LedgerReportRow, ListPage, PageRequest } from "@speego/shared";

export interface LedgerOrderOption { id: string; code: string; customerName: string; product: string | null; shipTo: string | null; totalValue: number | null; currency: string | null }

export interface PaymentRequestRecord {
  id: string;
  code: string;
  orderCode: string;
  customerName: string | null;
  payeeKind: string;
  purpose: string;
  payeeCode: string | null;
  payeeName: string | null;
  refCode: string | null;
  references: { source: string; code: string }[];
  accountNumber: string | null;
  bankName: string | null;
  transferFee: number;
  content: string;
  amount: number;
  currency: string;
  note: string | null;
  status: string;
  enteredBy: string | null;
  enteredAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  paidBy: string | null;
  paidAt: string | null;
}

/** Đơn hàng đã có xác nhận cọc của Kế toán, được phép lập đề nghị chi. */
export interface PaymentOrderOption {
  code: string;
  customerName: string;
  accountingStatus: string;
}

export interface PaymentEmployeeOption { code: string; name: string; department: string; position: string }

export interface PayrollRecord {
  id: string;
  code: string;
  period: string;
  employeeCode: string;
  fullName: string;
  department: string;
  position: string | null;
  baseSalary: number;
  allowance: number;
  insuranceDeduction: number;
  netPay: number;
}

export interface InternalExpenseRecord {
  id: string;
  code: string;
  spentOn: string;
  department: string;
  category: string;
  content: string;
  amount: number;
  status: string;
}

export interface LedgerRecord {
  id: string;
  date: string;
  kind: "THU" | "CHI";
  category: string;
  counterparty: string;
  orderCode: string | null;
  customerName: string | null;
  amount: number;
  currency: string;
  exchangeRate: number;
  amountVnd: number;
  reference: string | null;
  receivingAccount: string | null;
  bankAccount: string | null;
  billImages: string[];
  transactionDate: string | null;
  department: string | null;
  item: string | null;
  content: string | null;
  reconciled: boolean;
  statementId: string | null;
}

export interface StatementRecord {
  id: string;
  date: string;
  kind: "THU" | "CHI";
  amount: number;
  currency: string;
  exchangeRate: number;
  amountVnd: number;
  counterparty: string;
  description: string | null;
  orderCode: string | null;
  customerName: string | null;
  ledgerId: string | null;
}

export type CreatePaymentResult =
  | { result: "ok"; payment: PaymentRequestRecord }
  | { result: "order_missing" }
  | { result: "deposit_missing" }
  | { result: "employee_missing" };

export interface KeToanRepository {
  pageLedger(search: LedgerListSearch, page: PageRequest): Promise<ListPage<LedgerRecord>>;
  pageLedgerReport(search: LedgerListSearch, group: LedgerReportGroup, page: PageRequest): Promise<ListPage<LedgerReportRow>>;
  listContractFinance(q: string, from: string, to: string): Promise<ContractFinanceRow[]>;
  setExpectedDates(contractId: string, input: ExpectedDatesInput): Promise<void>;
  cashflow(period: CashflowPeriod, from: string, to: string): Promise<CashflowRow[]>;
  pageStatements(page: PageRequest, candidateFor?: string): Promise<ListPage<StatementRecord>>;
  pagePayments(search: PaymentListSearch, page: PageRequest): Promise<ListPage<PaymentRequestRecord>>;
  pagePayroll(search: PayrollListSearch, page: PageRequest): Promise<ListPage<PayrollRecord>>;
  pageExpenses(search: ExpenseListSearch, page: PageRequest): Promise<ListPage<InternalExpenseRecord>>;
  listReceivingAccounts(): Promise<string[]>;
  listLedgerCounterparties(scope?: LedgerScope): Promise<string[]>;
  createReceivingAccount(name: string): Promise<string>;
  listLedger(): Promise<LedgerRecord[]>;
  listStatements(): Promise<StatementRecord[]>;
  pageLedgerOrders(query: string, page: PageRequest): Promise<ListPage<LedgerOrderOption>>;
  createStatement(input: CreateStatementInput): Promise<StatementRecord>;
  createLedger(input: CreateLedgerEntryInput): Promise<LedgerRecord>;
  reconcileLedger(id: string, statementId: string): Promise<LedgerRecord>;
  updateLedger(id: string, input: CreateLedgerEntryInput): Promise<LedgerRecord>;
  deleteLedger(id: string): Promise<void>;
  listPaymentOrders(): Promise<PaymentOrderOption[]>;
  listPaymentEmployees(): Promise<PaymentEmployeeOption[]>;
  listPayments(search: PaymentListSearch): Promise<PaymentRequestRecord[]>;
  createPayment(input: CreatePaymentRequestInput, actor: string): Promise<CreatePaymentResult>;
  listPayroll(search: PayrollListSearch): Promise<PayrollRecord[]>;
  createPayroll(input: CreatePayrollInput): Promise<PayrollRecord>;
  listPaymentRecipients(kind?: string): Promise<PaymentRecipient[]>;
  listUsRecipients(): Promise<PaymentRecipient[]>;
  createUsRecipient(input: CreatePaymentRecipientInput): Promise<void>;
  pageUsTransfers(page: PageRequest): Promise<ListPage<UsTransferRecord>>;
  createUsTransfer(input: CreateUsTransferInput, actor: string): Promise<void>;
  confirmUsTransfer(id: string, input: ConfirmUsTransferInput, actor: string): Promise<boolean>;
  updateUsTransfer(id: string, input: CreateUsTransferInput): Promise<boolean>;
  deleteUsTransfer(id: string): Promise<boolean>;
  createPaymentRecipient(input: CreatePaymentRecipientInput): Promise<PaymentRecipient>;
  listReceipts(): Promise<ReceiptRequestRecord[]>;
  createReceipt(input: CreateReceiptRequestInput, actor: string): Promise<ReceiptRequestRecord>;
  confirmReceipt(id: string, input: ConfirmReceiptInput, actor: string): Promise<ReceiptRequestRecord | null>;
  updateReceipt(id: string, input: CreateReceiptRequestInput): Promise<boolean>;
  deleteReceipt(id: string): Promise<boolean>;
  updatePayroll(id: string, input: UpdatePayrollInput): Promise<PayrollRecord | null>;
  listExpenses(search: ExpenseListSearch): Promise<InternalExpenseRecord[]>;
  createExpense(input: CreateInternalExpenseInput): Promise<InternalExpenseRecord>;
}
