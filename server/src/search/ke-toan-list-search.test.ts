import assert from "node:assert/strict";
import test from "node:test";
import {
  createInternalExpenseSchema,
  createPaymentRequestSchema,
  createPayrollSchema,
  createUsTransferSchema,
  confirmUsTransferSchema,
  payrollNet,
} from "@speego/shared";
import { can } from "../config/permissions";
import { messageSearch } from "./crm-list-search";
import { expenseSearch, ledgerSearch, paymentSearch, payrollSearch } from "./ke-toan-list-search";

const emptyPayment = { q: "", from: "", to: "", status: "", payeeKind: "", purpose: "" };

test("xác nhận chuyển tiền Mỹ hỗ trợ bill HTTPS hoặc xác nhận không có bill", () => {
  assert.deepEqual(confirmUsTransferSchema.parse({}), { billImages: [] });
  const url = "https://example.com/bill.jpg";
  assert.deepEqual(confirmUsTransferSchema.parse({ billImages: [url] }), { billImages: [url] });
  assert.equal(confirmUsTransferSchema.safeParse({ billImages: ["javascript:alert(1)"] }).success, false);
  assert.equal(confirmUsTransferSchema.safeParse({ billImages: Array(11).fill(url) }).success, false);
});

test("đề nghị chuyển tiền Mỹ hỗ trợ cả đối tác và xưởng, giữ số tài khoản và kiểm tra số tiền", () => {
  const transfer = { name: " Người nhận ", accountNumber: "001234", bankName: "Ngân hàng", amount: 125.47, content: "Thanh toán" };
  for (const kind of ["DOI_TAC_VAN_CHUYEN", "NHA_CUNG_CAP"]) {
    const parsed = createUsTransferSchema.parse({ ...transfer, kind });
    assert.equal(parsed.name, "Người nhận");
    assert.equal(parsed.accountNumber, "001234");
    assert.equal(parsed.currency, "USD");
    assert.equal(parsed.transferFee, 0);
  }
  const valid = { ...transfer, kind: "NHA_CUNG_CAP" };
  for (const invalid of [{ amount: 0 }, { amount: 0.001 }, { transferFee: -1 }, { bankName: "" }, { accountNumber: "" }, { content: " " }, { kind: "NHAN_VIEN" }]) {
    assert.equal(createUsTransferSchema.safeParse({ ...valid, ...invalid }).success, false);
  }
});

test("tìm đề nghị thanh toán theo nội dung thanh toán và các trường liên quan", () => {
  const compiled = paymentSearch({ ...emptyPayment, q: "cọc" }).build();
  for (const column of ["d.noi_dung_thanh_toan", "d.ma_hien_thi", "d.ma_don_hang", "d.nguoi_nhan", "d.ma_tham_chieu", "d.ten_khach_hang"]) {
    assert.match(compiled.sql, new RegExp(`${column.replace(".", "\\.")} ilike \\$1`));
  }
  assert.deepEqual(compiled.values, ["%cọc%"]);
});

test("đề nghị thanh toán lọc trạng thái, đối tượng, mục đích và ngày nhập", () => {
  const compiled = paymentSearch({ ...emptyPayment, status: "DA_CHI", payeeKind: "NHA_CUNG_CAP", purpose: "KHAC", from: "2026-10-01", to: "2026-10-31" }).build();
  assert.match(compiled.sql, /d\.trang_thai::text = /);
  assert.match(compiled.sql, /d\.doi_tuong_nhan::text = /);
  assert.match(compiled.sql, /d\.muc_dich::text = /);
  assert.deepEqual(compiled.values, ["2026-10-01", "2026-10-31", "DA_CHI", "NHA_CUNG_CAP", "KHAC"]);
});

test("không có bộ lọc thì không thêm điều kiện", () => {
  assert.equal(paymentSearch(emptyPayment).build().sql, "");
  assert.equal(payrollSearch({ q: "", from: "", to: "", department: "" }).build().sql, "");
  assert.equal(expenseSearch({ q: "", from: "", to: "", department: "", status: "" }).build().sql, "");
});

test("lương lọc theo kỳ và phòng ban, chi phí lọc theo ngày chi và trạng thái", () => {
  const payroll = payrollSearch({ q: "an", from: "2026-10-01", to: "2026-10-01", department: "Kế toán" }).build();
  assert.match(payroll.sql, /l\.ky >= \$2::date/);
  assert.match(payroll.sql, /l\.phong_ban = /);
  const expense = expenseSearch({ q: "", from: "", to: "2026-10-31", department: "", status: "CHO_DUYET" }).build();
  assert.match(expense.sql, /c\.ngay_chi <= \$1::date/);
  assert.deepEqual(expense.values, ["2026-10-31", "CHO_DUYET"]);
});

const validPayment = {
  orderCode: "HD-0001",
  payeeKind: "NHA_CUNG_CAP",
  purpose: "DAT_COC_XUONG",
  payeeName: "Xưởng ABC",
  accountNumber: "0123456789",
  bankName: "Vietcombank",
  content: "Đặt cọc đợt 1",
  amount: 5_000_000,
};

test("đề nghị thanh toán bắt buộc có nội dung thanh toán và số tiền dương", () => {
  assert.equal(createPaymentRequestSchema.safeParse(validPayment).success, true);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, content: "   " }).success, false);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, amount: 0 }).success, false);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, payeeKind: "KHAC" }).success, false);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, payeeKind: "NHAN_VIEN" }).success, false);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, payeeKind: "NHAN_VIEN", payeeCode: "u-hr" }).success, true);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, references: [{ source: "Shopee", code: "SP-123" }] }).success, true);
  assert.equal(createPaymentRequestSchema.safeParse({ ...validPayment, references: [{ source: "Shopee", code: "" }] }).success, false);
  const parsed = createPaymentRequestSchema.parse({ ...validPayment, content: "  Cọc  " });
  assert.equal(parsed.content, "Cọc");
  assert.equal(parsed.currency, "VND");
});

test("lương: khấu trừ không vượt lương cộng phụ cấp, thực nhận khớp công thức DB", () => {
  const base = { period: "2026-10", employeeCode: "NV01", fullName: "An", department: "Kế toán", baseSalary: 10_000_000 };
  assert.equal(createPayrollSchema.safeParse({ ...base, allowance: 500_000, insuranceDeduction: 1_050_000 }).success, true);
  assert.equal(createPayrollSchema.safeParse({ ...base, insuranceDeduction: 10_000_001 }).success, false);
  assert.equal(createPayrollSchema.safeParse({ ...base, period: "2026-13" }).success, false);
  assert.equal(payrollNet({ baseSalary: 10_000_000, allowance: 500_000, insuranceDeduction: 1_050_000 }), 9_450_000);
});

test("chi phí nội bộ cần ngày, hạng mục, nội dung và số tiền dương", () => {
  const ok = { spentOn: "2026-10-05", department: "hcns", category: "Văn phòng phẩm", content: "Giấy A4", amount: 200_000 };
  assert.equal(createInternalExpenseSchema.safeParse(ok).success, true);
  assert.equal(createInternalExpenseSchema.safeParse({ ...ok, amount: -1 }).success, false);
  assert.equal(createInternalExpenseSchema.safeParse({ ...ok, spentOn: "05/10/2026" }).success, false);
});

test("quyền kế toán: Kế toán và Vận hành nhập đề nghị, chỉ Kế toán nhập lương và chi phí", () => {
  assert.equal(can("ke-toan", "payment.create"), true);
  assert.equal(can("van-hanh", "payment.create"), true);
  assert.equal(can("marketing", "payment.create"), false);
  assert.equal(can("ke-toan", "payroll.write"), true);
  assert.equal(can("van-hanh", "payroll.write"), false);
  assert.equal(can("van-hanh", "payroll.read"), false);
  assert.equal(can("ke-toan", "expense.write"), true);
  assert.equal(can("sale-vn", "expense.read"), false);
});

test("sổ thu chi: lọc theo ngày giao dịch và đối tượng khớp chính xác", () => {
  const base = { q: "", from: "2026-11-01", to: "2026-11-30", kind: "", category: "", dateField: "", counterparty: "" };
  assert.match(ledgerSearch(base).build().sql, /l\.ngay >= /);
  const tx = ledgerSearch({ ...base, dateField: "transaction", counterparty: "Lưu Hương" }).build();
  assert.match(tx.sql, /l\.ngay_giao_dich >= /);
  assert.match(tx.sql, /lower\(l\.doi_tuong\) = /);
  assert.deepEqual(tx.values.at(-1), ["lưu hương"]);
  const many = ledgerSearch({ ...base, counterparty: "Lưu Hương| An " }).build();
  assert.match(many.sql, /lower\(l\.doi_tuong\) = any\(\$\d+::text\[\]\)/);
  assert.deepEqual(many.values.at(-1), ["lưu hương", "an"]);
  assert.doesNotMatch(ledgerSearch({ ...base, dateField: "x; drop" }).build().sql, /ngay_giao_dich|drop/);
});

test("sổ thu chi: lọc tài khoản, khoản nội bộ và dòng chi tiết báo cáo", () => {
  const base = { q: "", from: "", to: "", kind: "", category: "", dateField: "transaction", counterparty: "" };
  const account = ledgerSearch({ ...base, receivingAccount: "name:Ngân hàng A", reportMonth: "2026-11", customerKey: "vn:lead:test" }).build();
  assert.match(account.sql, /l\.tai_khoan_nhan = \$1/);
  assert.match(account.sql, /l\.ngay_giao_dich < \$2::date \+ interval '1 month'/);
  assert.match(account.sql, /customer\.key = \$3/);
  assert.deepEqual(account.values, ["Ngân hàng A", "2026-11-01", "vn:lead:test"]);
  const missing = ledgerSearch({ ...base, receivingAccount: "missing", internal: true, reportMonth: "missing" }).build();
  assert.match(missing.sql, /l\.tai_khoan_nhan is null/);
  assert.match(missing.sql, /THU_NOI_BO.*CHI_NOI_BO/);
  assert.match(missing.sql, /l\.ngay_giao_dich is null/);
  assert.deepEqual(missing.values, []);
});

test("mess: lọc nhân viên sale khớp mọi dạng tên của cùng một người", () => {
  const base = { q: "", from: "", to: "", status: "", classification: "", demand: "", customerType: "", market: "", saleName: "" };
  assert.doesNotMatch(messageSearch(base).build().sql, /nhan_vien_ban/);
  const built = messageSearch({ ...base, saleName: "Văn Thái Ngọc Hân| Hân" } as never).build();
  assert.match(built.sql, /lower\(btrim\(m\.nhan_vien_ban\)\) = any\(\$\d+::text\[\]\)/);
  assert.deepEqual(built.values.at(-1), ["văn thái ngọc hân", "hân"]);
});
