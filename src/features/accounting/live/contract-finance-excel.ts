import type { ContractFinanceRow } from "@speego/shared";

export type FinanceExcelGroup = { label: string; contracts: ContractFinanceRow[] };

const sum = (rows: ContractFinanceRow[], key: "totalIncome" | "paidIncome" | "dueIncome" | "totalExpense" | "paidExpense" | "dueExpense") =>
  rows.reduce((total, row) => total + row[key], 0);
const firstDate = (dates: (string | null)[]) => dates.filter((date): date is string => Boolean(date)).sort()[0] ?? "";

/** Báo cáo thu chi theo hợp đồng (đúng bảng đang lọc): mỗi nhóm một dòng, dòng cuối là tổng. */
export async function buildFinanceWorkbook(groups: FinanceExcelGroup[], firstHead: string, withDates: boolean) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Báo cáo thu chi", { views: [{ state: "frozen", ySplit: 1, xSplit: 1 }] });
  const columns: { header: string; width: number; money?: boolean }[] = [
    { header: firstHead, width: 34 },
    { header: "Tổng thu", width: 18, money: true }, { header: "Đã thu", width: 18, money: true }, { header: "Còn phải thu", width: 18, money: true },
    ...(withDates ? [{ header: "Ngày dự thu", width: 14 }] : []),
    { header: "Tổng chi", width: 18, money: true }, { header: "Đã chi", width: 18, money: true }, { header: "Còn phải chi", width: 18, money: true },
    ...(withDates ? [{ header: "Ngày dự chi", width: 14 }] : []),
    { header: "Chênh lệch tổng thu − tổng chi", width: 24, money: true },
  ];
  sheet.columns = columns.map(({ header, width }) => ({ header, width }));
  const line = (label: string, rows: ContractFinanceRow[]) => {
    const totalIncome = sum(rows, "totalIncome");
    const totalExpense = sum(rows, "totalExpense");
    return [
      label,
      totalIncome, sum(rows, "paidIncome"), sum(rows, "dueIncome"),
      ...(withDates ? [firstDate(rows.filter((row) => row.dueIncome > 0).map((row) => row.expectedIncomeDate))] : []),
      totalExpense, sum(rows, "paidExpense"), sum(rows, "dueExpense"),
      ...(withDates ? [firstDate(rows.filter((row) => row.dueExpense > 0).map((row) => row.expectedExpenseDate))] : []),
      totalIncome - totalExpense,
    ];
  };
  for (const group of groups) sheet.addRow(line(group.label, group.contracts));
  const total = sheet.addRow(line("Tổng cộng", groups.flatMap((group) => group.contracts)));
  total.font = { bold: true };
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
  columns.forEach((column, index) => { if (column.money) sheet.getColumn(index + 1).numFmt = "#,##0"; });
  return workbook;
}
