import assert from "node:assert/strict";
import { test } from "node:test";
import pg from "pg";
import { config } from "dotenv";
import { createLedgerEntrySchema, createStatementSchema } from "@speego/shared";
import { PostgresLedgerRepository } from "./ledger.repository";

test("Postgres ledger currency roundtrip, reconciliation and locking (rolled back)", { skip: process.env.LEDGER_DB_TEST !== "1" }, async () => {
  config({ path: new URL("../../../.env", import.meta.url), quiet: true });
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : false });
  await client.connect();
  await client.query("begin");
  // Keep repository transactions inside the test's rollback boundary.
  const query = (sql: string, values?: unknown[]) => client.query(
    sql === "begin" ? "savepoint ledger_test" : sql === "commit" ? "release savepoint ledger_test" : sql === "rollback" ? "rollback to savepoint ledger_test" : sql,
    values,
  );
  const repository = new PostgresLedgerRepository({ query, connect: async () => ({ query, release() {} }) } as unknown as pg.Pool);
  try {
    const account = await repository.createReceivingAccount("Test Bank · 000123 · rollback");
    assert.equal(await repository.createReceivingAccount(account), account);
    assert.ok((await repository.listReceivingAccounts()).includes(account));
    const { rows: orders } = await repository.pageLedgerOrders("", { page: 1, pageSize: 20 });
    const input = createLedgerEntrySchema.parse({ date: "2026-11-11", kind: "THU", category: "THU_KHACH", counterparty: "Currency test rollback", amount: 100, currency: "USD", exchangeRate: 25500, orderCode: orders[0]?.code });
    const entry = await repository.createLedger({ ...input, receivingAccount: account, transactionDate: "2026-10-30" });
    assert.equal(entry.date, input.date);
    assert.equal(entry.transactionDate, "2026-10-30");
    assert.equal(entry.receivingAccount, account);
    assert.equal(entry.amountVnd, 2550000);
    assert.equal(entry.currency, "USD");
    if (orders[0]) assert.equal(entry.customerName, orders[0].customerName);
    const updated = await repository.updateLedger(entry.id, { ...input, exchangeRate: 26000 });
    assert.equal(updated.transactionDate, "2026-10-30");
    assert.equal(updated.receivingAccount, account);
    const cleared = await repository.updateLedger(entry.id, { ...input, exchangeRate: 26000, receivingAccount: null, transactionDate: null });
    assert.equal(cleared.transactionDate, null);
    assert.equal(cleared.receivingAccount, null);
    await assert.rejects(repository.createLedger({ ...input, receivingAccount: "missing-account" }));
    assert.equal(updated.amountVnd, 2600000);
    assert.equal((await repository.listLedger()).find(row => row.id === entry.id)?.exchangeRate, 26000);
    const wrong = await repository.createStatement(createStatementSchema.parse({ ...input, currency: "EUR", exchangeRate: 26000 }));
    await assert.rejects(repository.reconcileLedger(entry.id, wrong.id));
    const statement = await repository.createStatement(createStatementSchema.parse({ ...input, amount: 2600000, currency: "VND", exchangeRate: 1 }));
    const reconciled = await repository.reconcileLedger(entry.id, statement.id);
    assert.equal(reconciled.reconciled, true);
    assert.equal((await repository.listStatements()).find(row => row.id === statement.id)?.ledgerId, entry.id);
    await assert.rejects(repository.updateLedger(entry.id, input));
    await assert.rejects(repository.deleteLedger(entry.id));
    const removable = await repository.createLedger(input);
    await repository.deleteLedger(removable.id);
    assert.equal((await repository.listLedger()).some(row => row.id === removable.id), false);
    const cashflowEntry = (await repository.cashflow("day", input.date, input.date))
      .flatMap(row => row.accounts.flatMap(account => account.entries)).find(row => row.id === entry.id);
    assert.deepEqual([cashflowEntry?.currency, cashflowEntry?.originalAmount, cashflowEntry?.amount], ["USD", 100, 2600000]);

    await client.query(`insert into crm.hop_dong (ma_hien_thi, ten_khach_hang, tao_luc)
      select 'HD-ACC-FIXTURE-' || n, case when n <= 2 then 'Đặng Minh Test' else 'Other customer' end,
        case when n <= 2 then '2001-01-01'::timestamptz else now() end
      from generate_series(1, 503) n`);
    const matching = await repository.pageLedgerOrders("dang minh test", { page: 1, pageSize: 1 });
    assert.equal(matching.pagination.total, 2);
    const next = await repository.pageLedgerOrders("dang minh test", { page: 2, pageSize: 1 });
    assert.notEqual(matching.rows[0].code, next.rows[0].code);
    assert.equal((await repository.pageLedgerOrders(matching.rows[0].code, { page: 1, pageSize: 1 })).rows[0].id, matching.rows[0].id);

    const base = { date: "2099-11-01", transactionDate: "2099-10-31", counterparty: "Ledger report fixture",
      currency: "VND", exchangeRate: 1, receivingAccount: account };
    await repository.createLedger(createLedgerEntrySchema.parse({ ...base, kind: "THU", category: "THU_KHACH", orderCode: matching.rows[0].code, amount: 900 }));
    await repository.createLedger(createLedgerEntrySchema.parse({ ...base, kind: "CHI", category: "CHI_XUONG", orderCode: next.rows[0].code, amount: 500 }));
    const internalInput = createLedgerEntrySchema.parse({ ...base, kind: "CHI", category: "CHI_NOI_BO", amount: 150,
      department: "ke-toan", item: "Lương", content: "Chi lương kỳ 10" });
    const internal = await repository.createLedger(internalInput);
    const edited = await repository.updateLedger(internal.id, { ...internalInput, content: "Chi lương" });
    assert.equal(edited.content, "Chi lương");
    const internalIncome = await repository.createLedger(createLedgerEntrySchema.parse({ ...base, kind: "THU", category: "THU_NOI_BO", amount: 200,
      receivingAccount: null, transactionDate: null, department: "ke-toan", item: "Hoàn ứng", content: "Tiền thừa" }));
    const internalStatement = await repository.createStatement(createStatementSchema.parse(internalInput));
    const orderStatement = await repository.createStatement(createStatementSchema.parse({ ...internalInput, orderCode: matching.rows[0].code }));
    const page = { page: 1, pageSize: 20 };
    assert.deepEqual((await repository.pageStatements(page, internal.id)).rows.map(row => row.id), [internalStatement.id]);
    await assert.rejects(repository.reconcileLedger(internal.id, orderStatement.id), /Khoản nội bộ/);
    assert.equal((await repository.reconcileLedger(internal.id, internalStatement.id)).reconciled, true);

    const search = { q: "Ledger report fixture", from: "", to: "", kind: "", category: "", dateField: "transaction", counterparty: "" };
    const { rows: report } = await repository.pageLedgerReport(search, "month-customer", page);
    assert.equal(report.length, 1);
    const customer = report.find(row => row.customerName === "Đặng Minh Test");
    assert.ok(customer?.customerKey);
    assert.equal(customer.month, "2099-10");
    assert.equal(customer.entryCount, 2);
    assert.equal(Number(customer.income), 900);
    assert.equal(Number(customer.expense), 500);
    assert.equal(Number(customer.balance), 400);
    const { rows: internalReport } = await repository.pageLedgerReport({ ...search, internal: true }, "month-customer", page);
    assert.deepEqual(internalReport.map(row => [row.customerKey, row.month]), [["unassigned", "2099-10"], ["unassigned", null]]);
    const drilldown = await repository.pageLedger({ ...search, reportMonth: customer.month, customerKey: customer.customerKey }, page);
    assert.equal(drilldown.pagination.total, 2);
    assert.equal(Number(drilldown.pagination.summary.chi), 500);
    const missing = await repository.pageLedger({ ...search, receivingAccount: "missing", reportMonth: "missing", internal: true }, page);
    assert.deepEqual(missing.rows.map(row => row.id), [internalIncome.id]);
    const accountReport = await repository.pageLedgerReport({ ...search, receivingAccount: `name:${account}` }, "month", page);
    assert.equal(accountReport.rows.length, 1);
    assert.equal(Number(accountReport.rows[0].balance), 400);

    const contractCode = matching.rows[0].code;
    await repository.createLedger(createLedgerEntrySchema.parse({ ...base, kind: "THU", category: "THU_KHACH", orderCode: contractCode, amount: 100 }));
    await repository.createLedger(createLedgerEntrySchema.parse({ ...base, kind: "CHI", category: "CHI_XUONG", orderCode: contractCode, receivingAccount: null, amount: 75 }));
    const [cashflow] = await repository.cashflow("month", "2099-10-31", "2099-10-31");
    assert.equal(cashflow.income, 1000);
    assert.equal(cashflow.expense, 725);
    assert.deepEqual(cashflow.accounts.map(({ fromAccount, toAccount, income, expense }) => ({ fromAccount, toAccount, income, expense })), [
      { fromAccount: base.counterparty, toAccount: account, income: 1000, expense: 650 },
      { fromAccount: base.counterparty, toAccount: null, income: 0, expense: 75 },
    ]);
    assert.deepEqual(cashflow.accounts[0].entries.map(({ amount }) => amount).sort((a, b) => a - b), [100, 150, 500, 900]);
    assert.equal(cashflow.accounts[0].entries.find((entry) => entry.id === internal.id)?.category, "CHI_NOI_BO");
    const [nextDayCashflow] = await repository.cashflow("day", "2099-11-01", "2099-11-01");
    assert.equal(nextDayCashflow.income, 200);
    assert.equal(nextDayCashflow.expense, 0);
    assert.deepEqual(nextDayCashflow.accounts[0].entries, [
      { id: internalIncome.id, date: "2099-11-01", kind: "THU", category: "THU_NOI_BO", content: "Tiền thừa", amount: 200, originalAmount: 200, currency: "VND" },
    ]);
    const bankInput = createLedgerEntrySchema.parse({ ...internalInput, category: "CHI_NGAN_HANG" });
    const bankEntry = await repository.createLedger({ ...bankInput, bankAccount: "Test Ledger Account 000123" });
    assert.equal(bankEntry.bankAccount, "Test Ledger Account 000123");
    assert.equal(bankEntry.receivingAccount, account);
    const [bankCashflow] = await repository.cashflow("day", "2099-10-31", "2099-10-31");
    const bankAccounts = bankCashflow.accounts.find((row) => row.fromAccount === bankEntry.bankAccount && row.toAccount === account);
    assert.equal(bankCashflow.expense, 875);
    assert.equal(bankAccounts?.expense, 150);
    assert.equal(bankAccounts?.entries.find((row) => row.id === bankEntry.id)?.category, "CHI_NGAN_HANG");
    assert.equal((await repository.pageLedger({ ...search, bank: true, q: "Test Ledger Account 000123" }, page)).rows[0]?.bankAccount, bankEntry.bankAccount);
    assert.equal((await repository.updateLedger(bankEntry.id, bankInput)).bankAccount, bankEntry.bankAccount);
    assert.equal((await repository.updateLedger(bankEntry.id, { ...bankInput, bankAccount: null })).bankAccount, null);
    assert.deepEqual((await repository.pageLedger({ ...search, bank: true }, page)).rows.map((row) => row.id), [bankEntry.id]);
    assert.ok(!(await repository.pageLedger({ ...search, internal: true }, page)).rows.some((row) => row.id === bankEntry.id));
    assert.ok(!(await repository.pageLedger(search, page)).rows.some((row) => row.id === bankEntry.id));
    await assert.rejects(repository.updateLedger(bankEntry.id, internalInput), /Không thể chuyển giao dịch/);
    const [legacyBankCashflow] = await repository.cashflow("month", "2099-10-31", "2099-10-31");
    assert.equal(legacyBankCashflow.expense, 875);
    assert.equal(legacyBankCashflow.accounts.find((row) => row.fromAccount === base.counterparty && row.toAccount === account)?.expense, 800);

    const [contract] = await repository.listContractFinance(contractCode, "2001-01-01", "2001-01-31");
    assert.equal(contract.code, contractCode);
    assert.equal(contract.paidIncome, 1000);
    assert.equal(contract.paidExpense, 75);
    assert.deepEqual(contract.accounts, [
      { fromAccount: base.counterparty, toAccount: account, income: 1000, expense: 0 },
      { fromAccount: base.counterparty, toAccount: null, income: 0, expense: 75 },
    ]);

    const usInput = createLedgerEntrySchema.parse({ ...internalInput, category: "CHI_NOI_BO_US",
      counterparty: "Ledger report fixture US", transactionDate: "2099-11-02", amount: 10, currency: "USD", exchangeRate: 25000 });
    const usEntry = await repository.createLedger(usInput);
    const usIncome = await repository.updateLedger(usEntry.id, { ...usInput, kind: "THU", category: "THU_NOI_BO_US", amount: 20 });
    assert.equal(usIncome.amountVnd, 500000);
    await assert.rejects(repository.updateLedger(usIncome.id, internalInput), /Không thể chuyển giao dịch/);
    const usPage = await repository.pageLedger({ ...search, internalUs: true }, page);
    assert.deepEqual(usPage.rows.map(row => row.id), [usIncome.id]);
    assert.equal(Number(usPage.pagination.summary.thu), 500000);
    assert.ok(!(await repository.pageLedger({ ...search, internal: true }, page)).rows.some(row => row.id === usIncome.id));
    assert.ok(!(await repository.pageLedger(search, page)).rows.some(row => row.id === usIncome.id));
    assert.deepEqual(await repository.listLedgerCounterparties({ internalUs: true }), [usInput.counterparty]);
    assert.ok(!(await repository.listLedgerCounterparties({ internal: true })).includes(usInput.counterparty));
    const [usCashflow] = await repository.cashflow("day", "2099-11-02", "2099-11-02");
    assert.equal(usCashflow.income, 500000);
    assert.equal(usCashflow.accounts[0].entries[0].originalAmount, 20);
    assert.equal(usCashflow.accounts[0].entries[0].currency, "USD");

    await repository.createLedger({ ...usInput, transactionDate: "2099-11-03", amount: 10.25 });
    await repository.createLedger({ ...usInput, transactionDate: "2099-11-03", amount: 15, currency: "CNY", exchangeRate: 3500 });
    const usTotals = await repository.pageLedger({ ...search, internalUs: true }, { page: 1, pageSize: 1 });
    assert.equal(usTotals.rows.length, 1);
    assert.equal(usTotals.pagination.total, 3);
    assert.deepEqual(usTotals.pagination.summary.incomeByCurrency, { USD: 20 });
    assert.deepEqual(usTotals.pagination.summary.expenseByCurrency, { USD: 10.25, CNY: 15 });
    const filteredTotals = await repository.pageLedger({ ...search, internalUs: true, to: "2099-11-02" }, page);
    assert.deepEqual(filteredTotals.pagination.summary.expenseByCurrency, {});

    const offsetExpense = await repository.createLedger(createLedgerEntrySchema.parse({
      ...internalInput, category: "CHI_DOI_TRU", transactionDate: "2099-11-02", amount: 150,
    }));
    const offsetIncome = await repository.createLedger(createLedgerEntrySchema.parse({
      ...internalInput, kind: "THU", category: "THU_DOI_TRU", transactionDate: "2099-11-02", amount: 200,
    }));
    const [cashflowWithOffsets] = await repository.cashflow("day", "2099-11-02", "2099-11-02");
    assert.equal(cashflowWithOffsets.income, 500200);
    assert.equal(cashflowWithOffsets.expense, 150);
    const offsetAccount = cashflowWithOffsets.accounts.find(row => row.fromAccount === base.counterparty && row.toAccount === account);
    assert.equal(offsetAccount?.income, 200);
    assert.equal(offsetAccount?.expense, 150);
    assert.deepEqual(
      offsetAccount?.entries.map(({ id, category }) => [id, category]).sort(),
      [[offsetExpense.id, "CHI_DOI_TRU"], [offsetIncome.id, "THU_DOI_TRU"]].sort(),
    );
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
