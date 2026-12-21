import { directContractCostsSchema, isBankLedgerCategory, isUsInternalLedgerCategory, ledgerMatchesStatement } from "@speego/shared";
import type pg from "pg";
import type { CashflowPeriod, CashflowRow, ContractFinanceRow, ExpectedDatesInput, LedgerReportGroup, LedgerReportRow, ListPage, PageRequest } from "@speego/shared";
import { queryPage } from "../../lib/pagination";
import { ledgerDateColumn, ledgerScopeCondition, ledgerSearch, type LedgerListSearch, type LedgerScope } from "../../search/ke-toan-list-search";
import type { CreateLedgerEntryInput, CreateStatementInput } from "@speego/shared";
import { AppError, InfrastructureError } from "../../lib/errors";
import type { LedgerOrderOption, LedgerRecord, StatementRecord } from "../../repositories/ke-toan.repository";

const ledgerColumns = `select l.id::text, l.ngay::text as date, l.loai::text as kind,
  l.khoan_muc::text as category, l.doi_tuong as counterparty,
  l.ma_don_hang as order_code, l.so_tien::text as amount,
  l.tai_khoan_nhan as receiving_account, l.tai_khoan_ngan_hang as bank_account, l.anh_bill as bill_images, l.ngay_giao_dich::text as transaction_date,
  l.ma_tham_chieu as reference, l.da_doi_soat as reconciled,
  l.ma_sao_ke::text as statement_id, l.tien_te as currency, l.ty_gia::text as exchange_rate,
  l.so_tien_vnd::text as amount_vnd, h.ten_khach_hang as customer_name,
  l.phong_ban as department, l.hang_muc_noi_bo as item, l.noi_dung_noi_bo as content`;
const ledgerFrom = `from ke_toan.so_thu_chi l left join crm.hop_dong h on h.ma_hien_thi = l.ma_don_hang`;
const ledgerSelect = `${ledgerColumns} ${ledgerFrom}`;
const accountAmounts = `coalesce(sum(l.so_tien_vnd) filter (where l.loai = 'THU'), 0) as income,
  coalesce(sum(l.so_tien_vnd) filter (where l.loai = 'CHI'), 0) as expense`;
const accountBreakdown = `coalesce(jsonb_agg(jsonb_build_object(
  'fromAccount', from_account, 'toAccount', to_account, 'income', income, 'expense', expense
) order by from_account, to_account), '[]'::jsonb)`;
const ledgerCustomerJoin = `
  left join crm.bao_gia_sourcing_viet_nam sv on h.tuyen = 'vn' and sv.id = h.ma_bao_gia
  left join crm.bao_gia_logistics_viet_nam lv on h.tuyen = 'vn' and lv.id = h.ma_bao_gia
  left join crm.bao_gia_sourcing_global sg on h.tuyen = 'global' and sg.id = h.ma_bao_gia
  left join crm.bao_gia_logistics_global lg on h.tuyen = 'global' and lg.id = h.ma_bao_gia
  cross join lateral (select case when h.id is null then 'unassigned' else coalesce(
    h.tuyen || ':lead:' || coalesce(sv.ma_khach_hang_tiem_nang, lv.ma_khach_hang_tiem_nang,
      sg.ma_khach_hang_tiem_nang, lg.ma_khach_hang_tiem_nang)::text,
    h.tuyen || ':name:' || lower(btrim(h.ten_khach_hang))) end as key) customer`;
const statementSelect = `select s.id::text, s.ngay::text as date, s.loai::text as kind,
  s.so_tien::text as amount, s.doi_tuong as counterparty,
  s.noi_dung as description, s.ma_don_hang as order_code,
  l.id::text as ledger_id, s.tien_te as currency, s.ty_gia::text as exchange_rate,
  s.so_tien_vnd::text as amount_vnd, h.ten_khach_hang as customer_name from ke_toan.sao_ke s
  left join crm.hop_dong h on h.ma_hien_thi = s.ma_don_hang
  left join ke_toan.so_thu_chi l on l.ma_sao_ke = s.id`;

type CurrencyRow = { currency: string; exchange_rate: string; amount_vnd: string; customer_name: string | null };

type LedgerRow = CurrencyRow & {
  id: string; date: string; kind: "THU" | "CHI"; category: string;
  counterparty: string; order_code: string | null; amount: string;
  receiving_account: string | null; bank_account: string | null; bill_images: string[]; transaction_date: string | null;
  reference: string | null; reconciled: boolean; statement_id: string | null;
  department: string | null; item: string | null; content: string | null;
};
type StatementRow = CurrencyRow & {
  id: string; date: string; kind: "THU" | "CHI"; amount: string;
  counterparty: string; description: string | null; order_code: string | null; ledger_id: string | null;
};
const toLedger = (row: LedgerRow): LedgerRecord => ({
  id: row.id, date: row.date, kind: row.kind, category: row.category,
  counterparty: row.counterparty, orderCode: row.order_code, amount: Number(row.amount),
  currency: row.currency, exchangeRate: Number(row.exchange_rate), amountVnd: Number(row.amount_vnd), customerName: row.customer_name,
  receivingAccount: row.receiving_account, bankAccount: row.bank_account, billImages: row.bill_images ?? [], transactionDate: row.transaction_date,
  department: row.department, item: row.item, content: row.content,
  reference: row.reference, reconciled: row.reconciled, statementId: row.statement_id,
});
const toStatement = (row: StatementRow): StatementRecord => ({
  id: row.id, date: row.date, kind: row.kind, amount: Number(row.amount),
  counterparty: row.counterparty, description: row.description,
  currency: row.currency, exchangeRate: Number(row.exchange_rate), amountVnd: Number(row.amount_vnd), customerName: row.customer_name,
  orderCode: row.order_code, ledgerId: row.ledger_id,
});

function databaseError(cause: unknown): never {
  if (cause instanceof AppError) throw cause;
  const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code) : "";
  if (code === "23505") throw new AppError(409, "CONFLICT", "Dòng sao kê đã được dùng");
  if (code === "23503" || code === "23514" || code === "22P02") {
    throw new AppError(400, "VALIDATION_ERROR", "Dữ liệu thu chi không hợp lệ");
  }
  throw new InfrastructureError("ledger database query failed", { cause });
}

export class PostgresLedgerRepository {
  constructor(private readonly pool: pg.Pool) {}

  async pageLedger(search: LedgerListSearch, page: PageRequest): Promise<ListPage<LedgerRecord>> {
    const compiled = ledgerSearch(search).build();
    const source = `${ledgerSelect} ${search.customerKey ? ledgerCustomerJoin : ""} where true ${compiled.sql}`;
    const result = await queryPage<LedgerRow>(this.pool, source, compiled.values, page, {
      orderBy: "date desc, id desc",
      summary: `jsonb_build_object('thu', coalesce(sum(amount_vnd::numeric) filter (where kind = 'THU'), 0),
        'chi', coalesce(sum(amount_vnd::numeric) filter (where kind = 'CHI'), 0),
        'incomeByCurrency', (select coalesce(jsonb_object_agg(currency, amount), '{}'::jsonb) from (
          select currency, sum(amount::numeric) as amount from records where kind = 'THU' group by currency
        ) c),
        'expenseByCurrency', (select coalesce(jsonb_object_agg(currency, amount), '{}'::jsonb) from (
          select currency, sum(amount::numeric) as amount from records where kind = 'CHI' group by currency
        ) c))`,
    });
    return { ...result, rows: result.rows.map(toLedger) };
  }

  async pageLedgerReport(search: LedgerListSearch, group: LedgerReportGroup, page: PageRequest): Promise<ListPage<LedgerReportRow>> {
    const compiled = ledgerSearch(search).build();
    const byMonth = group !== "customer";
    const byCustomer = group !== "month";
    const month = byMonth ? `to_char(${ledgerDateColumn(search.dateField)}, 'YYYY-MM')` : "null::text";
    const customerKey = byCustomer ? "customer.key" : "null::text";
    const withCustomer = byCustomer || Boolean(search.customerKey);
    return queryPage<LedgerReportRow>(this.pool, `
      select jsonb_build_array(month, customer_key)::text as id, month, customer_key as "customerKey",
        max(customer_name) as "customerName", sum(income)::text as income, sum(expense)::text as expense,
        (sum(income) - sum(expense))::text as balance, count(*)::int as "entryCount"
      from (
        select ${month} as month, ${customerKey} as customer_key,
          ${byCustomer ? "h.ten_khach_hang" : "null::text"} as customer_name,
          case when l.loai = 'THU' then l.so_tien_vnd else 0 end as income,
          case when l.loai = 'CHI' then l.so_tien_vnd else 0 end as expense
        ${ledgerFrom} ${withCustomer ? ledgerCustomerJoin : ""} where true ${compiled.sql}
      ) entries group by month, customer_key`, compiled.values, page, {
      orderBy: 'month desc nulls last, "customerName" asc nulls last, id',
    });
  }

  /** Mỗi hợp đồng một dòng: tổng/đã/còn phải thu-chi quy VND. Tổng thu = giá trị hợp đồng theo tỷ giá kế toán đã nhập (thiếu tỷ giá thì chưa tính), không nhỏ hơn số đã thu. Tổng chi = đề nghị thanh toán VND đã gửi duyệt, không nhỏ hơn số đã chi. */
  private static readonly contractFinanceSql = `
    select h.id::text as id, h.ma_hien_thi as code, h.ten_khach_hang as customer_name, customer.key as customer_key,
      sale.ma_nguoi_dung as sale_id, sale.ho_ten as sale_name,
      to_char(coalesce(h.ngay_ky, h.tao_luc::date), 'YYYY-MM') as month,
      coalesce(h.ngay_ky, h.tao_luc::date)::text as contract_date,
      greatest(coalesce(total.vnd, 0), led.thu) as total_income, led.thu as paid_income,
      greatest(coalesce(total.vnd, 0), led.thu) - led.thu as due_income, h.ngay_du_thu::text as expected_income_date,
      greatest(req.vnd, led.chi) as total_expense, led.chi as paid_expense,
      greatest(req.vnd, led.chi) - led.chi as due_expense, h.ngay_du_chi::text as expected_expense_date,
      h.tuyen as lane, h.ma_bao_gia::text as quote_id, coalesce(h.khoan_tien->'vndRates', '{}'::jsonb) as vnd_rates,
      h.khoan_tien->'directCosts' as direct_costs
    from crm.hop_dong h
    ${ledgerCustomerJoin}
    left join crm.khach_hang_tiem_nang_viet_nam pv on h.tuyen = 'vn' and pv.id = coalesce(sv.ma_khach_hang_tiem_nang, lv.ma_khach_hang_tiem_nang)
    left join crm.khach_hang_tiem_nang_global pg on h.tuyen = 'global' and pg.id = coalesce(sg.ma_khach_hang_tiem_nang, lg.ma_khach_hang_tiem_nang)
    left join public.nguoi_dung sale on sale.ma_nguoi_dung = coalesce(pv.nguoi_xu_ly_id, pg.nguoi_xu_ly_id, h.nguoi_tao_id)
    left join lateral (
      select sum((e->>'amount')::numeric * case when e->>'currency' = 'VND' then 1
        else coalesce((h.khoan_tien->'vndRates'->>(e->>'currency'))::numeric, 0) end) as vnd
      from jsonb_array_elements(coalesce(h.khoan_tien->'product', '[]'::jsonb) || coalesce(h.khoan_tien->'shipping', '[]'::jsonb)) e
    ) total on true
    cross join lateral (
      select coalesce(sum(so_tien_vnd) filter (where loai = 'THU'), 0) as thu, coalesce(sum(so_tien_vnd) filter (where loai = 'CHI'), 0) as chi
      from ke_toan.so_thu_chi where ma_don_hang = h.ma_hien_thi
    ) led
    cross join lateral (
      select coalesce(sum(so_tien), 0) as vnd from ke_toan.de_nghi_thanh_toan
      where ma_don_hang = h.ma_hien_thi and tien_te = 'VND' and trang_thai::text in ('CHO_DUYET', 'DA_DUYET', 'DA_CHI')
    ) req`;

  async listContractFinance(q: string, from: string, to: string): Promise<ContractFinanceRow[]> {
    const values: unknown[] = [];
    const where: string[] = [];
    if (q.trim()) { values.push(`%${q.trim().toLowerCase()}%`); where.push(`(lower(c.code) like $${values.length} or lower(c.customer_name) like $${values.length} or lower(c.sale_name) like $${values.length})`); }
    if (from) { values.push(from.slice(0, 7)); where.push(`c.month >= $${values.length}`); }
    if (to) { values.push(to.slice(0, 7)); where.push(`c.month <= $${values.length}`); }
    try {
      const result = await this.pool.query(`
        select c.*, details.accounts from (${PostgresLedgerRepository.contractFinanceSql}) c
        cross join lateral (
          select ${accountBreakdown} as accounts from (
            select nullif(btrim(l.doi_tuong), '') as from_account, nullif(btrim(l.tai_khoan_nhan), '') as to_account,
              ${accountAmounts}
            from ke_toan.so_thu_chi l where l.ma_don_hang = c.code group by 1, 2
          ) account_totals
        ) details
        ${where.length ? `where ${where.join(" and ")}` : ""} order by c.month desc, c.code desc`, values);
      // Giá gốc Vận hành nhập bằng loại tiền hợp đồng chưa có tỷ giá thì dùng tỷ giá chung của Admin.
      const globalRates = Object.fromEntries((await this.pool.query<{ code: string; rate: number }>(
        `select trim(tien_te) as code, vnd_moi_don_vi::float8 as rate from app.ty_gia_chung`)).rows.map((item) => [item.code, item.rate]));
      return result.rows.map((row) => {
        const directCosts = directContractCostsSchema.safeParse(row.direct_costs).data;
        const costSource = (row.quote_id || directCosts) && (row.lane === "vn" || row.lane === "global")
          ? { lane: row.lane, quoteId: row.quote_id, vndRates: { ...globalRates, ...(row.vnd_rates ?? {}) }, directCosts }
          : null;
        return {
          id: row.id, code: row.code, customerName: row.customer_name, customerKey: row.customer_key, saleId: row.sale_id, saleName: row.sale_name, month: row.month,
          contractDate: row.contract_date,
          totalIncome: Number(row.total_income), paidIncome: Number(row.paid_income), dueIncome: Number(row.due_income), expectedIncomeDate: row.expected_income_date,
          totalExpense: Number(row.total_expense), paidExpense: Number(row.paid_expense), dueExpense: Number(row.due_expense), expectedExpenseDate: row.expected_expense_date,
          accounts: row.accounts,
          costSource,
        };
      });
    } catch (cause) { databaseError(cause); }
  }

  async setExpectedDates(contractId: string, input: ExpectedDatesInput): Promise<void> {
    try {
      const result = await this.pool.query(`update crm.hop_dong set ngay_du_thu = $2::date, ngay_du_chi = $3::date where id = $1::uuid`,
        [contractId, input.expectedIncomeDate, input.expectedExpenseDate]);
      if (!result.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    } catch (cause) { databaseError(cause); }
  }

  /** Dòng tiền thực tế từ sổ thu chi, thu chi nội bộ và thu chi ngân hàng. */
  async cashflow(period: CashflowPeriod, from: string, to: string): Promise<CashflowRow[]> {
    const values: unknown[] = [from || null, to || null];
    try {
      const result = await this.pool.query(`
        with actual_by_account as (
          select date_trunc('${period}', coalesce(l.ngay_giao_dich, l.ngay))::date as p,
            coalesce(nullif(btrim(l.tai_khoan_ngan_hang), ''), nullif(btrim(l.doi_tuong), '')) as from_account,
            nullif(btrim(l.tai_khoan_nhan), '') as to_account,
            ${accountAmounts},
            jsonb_agg(jsonb_build_object(
              'id', l.id, 'date', coalesce(l.ngay_giao_dich, l.ngay),
              'kind', l.loai, 'category', l.khoan_muc, 'content', l.noi_dung_noi_bo, 'amount', l.so_tien_vnd,
              'originalAmount', l.so_tien, 'currency', l.tien_te
            ) order by coalesce(l.ngay_giao_dich, l.ngay), l.id) as entries
          from ke_toan.so_thu_chi l
          where ($1::date is null or coalesce(l.ngay_giao_dich, l.ngay) >= $1::date)
            and ($2::date is null or coalesce(l.ngay_giao_dich, l.ngay) <= $2::date)
          group by 1, 2, 3
        )
        select p::text as period, sum(income) as income, sum(expense) as expense,
          jsonb_agg(jsonb_build_object(
            'fromAccount', from_account, 'toAccount', to_account, 'income', income, 'expense', expense, 'entries', entries
          ) order by from_account, to_account) as accounts
        from actual_by_account group by p order by p`, values);
      return result.rows.map((row) => ({ period: row.period, income: Number(row.income), expense: Number(row.expense), accounts: row.accounts }));
    } catch (cause) { databaseError(cause); }
  }

  async pageStatements(page: PageRequest, candidateFor?: string): Promise<ListPage<StatementRecord>> {
    const result = await queryPage<StatementRow>(this.pool, `${statementSelect} ${candidateFor ? `where l.id is null and exists (
        select 1 from ke_toan.so_thu_chi target where target.id = $1::uuid and target.loai = s.loai
          and (target.phong_ban is null or (s.ma_don_hang is null and s.ma_de_nghi is null))
          and (target.ma_don_hang is null or s.ma_don_hang is null or target.ma_don_hang = s.ma_don_hang)
          and (case when s.tien_te = 'VND' then target.so_tien_vnd = s.so_tien
            else target.tien_te = s.tien_te and target.so_tien = s.so_tien end)
      )` : ""}`, candidateFor ? [candidateFor] : [], page, {
      orderBy: "date desc, id desc", summary: "jsonb_build_object('unmatchedCount', count(*) filter (where ledger_id is null))",
    });
    return { ...result, rows: result.rows.map(toStatement) };
  }

  async listReceivingAccounts(): Promise<string[]> {
    try {
      const result = await this.pool.query<{ name: string }>(`select ten as name from ke_toan.tai_khoan_nhan order by ten`);
      return result.rows.map(row => row.name);
    } catch (cause) { databaseError(cause); }
  }

  /** Đối tượng của đúng loại sổ đang xem (ngân hàng, đối trừ, nội bộ hoặc sổ chính). */
  async listLedgerCounterparties(scope: LedgerScope = {}): Promise<string[]> {
    try {
      const result = await this.pool.query<{ name: string }>(`select distinct l.doi_tuong as name from ke_toan.so_thu_chi l where l.doi_tuong <> '' and ${ledgerScopeCondition(scope)} order by 1`);
      return result.rows.map(row => row.name);
    } catch (cause) { databaseError(cause); }
  }

  async createReceivingAccount(name: string): Promise<string> {
    try {
      await this.pool.query(`insert into ke_toan.tai_khoan_nhan (ten) values ($1) on conflict (ten) do nothing`, [name]);
      return name;
    } catch (cause) { databaseError(cause); }
  }

  async listLedger(): Promise<LedgerRecord[]> {
    try {
      const result = await this.pool.query<LedgerRow>(`${ledgerSelect} order by l.ngay desc, l.tao_luc desc`);
      return result.rows.map(toLedger);
    } catch (cause) { databaseError(cause); }
  }

  async listStatements(): Promise<StatementRecord[]> {
    try {
      const result = await this.pool.query<StatementRow>(`${statementSelect} order by s.ngay desc, s.tao_luc desc`);
      return result.rows.map(toStatement);
    } catch (cause) { databaseError(cause); }
  }

  async pageLedgerOrders(query: string, page: PageRequest): Promise<ListPage<LedgerOrderOption>> {
    const text = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");
    const fold = (column: string) =>
      `lower(translate(regexp_replace(normalize(coalesce(${column}, ''), NFD) collate "C", U&'[\\0300-\\036F]', '', 'g'), 'đĐ', 'dD'))`;
    // Tìm theo mã hợp đồng, khách, sản phẩm, nơi nhận và mã tracking.
    const searchable = ["ma_hien_thi", "ten_khach_hang", "san_pham", "van_chuyen_den", "tracking", "tracking_noi_dia"];
    return queryPage<LedgerOrderOption>(this.pool,
      `select id::text, ma_hien_thi as code, ten_khach_hang as "customerName", san_pham as product, van_chuyen_den as "shipTo",
        tong_gia_tri::float8 as "totalValue", loai_tien as currency, tao_luc,
        ${text ? `${fold("ma_hien_thi")} = $1` : "false"} as exact_code
       from crm.hop_dong ${text ? `where ${searchable.map((column) => `strpos(${fold(column)}, $1) > 0`).join(" or ")}` : ""}`,
      text ? [text] : [], page,
      { orderBy: "exact_code desc, tao_luc desc, id desc" });
  }

  async createStatement(input: CreateStatementInput): Promise<StatementRecord> {
    try {
      if (input.orderCode) {
        const order = await this.pool.query(`select 1 from crm.hop_dong where ma_hien_thi = $1`, [input.orderCode]);
        if (!order.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng");
      }
      const inserted = await this.pool.query<{ id: string }>(
        `insert into ke_toan.sao_ke (ngay, loai, so_tien, doi_tuong, noi_dung, ma_don_hang, tien_te, ty_gia)
         values ($1::date, $2::ke_toan.loai_thu_chi, $3, $4, $5, $6, $7, $8) returning id::text`,
        [input.date, input.kind, input.amount, input.counterparty, input.description || null, input.orderCode || null, input.currency, input.currency === "VND" ? 1 : input.exchangeRate],
      );
      const result = await this.pool.query<StatementRow>(`${statementSelect} where s.id = $1::uuid`, [inserted.rows[0]?.id]);
      return toStatement(result.rows[0]);
    } catch (cause) { databaseError(cause); }
  }

  private async lockStatement(client: pg.PoolClient, id: string, ledger: LedgerRecord) {
    const found = await client.query<{ kind: string; amount: string; currency: string; order_code: string | null; payment_id: string | null }>(
      `select loai::text as kind, so_tien::text as amount, tien_te as currency, ma_don_hang as order_code,
        ma_de_nghi::text as payment_id from ke_toan.sao_ke where id = $1::uuid for update`,
      [id],
    );
    const row = found.rows[0];
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy dòng sao kê");
    if (ledger.department && (row.order_code || row.payment_id)) {
      throw new AppError(409, "RULE", "Khoản nội bộ chỉ đối soát với sao kê chưa gắn hợp đồng hoặc đề nghị thanh toán");
    }
    if (!ledgerMatchesStatement(ledger, { kind: row.kind, currency: row.currency, amount: Number(row.amount), orderCode: row.order_code })) {
      throw new AppError(409, "RULE", "Sao kê không khớp loại, loại tiền, số tiền hoặc đơn hàng");
    }
    const used = await client.query(`select 1 from ke_toan.so_thu_chi where ma_sao_ke = $1::uuid`, [id]);
    if (used.rowCount) throw new AppError(409, "CONFLICT", "Dòng sao kê đã được đối soát");
    if (!row.order_code) {
      await client.query(`update ke_toan.sao_ke set ma_don_hang = $2 where id = $1::uuid`, [id, ledger.orderCode]);
    }
    return { paymentId: row.payment_id, orderCode: row.order_code };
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
      databaseError(cause);
    } finally { client.release(); }
  }

  async createLedger(input: CreateLedgerEntryInput): Promise<LedgerRecord> {
    return this.transaction(async (client) => {
      if (input.orderCode) {
        const order = await client.query(`select 1 from crm.hop_dong where ma_hien_thi = $1`, [input.orderCode]);
        if (!order.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng");
      }
      const inserted = await client.query<{ id: string }>(
        `insert into ke_toan.so_thu_chi
          (ngay, loai, khoan_muc, doi_tuong, ma_don_hang, so_tien, ma_tham_chieu,
           da_doi_soat, ma_de_nghi, ma_sao_ke, tien_te, ty_gia, tai_khoan_nhan, ngay_giao_dich,
           phong_ban, hang_muc_noi_bo, noi_dung_noi_bo, tai_khoan_ngan_hang, anh_bill)
         values ($1::date, $2::ke_toan.loai_thu_chi, $3::ke_toan.khoan_muc_thu_chi,
           $4, $5, $6, $7, false, null, null, $8, $9, $10, $11::date, $12, $13, $14, $15, $16::jsonb) returning id::text`,
        [input.date, input.kind, input.category, input.counterparty, input.orderCode ?? null,
          input.amount, input.reference || null, input.currency, input.currency === "VND" ? 1 : input.exchangeRate,
          input.receivingAccount ?? null, input.transactionDate ?? null, input.department ?? null, input.item ?? null, input.content ?? null, input.bankAccount ?? null, JSON.stringify(input.billImages ?? [])],
      );
      const created = await client.query<LedgerRow>(`${ledgerSelect} where l.id = $1::uuid`, [inserted.rows[0]?.id]);
      return toLedger(created.rows[0]);
    });
  }

  /** Khóa dòng thu chi để sửa/xóa; dòng đã đối soát thì không được đổi. */
  private async lockEditable(client: pg.PoolClient, id: string) {
    const found = await client.query<{ reconciled: boolean; category: string }>(
      `select da_doi_soat as reconciled, khoan_muc::text as category from ke_toan.so_thu_chi where id = $1::uuid for update`, [id],
    );
    if (!found.rows[0]) throw new AppError(404, "NOT_FOUND", "Không tìm thấy dòng thu chi");
    if (found.rows[0].reconciled) throw new AppError(409, "CONFLICT", "Dòng đã đối soát, không thể sửa hoặc xóa");
    return found.rows[0];
  }

  async updateLedger(id: string, input: CreateLedgerEntryInput): Promise<LedgerRecord> {
    return this.transaction(async (client) => {
      const existing = await this.lockEditable(client, id);
      if (isBankLedgerCategory(existing.category) !== isBankLedgerCategory(input.category)
        || isUsInternalLedgerCategory(existing.category) !== isUsInternalLedgerCategory(input.category)) {
        throw new AppError(400, "VALIDATION_ERROR", "Không thể chuyển giao dịch giữa các sổ thu chi");
      }
      if (input.orderCode) {
        const order = await client.query(`select 1 from crm.hop_dong where ma_hien_thi = $1`, [input.orderCode]);
        if (!order.rowCount) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng");
      }
      await client.query(
        `update ke_toan.so_thu_chi
         set ngay = $2::date, loai = $3::ke_toan.loai_thu_chi, khoan_muc = $4::ke_toan.khoan_muc_thu_chi,
             doi_tuong = $5, ma_don_hang = $6, so_tien = $7, ma_tham_chieu = $8, tien_te = $9, ty_gia = $10,
             tai_khoan_nhan = case when $13::boolean then $11 else tai_khoan_nhan end,
             ngay_giao_dich = case when $14::boolean then $12::date else ngay_giao_dich end,
             phong_ban = $15, hang_muc_noi_bo = $16, noi_dung_noi_bo = $17,
             tai_khoan_ngan_hang = case when $19::boolean then $18 else tai_khoan_ngan_hang end,
             anh_bill = case when $21::boolean then $20::jsonb else anh_bill end, cap_nhat_luc = now()
         where id = $1::uuid`,
        [id, input.date, input.kind, input.category, input.counterparty, input.orderCode ?? null,
          input.amount, input.reference || null, input.currency, input.currency === "VND" ? 1 : input.exchangeRate,
          input.receivingAccount ?? null, input.transactionDate ?? null,
          input.receivingAccount !== undefined, input.transactionDate !== undefined,
          input.department ?? null, input.item ?? null, input.content ?? null, input.bankAccount ?? null, input.bankAccount !== undefined,
          JSON.stringify(input.billImages ?? []), input.billImages !== undefined],
      );
      const updated = await client.query<LedgerRow>(`${ledgerSelect} where l.id = $1::uuid`, [id]);
      return toLedger(updated.rows[0]);
    });
  }

  async deleteLedger(id: string): Promise<void> {
    await this.transaction(async (client) => {
      await this.lockEditable(client, id);
      await client.query(`delete from ke_toan.so_thu_chi where id = $1::uuid`, [id]);
    });
  }

  async reconcileLedger(id: string, statementId: string): Promise<LedgerRecord> {
    return this.transaction(async (client) => {
      const found = await client.query<LedgerRow>(
        `${ledgerSelect} where l.id = $1::uuid for update of l`, [id],
      );
      const row = found.rows[0];
      if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy dòng thu chi");
      if (row.reconciled) throw new AppError(409, "CONFLICT", "Dòng này đã đối soát");
      const statement = await this.lockStatement(client, statementId, toLedger(row));
      await client.query(
        `update ke_toan.so_thu_chi
         set ma_sao_ke = $2::uuid, ma_de_nghi = coalesce(ma_de_nghi, $3::uuid),
             ma_don_hang = coalesce(ma_don_hang, $4),
             da_doi_soat = true, cap_nhat_luc = now()
         where id = $1::uuid`,
        [id, statementId, statement.paymentId, statement.orderCode],
      );
      const updated = await client.query<LedgerRow>(`${ledgerSelect} where l.id = $1::uuid`, [id]);
      return toLedger(updated.rows[0]);
    });
  }
}
