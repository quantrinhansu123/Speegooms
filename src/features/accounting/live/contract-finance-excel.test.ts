import assert from "node:assert/strict";
import test from "node:test";
import type { ContractFinanceRow } from "@speego/shared";
import { buildFinanceWorkbook } from "./contract-finance-excel";

const row = (over: Partial<ContractFinanceRow>) => ({ totalIncome: 100, paidIncome: 60, dueIncome: 40, totalExpense: 30, paidExpense: 10, dueExpense: 20,
  expectedIncomeDate: "2026-12-30", expectedExpenseDate: null, ...over }) as ContractFinanceRow;

test("finance workbook has one line per group and a total row", async () => {
  const workbook = await buildFinanceWorkbook([{ label: "A", contracts: [row({}), row({})] }, { label: "B", contracts: [row({})] }], "Tên khách hàng", true);
  const sheet = workbook.getWorksheet("Báo cáo thu chi")!;
  assert.equal(sheet.rowCount, 4);
  const values = (sheet.getRow(2).values as unknown[]).slice(1);
  assert.deepEqual(values.slice(0, 5), ["A", 200, 120, 80, "2026-12-30"]);
  assert.equal(values[values.length - 1], 140);
  assert.equal(sheet.getRow(4).getCell(1).value, "Tổng cộng");
  assert.equal(sheet.getRow(4).getCell(2).value, 300);
});
