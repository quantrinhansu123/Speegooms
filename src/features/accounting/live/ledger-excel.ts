import { createLedgerEntrySchema, isBankLedgerCategory, ledgerCategoryLabels, ledgerCategories, ledgerAmountVnd, type CreateLedgerEntryInput } from "@speego/shared";
import type { CellValue } from "exceljs";
import { z } from "zod";

export type ExcelLedgerEntry = Omit<CreateLedgerEntryInput, "orderCode" | "reference"> & {
  id: string; orderCode?: string | null; reference?: string | null; reconciled: boolean;
};
export type LedgerImportRow = { row: number; id: string; input: CreateLedgerEntryInput };
export const ledgerExcelLimit = 1000;
const columns = [
  ["id", "Mã dòng", 38], ["date", "Ngày", 15], ["kind", "Loại", 12],
  ["category", "Khoản mục", 26], ["counterparty", "Đối tượng", 32],
  ["orderCode", "Đơn hàng", 24], ["amount", "Số tiền", 20], ["currency", "Tiền tệ", 12],
  ["exchangeRate", "Tỷ giá", 18], ["reference", "Tham chiếu", 28],
] as const;
const optionalColumns = [
  ["receivingAccount", "Tài khoản nhận", 45], ["transactionDate", "Ngày giao dịch", 18],
  ["department", "Phòng ban", 22], ["item", "Hạng mục nội bộ", 28], ["content", "Nội dung nội bộ", 40],
] as const;
const bankAccountColumn = ["bankAccount", "Tài khoản đi", 38] as const;
const bankColumns = [
  ["date", "Ngày ghi sổ", 15], columns[2], optionalColumns[2],
  ["item", "Hạng mục", 28], ["content", "Nội dung", 40], columns[6], columns[4],
  bankAccountColumn, ["receivingAccount", "Tài khoản đến", 38],
  columns[0], optionalColumns[1], columns[7], columns[8], columns[9], ["amountVnd", "Thành tiền VND", 22], ["reconciled", "Đối soát", 22],
] as const;
const bankRequired = ["date", "kind", "department", "item", "content", "counterparty", "amount"];

export async function buildLedgerWorkbook(entries: ExcelLedgerEntry[] = [], bank = false) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Thu chi");
  sheet.columns = (bank ? bankColumns : [
    columns[0], columns[1], optionalColumns[1], ...columns.slice(2),
    ["amountVnd", "Thành tiền VND", 22] as const,
    ["reconciled", "Đối soát", 22] as const,
    optionalColumns[0], ...optionalColumns.slice(2),
  ]).map(([key, header, width]) => ({ key, header, width }));
  for (const entry of entries) sheet.addRow({ ...entry,
    kind: entry.kind === "THU" ? "Thu" : "Chi", category: ledgerCategoryLabels[entry.category],
    amountVnd: ledgerAmountVnd(entry), reconciled: entry.reconciled ? "Đã đối soát" : "Chờ đối soát" });
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
  sheet.getColumn("amount").numFmt = "#,##0.00";
  sheet.getColumn("exchangeRate").numFmt = "#,##0.######";
  sheet.getColumn("amountVnd").numFmt = "#,##0.00";
  if (bank) {
    sheet.getColumn("bankAccount").numFmt = "@";
    sheet.getColumn("receivingAccount").numFmt = "@";
  }
  const instructions = workbook.addWorksheet("Hướng dẫn");
  instructions.getColumn(1).width = 120;
  (bank ? [
    "Điền dữ liệu vào sheet Thu chi. Ngày ghi sổ: YYYY-MM-DD hoặc ô ngày Excel. Loại: Thu hoặc Chi.",
    "Điền Phòng ban, Hạng mục, Nội dung, Đối tượng và Số tiền. Tiền tệ để trống mặc định VND; ngoại tệ cần tỷ giá.",
    "Nhập riêng Tài khoản đi và Tài khoản đến. Tài khoản đến mới sẽ được thêm vào danh sách tài khoản nhận.",
    "File mẫu cũ có thể dùng Tài khoản ngân hàng cho Tài khoản đi và Tài khoản cho Tài khoản đến. Khi cập nhật, file thiếu cột Tài khoản đi sẽ giữ giá trị đã lưu.",
    "Mã dòng trống để thêm mới. Dùng mã từ file xuất của sổ ngân hàng để cập nhật. Đối soát và Thành tiền VND chỉ để xem.",
    `Mỗi lần nhập tối đa ${ledgerExcelLimit} dòng và 10 MB. Kiểm tra bản xem trước trước khi lưu.`,
  ] : [
    "Điền dữ liệu vào sheet Thu chi; giữ nguyên hàng tiêu đề. Ngày: YYYY-MM-DD hoặc ô ngày Excel.",
    "Mã dòng trống: thêm mới. Giữ Mã dòng từ file xuất: cập nhật khoản cũ. Không tự sửa hoặc sao chép mã này.",
    "Loại: Thu hoặc Chi. Khoản mục: " + ledgerCategories.filter((category) => !isBankLedgerCategory(category)).map((category) => ledgerCategoryLabels[category]).join(", ") + ".",
    "Số tiền là số dương; tiền tệ: VND, USD, AUD, EUR, GBP, CAD, SGD, CNY, JPY. Tỷ giá quy đổi VND bắt buộc với ngoại tệ; VND dùng 1.",
    "Đơn hàng và tham chiếu có thể để trống. Nếu điền đơn hàng, dùng mã có trên hệ thống.",
    "Ngày là ngày ghi sổ. Ngày giao dịch là ngày thực tế, nhập riêng (YYYY-MM-DD hoặc ô ngày Excel); có thể để trống.",
    "Tài khoản nhận: nhập ngân hàng, số tài khoản và chủ tài khoản. Dùng đúng tên đã lưu; tên mới được thêm vào danh sách dùng chung khi xác nhận import.",
    "File cũ thiếu cột Tài khoản nhận hoặc Ngày giao dịch vẫn nhập được và giữ nguyên trường đó khi cập nhật. Có cột nhưng ô trống sẽ xóa giá trị trường đó.",
    "Dòng Thu nội bộ hoặc Chi nội bộ cần Phòng ban, Hạng mục nội bộ và Nội dung nội bộ. Để trống Đơn hàng của các dòng này.",
    "Thành tiền VND và Đối soát chỉ để xem. Không nhập trạng thái đối soát từ Excel; dòng đã đối soát không được sửa.",
    `Mỗi lần nhập tối đa ${ledgerExcelLimit} dòng, file .xlsx tối đa 10 MB. Kiểm tra bản xem trước rồi xác nhận nhập.`,
    "Dòng lỗi không được lưu; các dòng khác vẫn được lưu. Chỉ sửa và nhập lại các dòng lỗi để tránh thêm trùng dòng mới.",
  ]).forEach((line) => instructions.addRow([line]));
  return workbook;
}

function text(value: CellValue): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value).trim();
  throw new Error("Chỉ nhận giá trị, không nhận công thức, liên kết hoặc lỗi ô Excel");
}
function number(value: CellValue): number {
  const raw = text(value);
  return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN;
}

export async function readLedgerWorkbook(buffer: ArrayBuffer, bank = false) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer); }
  catch { throw new Error("Không đọc được file .xlsx. Hãy lưu lại bằng Excel và thử lại."); }
  const sheet = workbook.getWorksheet("Thu chi");
  if (!sheet) throw new Error("Thiếu sheet Thu chi. Hãy dùng file mẫu hoặc file xuất từ hệ thống.");
  if (sheet.rowCount > ledgerExcelLimit + 1) throw new Error(`Tối đa ${ledgerExcelLimit} dòng mỗi lần nhập.`);
  const positionOf = (key: string, header: string, required: boolean) => {
    const bankHeader = bank ? bankColumns.find(([column]) => column === key)?.[1] : undefined;
    if (bank && !bankHeader) return undefined;
    const legacyBankHeader = bank ? (key === "bankAccount" ? "Tài khoản ngân hàng" : key === "receivingAccount" ? "Tài khoản" : undefined) : undefined;
    const matches: number[] = [];
    sheet.getRow(1).eachCell((cell, col) => {
      const name = text(cell.value);
      if (name === header || name === bankHeader || name === legacyBankHeader) matches.push(col);
    });
    if (required && matches.length !== 1) throw new Error(`Thiếu hoặc trùng cột ${bankHeader ?? header}. Hãy dùng file mẫu.`);
    if (matches.length > 1) throw new Error(`Trùng cột ${bankHeader ?? header}. Hãy dùng file mẫu.`);
    return matches[0];
  };
  const positions = columns.map(([key, header]) => positionOf(key, header, !bank || bankRequired.includes(key)));
  const extraColumns = bank ? [...optionalColumns, bankAccountColumn] : optionalColumns;
  const optionalPositions = extraColumns.map(([key, header]) => positionOf(key, header, bank && bankRequired.includes(key)));
  const presentPositions = [...positions, ...optionalPositions].filter((col) => col !== undefined);
  const rows: LedgerImportRow[] = [];
  const errors: string[] = [];
  const ids = new Set<string>();
  sheet.eachRow((row, index) => {
    if (index === 1 || presentPositions.every((col) => row.getCell(col).value == null || row.getCell(col).value === "")) return;
    try {
      const cells = positions.map((col) => col === undefined ? null : row.getCell(col).value);
      const id = text(cells[0]).toLowerCase();
      if (id && !z.uuid().safeParse(id).success) throw new Error("Mã dòng không hợp lệ");
      if (id && ids.has(id)) throw new Error("Mã dòng trùng trong file");
      if (id) ids.add(id);
      const kind = text(cells[2]).toLocaleUpperCase("vi-VN");
      const categoryText = text(cells[3]);
      const category = bank ? `${kind}_NGAN_HANG` : ledgerCategories.find((key) => key === categoryText || ledgerCategoryLabels[key] === categoryText);
      if (!bank && category && isBankLedgerCategory(category)) throw new Error("Import giao dịch ngân hàng trong tab Thu chi ngân hàng.");
      const extra: Record<string, unknown> = {};
      optionalPositions.forEach((col, position) => {
        if (col === undefined) return;
        const value = row.getCell(col).value;
        const key = extraColumns[position][0];
        extra[key] = key === "transactionDate" && value instanceof Date ? value.toISOString().slice(0, 10) : text(value) || null;
      });
      const parsed = createLedgerEntrySchema.safeParse({
        ...extra,
        date: cells[1] instanceof Date ? cells[1].toISOString().slice(0, 10) : text(cells[1]),
        kind, category, counterparty: text(cells[4]), orderCode: text(cells[5]), amount: number(cells[6]),
        currency: text(cells[7]).toUpperCase() || "VND",
        exchangeRate: text(cells[8]) ? number(cells[8]) : null, reference: text(cells[9]),
      });
      if (!parsed.success) throw new Error(parsed.error.issues.map((issue) => `${[...columns, ...extraColumns].find(([key]) => key === issue.path[0])?.[1] ?? "Dữ liệu"}: ${issue.message}`).join("; "));
      rows.push({ row: index, id, input: parsed.data });
    } catch (cause) { errors.push(`Dòng ${index}: ${cause instanceof Error ? cause.message : "Dữ liệu không hợp lệ"}`); }
  });
  if (!rows.length && !errors.length) throw new Error("File chưa có dữ liệu thu chi.");
  return { rows, errors };
}

export function unchangedLedgerRow(input: CreateLedgerEntryInput, entry: ExcelLedgerEntry): boolean {
  return [...columns, ...optionalColumns, bankAccountColumn].filter(([key]) => key !== "id").every(([key]) => {
    if ((key === "receivingAccount" || key === "transactionDate" || key === "bankAccount") && input[key] === undefined) return true;
    if (key === "exchangeRate" && input.currency === "VND") return true;
    return (input[key as keyof CreateLedgerEntryInput] || "") === (entry[key as keyof ExcelLedgerEntry] || "");
  });
}
