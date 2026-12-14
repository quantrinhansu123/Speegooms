import type { CreateInternalExpenseInput, CreateLedgerEntryInput, CreatePaymentRequestInput, CreatePayrollInput, CreateReceiptRequestInput, ConfirmReceiptInput, ReceiptRequestRecord, CreatePaymentRecipientInput, PaymentRecipient, CreateStatementInput, UpdatePayrollInput } from "@speego/shared";
import type pg from "pg";
import type { CashflowPeriod, ConfirmUsTransferInput, CreateUsTransferInput, ExpectedDatesInput, ListPage, PageRequest, UsTransferRecord } from "@speego/shared";
import { queryPage } from "../../lib/pagination";
import { AppError, InfrastructureError } from "../../lib/errors";
import { PostgresLedgerRepository } from "./ledger.repository";
import type {
  CreatePaymentResult,
  InternalExpenseRecord,
  LedgerRecord,
  KeToanRepository,
  PaymentOrderOption,
  PaymentEmployeeOption,
  PaymentRequestRecord,
  PayrollRecord,
  StatementRecord,
} from "../../repositories/ke-toan.repository";
import {
  expenseSearch,
  paymentSearch,
  payrollSearch,
  type LedgerListSearch,
  type LedgerScope,
  type ExpenseListSearch,
  type PaymentListSearch,
  type PayrollListSearch,
} from "../../search/ke-toan-list-search";

/** Đơn hàng được lập đề nghị chi: Kế toán đã xác nhận cọc hoặc thanh toán. */
const DEPOSIT_CONFIRMED = ["DA_HOAN_THANH_COC", "DA_HOAN_THANH_THANH_TOAN"] as const;

const paymentSelect = `select d.id::text as id, d.ma_hien_thi as code, d.ma_don_hang as order_code,
  d.ten_khach_hang as customer_name, d.doi_tuong_nhan::text as payee_kind, d.muc_dich::text as purpose,
  d.ma_nguoi_nhan as payee_code, d.nguoi_nhan as payee_name, d.ma_tham_chieu as ref_code,
  d.ma_tham_chieu_chi_tiet as references, d.so_tai_khoan as account_number, d.ngan_hang as bank_name, d.phi_chuyen_tien::text as transfer_fee,
  d.noi_dung_thanh_toan as content, d.so_tien::text as amount, d.tien_te as currency, d.ghi_chu as note,
  d.trang_thai::text as status, d.nguoi_nhap as entered_by, d.nhap_luc as entered_at,
  d.nguoi_duyet as approved_by, d.duyet_luc as approved_at, d.nguoi_chi as paid_by, d.chi_luc as paid_at
  from ke_toan.de_nghi_thanh_toan d`;

const payrollSelect = `select l.id::text as id, l.ma_hien_thi as code, l.ky::text as period,
  l.ma_nhan_su as employee_code, l.ho_ten as full_name, l.phong_ban as department, l.vi_tri as position,
  l.luong_co_ban::text as base_salary, l.phu_cap::text as allowance,
  l.khau_tru_bao_hiem::text as insurance_deduction, l.thuc_nhan::text as net_pay
  from ke_toan.luong_nhan_su l`;

const expenseSelect = `select c.id::text as id, c.ma_hien_thi as code, c.ngay_chi::text as spent_on,
  c.phong_ban as department, c.hang_muc as category, c.noi_dung as content, c.so_tien::text as amount,
  c.trang_thai::text as status
  from ke_toan.chi_phi_noi_bo c`;

const receiptSelect = `select id::text as id, ma_hien_thi as code, ten_khach_hang as customer_name, ten_hang_hoa as product,
  so_tien::text as amount, tien_te as currency, anh_bill_khach as bill_images, trang_thai as status, nguoi_gui as sent_by, gui_luc as sent_at,
  anh_bill_xac_nhan as confirm_bill_images, so_tien_thuc_nhan::text as received_amount, phi_chuyen_tien::text as transfer_fee,
  phan_hoi as feedback, nguoi_xac_nhan as confirmed_by, xac_nhan_luc as confirmed_at
  from ke_toan.xac_nhan_tien_ve`;

type ReceiptRow = {
  id: string; code: string; customer_name: string; product: string; amount: string; currency: string; bill_images: string[];
  status: ReceiptRequestRecord["status"]; sent_by: string | null; sent_at: Date | string; confirm_bill_images: string[];
  received_amount: string | null; transfer_fee: string; feedback: string | null; confirmed_by: string | null; confirmed_at: Date | string | null;
};

function toReceipt(row: ReceiptRow): ReceiptRequestRecord {
  return {
    id: row.id, code: row.code, customerName: row.customer_name, product: row.product, amount: money(row.amount), currency: row.currency.trim(),
    billImages: row.bill_images, status: row.status, sentBy: row.sent_by, sentAt: stamp(row.sent_at), confirmBillImages: row.confirm_bill_images,
    receivedAmount: row.received_amount == null ? null : money(row.received_amount), transferFee: money(row.transfer_fee), feedback: row.feedback,
    confirmedBy: row.confirmed_by, confirmedAt: stampOrNull(row.confirmed_at),
  };
}

type PaymentRow = {
  id: string;
  code: string;
  order_code: string;
  customer_name: string | null;
  payee_kind: string;
  purpose: string;
  payee_code: string | null;
  payee_name: string | null;
  ref_code: string | null;
  references: { source: string; code: string }[];
  account_number: string | null;
  bank_name: string | null;
  transfer_fee: string;
  content: string;
  amount: string;
  currency: string;
  note: string | null;
  status: string;
  entered_by: string | null;
  entered_at: Date | string;
  approved_by: string | null;
  approved_at: Date | string | null;
  paid_by: string | null;
  paid_at: Date | string | null;
};

type PayrollRow = {
  id: string;
  code: string;
  period: string;
  employee_code: string;
  full_name: string;
  department: string;
  position: string | null;
  base_salary: string;
  allowance: string;
  insurance_deduction: string;
  net_pay: string;
};

type ExpenseRow = {
  id: string;
  code: string;
  spent_on: string;
  department: string;
  category: string;
  content: string;
  amount: string;
  status: string;
};

function stamp(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function stampOrNull(value: Date | string | null): string | null {
  return value ? stamp(value) : null;
}

function money(value: string | number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toPayment(row: PaymentRow): PaymentRequestRecord {
  return {
    id: row.id,
    code: row.code,
    orderCode: row.order_code,
    customerName: row.customer_name,
    payeeKind: row.payee_kind,
    purpose: row.purpose,
    payeeCode: row.payee_code,
    payeeName: row.payee_name,
    refCode: row.ref_code,
    references: row.references,
    accountNumber: row.account_number,
    bankName: row.bank_name,
    transferFee: money(row.transfer_fee),
    content: row.content,
    amount: money(row.amount),
    currency: row.currency.trim(),
    note: row.note,
    status: row.status,
    enteredBy: row.entered_by,
    enteredAt: stamp(row.entered_at),
    approvedBy: row.approved_by,
    approvedAt: stampOrNull(row.approved_at),
    paidBy: row.paid_by,
    paidAt: stampOrNull(row.paid_at),
  };
}

function toPayroll(row: PayrollRow): PayrollRecord {
  return {
    id: row.id,
    code: row.code,
    period: row.period.slice(0, 7),
    employeeCode: row.employee_code,
    fullName: row.full_name,
    department: row.department,
    position: row.position,
    baseSalary: money(row.base_salary),
    allowance: money(row.allowance),
    insuranceDeduction: money(row.insurance_deduction),
    netPay: money(row.net_pay),
  };
}

function toExpense(row: ExpenseRow): InternalExpenseRecord {
  return {
    id: row.id,
    code: row.code,
    spentOn: row.spent_on,
    department: row.department,
    category: row.category,
    content: row.content,
    amount: money(row.amount),
    status: row.status,
  };
}

function raise(cause: unknown): never {
  if (cause instanceof AppError) throw cause;
  if (cause && typeof cause === "object" && "code" in cause) {
    const code = String((cause as { code: unknown }).code);
    if (code === "23505") throw new AppError(409, "CONFLICT", "Dữ liệu bị trùng");
    if (code === "23514") throw new AppError(400, "RULE", "Dữ liệu không hợp lệ");
    if (code === "22P02" || code === "22003") throw new AppError(400, "VALIDATION_ERROR", "Giá trị không hợp lệ");
  }
  throw new InfrastructureError("database query failed", { cause });
}

export class PostgresKeToanRepository implements KeToanRepository {
  private readonly ledger: PostgresLedgerRepository;
  constructor(private readonly pool: pg.Pool) {
    this.ledger = new PostgresLedgerRepository(pool);
  }

  async pagePayments(search: PaymentListSearch, page: PageRequest): Promise<ListPage<PaymentRequestRecord>> {
    const compiled = paymentSearch(search).build();
    const result = await queryPage<PaymentRow>({ query: this.query.bind(this) }, `${paymentSelect} where true ${compiled.sql}`, compiled.values, page, { orderBy: "entered_at desc, code desc, id desc" });
    return { ...result, rows: result.rows.map(toPayment) };
  }

  async pagePayroll(search: PayrollListSearch, page: PageRequest): Promise<ListPage<PayrollRecord>> {
    const compiled = payrollSearch(search).build();
    const result = await queryPage<PayrollRow>({ query: this.query.bind(this) }, `${payrollSelect} where true ${compiled.sql}`, compiled.values, page, {
      orderBy: "period desc, full_name, id", summary: "jsonb_build_object('totalNet', coalesce(sum(net_pay::numeric), 0))",
    });
    return { ...result, rows: result.rows.map(toPayroll) };
  }

  async pageExpenses(search: ExpenseListSearch, page: PageRequest): Promise<ListPage<InternalExpenseRecord>> {
    const compiled = expenseSearch(search).build();
    const result = await queryPage<ExpenseRow>({ query: this.query.bind(this) }, `${expenseSelect} where true ${compiled.sql}`, compiled.values, page, {
      orderBy: "spent_on desc, code desc, id desc",
      summary: "jsonb_build_object('paid', coalesce(sum(amount::numeric) filter (where status = 'DA_CHI'), 0), 'pendingTotal', coalesce(sum(amount::numeric) filter (where status = 'CHO_DUYET'), 0), 'pendingCount', count(*) filter (where status = 'CHO_DUYET'))",
    });
    return { ...result, rows: result.rows.map(toExpense) };
  }

  listLedgerCounterparties(scope: LedgerScope = {}): Promise<string[]> { return this.ledger.listLedgerCounterparties(scope); }
  listReceivingAccounts(): Promise<string[]> { return this.ledger.listReceivingAccounts(); }
  createReceivingAccount(name: string): Promise<string> { return this.ledger.createReceivingAccount(name); }
  listLedger(): Promise<LedgerRecord[]> { return this.ledger.listLedger(); }
  pageLedger(search: LedgerListSearch, page: PageRequest) { return this.ledger.pageLedger(search, page); }
  pageLedgerReport(...args: Parameters<PostgresLedgerRepository["pageLedgerReport"]>) { return this.ledger.pageLedgerReport(...args); }
  listContractFinance(q: string, from: string, to: string) { return this.ledger.listContractFinance(q, from, to); }
  setExpectedDates(contractId: string, input: ExpectedDatesInput) { return this.ledger.setExpectedDates(contractId, input); }
  cashflow(period: CashflowPeriod, from: string, to: string) { return this.ledger.cashflow(period, from, to); }
  pageStatements(page: PageRequest, candidateFor?: string) { return this.ledger.pageStatements(page, candidateFor); }
  listStatements(): Promise<StatementRecord[]> { return this.ledger.listStatements(); }
  pageLedgerOrders(query: string, page: PageRequest) { return this.ledger.pageLedgerOrders(query, page); }
  createStatement(input: CreateStatementInput): Promise<StatementRecord> { return this.ledger.createStatement(input); }
  createLedger(input: CreateLedgerEntryInput): Promise<LedgerRecord> { return this.ledger.createLedger(input); }
  reconcileLedger(id: string, statementId: string): Promise<LedgerRecord> { return this.ledger.reconcileLedger(id, statementId); }
  updateLedger(id: string, input: CreateLedgerEntryInput): Promise<LedgerRecord> { return this.ledger.updateLedger(id, input); }
  deleteLedger(id: string): Promise<void> { return this.ledger.deleteLedger(id); }

  async listPaymentOrders(): Promise<PaymentOrderOption[]> {
    const result = await this.query<{ code: string; customer_name: string; accounting_status: string }>(
      `select h.ma_hien_thi as code, h.ten_khach_hang as customer_name, h.trang_thai_ke_toan::text as accounting_status
         from crm.hop_dong h
        where h.trang_thai_ke_toan::text = any($1::text[])
        order by h.tao_luc desc
        limit 500`,
      [DEPOSIT_CONFIRMED],
    );
    return result.rows.map((row) => ({ code: row.code, customerName: row.customer_name, accountingStatus: row.accounting_status }));
  }

  async listPaymentEmployees(): Promise<PaymentEmployeeOption[]> {
    const result = await this.query<PaymentEmployeeOption>(
      `select ma_nguoi_dung as code, ho_ten as name, phong_ban as department, chuc_danh as position
         from nguoi_dung order by ho_ten`,
    );
    return result.rows;
  }

  async listPaymentRecipients(kind?: string): Promise<PaymentRecipient[]> {
    const result = await this.query<PaymentRecipient>(
      `select ma as code, doi_tuong_nhan::text as kind, ten as name, coalesce(so_tai_khoan, '') as "accountNumber", coalesce(ngan_hang, '') as "bankName"
         from ke_toan.danh_ba_nguoi_nhan where ($1::text is null or doi_tuong_nhan::text = $1) order by ten`,
      [kind ?? null],
    );
    return result.rows;
  }

  async createPaymentRecipient(input: CreatePaymentRecipientInput): Promise<PaymentRecipient> {
    const result = await this.query<PaymentRecipient>(
      `insert into ke_toan.danh_ba_nguoi_nhan (doi_tuong_nhan, ten, so_tai_khoan, ngan_hang)
       values ($1::ke_toan.doi_tuong_nhan, $2, $3, $4)
       on conflict (doi_tuong_nhan, (lower(btrim(ten)))) do update set so_tai_khoan = excluded.so_tai_khoan, ngan_hang = excluded.ngan_hang
       returning ma as code, doi_tuong_nhan::text as kind, ten as name, coalesce(so_tai_khoan, '') as "accountNumber", coalesce(ngan_hang, '') as "bankName"`,
      [input.kind, input.name, input.accountNumber, input.bankName],
    );
    return result.rows[0]!;
  }

  async listUsRecipients(): Promise<PaymentRecipient[]> {
    const result = await this.query<PaymentRecipient>(
      `select ma as code, doi_tuong_nhan as kind, ten as name, so_tai_khoan as "accountNumber", ngan_hang as "bankName",
              so_dinh_tuyen as "routingNumber", quoc_gia as country
         from ke_toan.danh_ba_nguoi_nhan_my order by ten, ngan_hang, ma`,
    );
    return result.rows;
  }

  async createUsRecipient(input: CreatePaymentRecipientInput): Promise<void> {
    await this.query(
      `insert into ke_toan.danh_ba_nguoi_nhan_my (doi_tuong_nhan, ten, so_tai_khoan, ngan_hang, so_dinh_tuyen, quoc_gia)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (doi_tuong_nhan, ten, so_tai_khoan, ngan_hang) do update set so_dinh_tuyen = excluded.so_dinh_tuyen, quoc_gia = excluded.quoc_gia`,
      [input.kind, input.name, input.accountNumber, input.bankName, input.routingNumber, input.country],
    );
  }

  async pageUsTransfers(page: PageRequest): Promise<ListPage<UsTransferRecord>> {
    return queryPage<UsTransferRecord>(
      { query: this.query.bind(this) },
      `select id::text, ma_hien_thi as code, doi_tuong_nhan as kind, nguoi_nhan as name,
              so_tai_khoan as "accountNumber", ngan_hang as "bankName", so_dinh_tuyen as "routingNumber", quoc_gia as country, so_tien::float8 as amount,
              tien_te as currency, noi_dung as content, phi_chuyen_tien::float8 as "transferFee",
              nguoi_tao as "createdBy", tao_luc as "createdAt", nguoi_xac_nhan as "confirmedBy",
              xac_nhan_luc as "confirmedAt", anh_bill_xac_nhan as "confirmBillImages"
         from ke_toan.de_nghi_chuyen_tien_my`,
      [],
      page,
      { orderBy: '"createdAt" desc, id desc' },
    );
  }

  async createUsTransfer(input: CreateUsTransferInput, actor: string): Promise<void> {
    await this.query(
      `insert into ke_toan.de_nghi_chuyen_tien_my
         (doi_tuong_nhan, nguoi_nhan, so_tai_khoan, ngan_hang, so_dinh_tuyen, quoc_gia, so_tien, tien_te, noi_dung, phi_chuyen_tien, nguoi_tao)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [input.kind, input.name, input.accountNumber, input.bankName, input.routingNumber, input.country, input.amount, input.currency, input.content, input.transferFee, actor],
    );
  }

  async confirmUsTransfer(id: string, input: ConfirmUsTransferInput, actor: string): Promise<boolean> {
    const updated = await this.query(
      `update ke_toan.de_nghi_chuyen_tien_my
          set xac_nhan_luc = now(), nguoi_xac_nhan = $2, anh_bill_xac_nhan = $3::jsonb
        where id = $1::uuid and xac_nhan_luc is null`,
      [id, actor, JSON.stringify(input.billImages)],
    );
    return updated.rowCount === 1;
  }

  async updateUsTransfer(id: string, input: CreateUsTransferInput): Promise<boolean> {
    const updated = await this.query(
      `update ke_toan.de_nghi_chuyen_tien_my
          set doi_tuong_nhan = $2, nguoi_nhan = $3, so_tai_khoan = $4, ngan_hang = $5, so_dinh_tuyen = $6, quoc_gia = $7,
              so_tien = $8, tien_te = $9, noi_dung = $10, phi_chuyen_tien = $11
        where id = $1::uuid`,
      [id, input.kind, input.name, input.accountNumber, input.bankName, input.routingNumber, input.country, input.amount, input.currency, input.content, input.transferFee],
    );
    return updated.rowCount === 1;
  }

  async deleteUsTransfer(id: string): Promise<boolean> {
    const removed = await this.query(`delete from ke_toan.de_nghi_chuyen_tien_my where id = $1::uuid`, [id]);
    return removed.rowCount === 1;
  }

  async updateReceipt(id: string, input: CreateReceiptRequestInput): Promise<boolean> {
    const updated = await this.query(
      `update ke_toan.xac_nhan_tien_ve
          set ten_khach_hang = $2, ten_hang_hoa = $3, so_tien = $4, tien_te = $5, anh_bill_khach = $6::jsonb
        where id = $1::uuid`,
      [id, input.customerName, input.product, input.amount, input.currency, JSON.stringify(input.billImages)],
    );
    return updated.rowCount === 1;
  }

  async deleteReceipt(id: string): Promise<boolean> {
    const removed = await this.query(`delete from ke_toan.xac_nhan_tien_ve where id = $1::uuid`, [id]);
    return removed.rowCount === 1;
  }

  async listReceipts(): Promise<ReceiptRequestRecord[]> {
    const result = await this.query<ReceiptRow>(`${receiptSelect} order by gui_luc desc limit 200`);
    return result.rows.map(toReceipt);
  }

  async createReceipt(input: CreateReceiptRequestInput, actor: string): Promise<ReceiptRequestRecord> {
    const result = await this.query<ReceiptRow>(
      `with inserted as (
         insert into ke_toan.xac_nhan_tien_ve (ten_khach_hang, ten_hang_hoa, so_tien, tien_te, anh_bill_khach, nguoi_gui)
         values ($1, $2, $3, $4, $5::jsonb, $6) returning *
       ) ${receiptSelect.replace("from ke_toan.xac_nhan_tien_ve", "from inserted")}`,
      [input.customerName, input.product, input.amount, input.currency, JSON.stringify(input.billImages), actor],
    );
    return toReceipt(result.rows[0]!);
  }

  async confirmReceipt(id: string, input: ConfirmReceiptInput, actor: string): Promise<ReceiptRequestRecord | null> {
    const updated = await this.query(
      `update ke_toan.xac_nhan_tien_ve set trang_thai = 'DA_XAC_NHAN', anh_bill_xac_nhan = $2::jsonb, so_tien_thuc_nhan = $3,
         phi_chuyen_tien = $4, phan_hoi = $5, nguoi_xac_nhan = $6, xac_nhan_luc = now()
       where id = $1::uuid and trang_thai = 'CHO_XAC_NHAN'`,
      [id, JSON.stringify(input.billImages), input.receivedAmount, input.transferFee, input.feedback ?? null, actor],
    );
    if (!updated.rowCount) return null;
    const result = await this.query<ReceiptRow>(`${receiptSelect} where id = $1::uuid`, [id]);
    return result.rows[0] ? toReceipt(result.rows[0]) : null;
  }

  async listPayments(search: PaymentListSearch): Promise<PaymentRequestRecord[]> {
    const compiled = paymentSearch(search).build();
    const result = await this.query<PaymentRow>(
      `${paymentSelect} where true ${compiled.sql} order by d.nhap_luc desc, d.ma_hien_thi desc limit 200`,
      compiled.values,
    );
    return result.rows.map(toPayment);
  }

  async createPayment(input: CreatePaymentRequestInput, actor: string): Promise<CreatePaymentResult> {
    return this.transaction(async (client) => {
      const order = await client.query<{ customer_name: string; accounting_status: string | null }>(
        `select ten_khach_hang as customer_name, trang_thai_ke_toan::text as accounting_status
           from crm.hop_dong where ma_hien_thi = $1`,
        [input.orderCode],
      );
      const row = order.rows[0];
      if (!row) return { result: "order_missing" } as const;
      if (!row.accounting_status || !(DEPOSIT_CONFIRMED as readonly string[]).includes(row.accounting_status)) {
        return { result: "deposit_missing" } as const;
      }
      let payeeCode = input.payeeCode ?? null;
      let payeeName = input.payeeName;
      if (input.payeeKind === "NHAN_VIEN") {
        const employee = await client.query<{ name: string }>(
          `select ho_ten as name from nguoi_dung where ma_nguoi_dung = $1`,
          [payeeCode],
        );
        if (!employee.rows[0]) return { result: "employee_missing" } as const;
        payeeName = employee.rows[0].name;
      } else {
        const generated = await client.query<{ code: string }>(
          `insert into ke_toan.danh_ba_nguoi_nhan (doi_tuong_nhan, ten, so_tai_khoan, ngan_hang)
           values ($1::ke_toan.doi_tuong_nhan, $2, $3, $4)
           on conflict (doi_tuong_nhan, (lower(btrim(ten)))) do update set ten = excluded.ten,
             so_tai_khoan = coalesce(excluded.so_tai_khoan, ke_toan.danh_ba_nguoi_nhan.so_tai_khoan),
             ngan_hang = coalesce(excluded.ngan_hang, ke_toan.danh_ba_nguoi_nhan.ngan_hang)
           returning ma as code`,
          [input.payeeKind, payeeName, input.accountNumber ?? null, input.bankName ?? null],
        );
        payeeCode = generated.rows[0]?.code ?? null;
      }
      const references = input.references.length > 0
        ? input.references
        : input.refCode ? [{ source: "Khác", code: input.refCode }] : [];
      const inserted = await client.query<{ id: string }>(
        `insert into ke_toan.de_nghi_thanh_toan (
           ma_don_hang, ten_khach_hang, doi_tuong_nhan, muc_dich, ma_nguoi_nhan, nguoi_nhan,
           ma_tham_chieu, ma_tham_chieu_chi_tiet, noi_dung_thanh_toan, so_tien, tien_te, ghi_chu, nguoi_nhap,
           so_tai_khoan, ngan_hang, phi_chuyen_tien
         )
         values ($1, $2, $3::ke_toan.doi_tuong_nhan, $4::ke_toan.muc_dich_thanh_toan, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16)
         returning id::text as id`,
        [
          input.orderCode,
          row.customer_name,
          input.payeeKind,
          input.purpose,
          payeeCode,
          payeeName,
          references[0]?.code ?? null,
          JSON.stringify(references),
          input.content,
          input.amount,
          input.currency,
          input.note ?? null,
          actor,
          input.accountNumber ?? null,
          input.bankName ?? null,
          input.transferFee,
        ],
      );
      const id = inserted.rows[0]?.id;
      if (!id) throw new InfrastructureError("insert returned no row");
      await client.query(
        `insert into ke_toan.lich_su_de_nghi (ma_de_nghi, noi_dung, nguoi_thuc_hien) values ($1::uuid, $2, $3)`,
        [id, "Nhập đề nghị thanh toán", actor],
      );
      const created = await client.query<PaymentRow>(`${paymentSelect} where d.id = $1::uuid`, [id]);
      const createdRow = created.rows[0];
      if (!createdRow) throw new InfrastructureError("created payment not found");
      return { result: "ok", payment: toPayment(createdRow) } as const;
    });
  }

  async listPayroll(search: PayrollListSearch): Promise<PayrollRecord[]> {
    const compiled = payrollSearch(search).build();
    const result = await this.query<PayrollRow>(
      `${payrollSelect} where true ${compiled.sql} order by l.ky desc, l.ho_ten asc limit 500`,
      compiled.values,
    );
    return result.rows.map(toPayroll);
  }

  async createPayroll(input: CreatePayrollInput): Promise<PayrollRecord> {
    const inserted = await this.query<{ id: string }>(
      `insert into ke_toan.luong_nhan_su (
         ky, ma_nhan_su, ho_ten, phong_ban, vi_tri, luong_co_ban, phu_cap, khau_tru_bao_hiem
       )
       values (($1::text || '-01')::date, $2, $3, $4, $5, $6, $7, $8)
       returning id::text as id`,
      [input.period, input.employeeCode, input.fullName, input.department, input.position ?? null, input.baseSalary, input.allowance, input.insuranceDeduction],
    );
    const result = await this.query<PayrollRow>(`${payrollSelect} where l.id = $1::uuid`, [inserted.rows[0]?.id]);
    const row = result.rows[0];
    if (!row) throw new InfrastructureError("created payroll not found");
    return toPayroll(row);
  }

  async updatePayroll(id: string, input: UpdatePayrollInput): Promise<PayrollRecord | null> {
    const updated = await this.query(
      `update ke_toan.luong_nhan_su set luong_co_ban = $2, phu_cap = $3, khau_tru_bao_hiem = $4 where id = $1::uuid`,
      [id, input.baseSalary, input.allowance, input.insuranceDeduction],
    );
    if (!updated.rowCount) return null;
    const result = await this.query<PayrollRow>(`${payrollSelect} where l.id = $1::uuid`, [id]);
    return result.rows[0] ? toPayroll(result.rows[0]) : null;
  }

  async listExpenses(search: ExpenseListSearch): Promise<InternalExpenseRecord[]> {
    const compiled = expenseSearch(search).build();
    const result = await this.query<ExpenseRow>(
      `${expenseSelect} where true ${compiled.sql} order by c.ngay_chi desc, c.ma_hien_thi desc limit 500`,
      compiled.values,
    );
    return result.rows.map(toExpense);
  }

  async createExpense(input: CreateInternalExpenseInput): Promise<InternalExpenseRecord> {
    const inserted = await this.query<{ id: string }>(
      `insert into ke_toan.chi_phi_noi_bo (ngay_chi, phong_ban, hang_muc, noi_dung, so_tien)
       values ($1::date, $2, $3, $4, $5)
       returning id::text as id`,
      [input.spentOn, input.department, input.category, input.content, input.amount],
    );
    const result = await this.query<ExpenseRow>(`${expenseSelect} where c.id = $1::uuid`, [inserted.rows[0]?.id]);
    const row = result.rows[0];
    if (!row) throw new InfrastructureError("created expense not found");
    return toExpense(row);
  }

  private async query<T extends pg.QueryResultRow>(sql: string, params: readonly unknown[] = []): Promise<pg.QueryResult<T>> {
    try {
      return await this.pool.query<T>(sql, [...params]);
    } catch (cause) {
      raise(cause);
    }
  }

  private async transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const result = await fn(client);
      await client.query("commit");
      return result;
    } catch (cause) {
      await client.query("rollback");
      raise(cause);
    } finally {
      client.release();
    }
  }
}
