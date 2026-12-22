import { z } from "zod";
import { quoteCurrencySchema, type DirectContractCosts } from "./crm";

export const ledgerKinds = ["THU", "CHI"] as const;
export const offsetLedgerCategories = ["THU_DOI_TRU", "CHI_DOI_TRU"] as const;
export const bankLedgerCategories = ["THU_NGAN_HANG", "CHI_NGAN_HANG"] as const;
export const usInternalLedgerCategories = ["THU_NOI_BO_US", "CHI_NOI_BO_US"] as const;
/** Khoản nội bộ (thu chi nội bộ và đối trừ nội bộ) cùng cấu trúc: phòng ban, hạng mục, nội dung; không gắn hợp đồng. */
export const internalLedgerCategories = ["THU_NOI_BO", "CHI_NOI_BO", ...usInternalLedgerCategories, ...offsetLedgerCategories, ...bankLedgerCategories] as const;
export const ledgerCategories = ["COC_KHACH", "THU_KHACH", "THU_VAN_CHUYEN", "CHI_XUONG", "CHI_VAN_CHUYEN", "CHI_KHAC", ...internalLedgerCategories] as const;
export const isInternalLedgerCategory = (category: string) => internalLedgerCategories.some((value) => value === category);
export const isOffsetLedgerCategory = (category: string) => offsetLedgerCategories.some((value) => value === category);
export const isBankLedgerCategory = (category: string) => bankLedgerCategories.some((value) => value === category);
export const isUsInternalLedgerCategory = (category: string) => usInternalLedgerCategories.some((value) => value === category);
export const ledgerCategoryLabels: Record<(typeof ledgerCategories)[number], string> = {
  COC_KHACH: "Cọc khách",
  THU_KHACH: "Thu thanh toán khách",
  THU_VAN_CHUYEN: "Thu tiền vận chuyển",
  CHI_XUONG: "Chi xưởng",
  CHI_VAN_CHUYEN: "Chi vận chuyển",
  CHI_KHAC: "Chi khác",
  THU_NOI_BO: "Thu nội bộ VN",
  CHI_NOI_BO: "Chi nội bộ VN",
  THU_NOI_BO_US: "Thu nội bộ US",
  CHI_NOI_BO_US: "Chi nội bộ US",
  THU_DOI_TRU: "Thu đối trừ nội bộ",
  CHI_DOI_TRU: "Chi đối trừ nội bộ",
  THU_NGAN_HANG: "Thu ngân hàng",
  CHI_NGAN_HANG: "Chi ngân hàng",
};
const ledgerMoney = z.number().finite().positive("Số tiền phải lớn hơn 0")
  .max(9_999_999_999_999)
  .refine((value) => Math.round(value * 100) / 100 === value, "Số tiền tối đa 2 chữ số thập phân");
const ledgerDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không đúng định dạng").refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Ngày không tồn tại");
const orderCode = z.string().trim().max(64).optional().transform((value) => value || undefined);

const ledgerCurrency = {
  currency: quoteCurrencySchema.default("VND"),
  exchangeRate: z.number().finite().positive("Tỷ giá phải lớn hơn 0").max(1_000_000).refine(value => Math.round(value * 1_000_000) / 1_000_000 === value, "Tỷ giá tối đa 6 chữ số thập phân").nullable().default(null),
};
function validateCurrency(value: { currency: string; exchangeRate: number | null; amount: number }, ctx: z.RefinementCtx) {
  if (value.currency !== "VND" && value.exchangeRate == null) {
    ctx.addIssue({ code: "custom", path: ["exchangeRate"], message: "Nhập tỷ giá quy đổi VND" });
  }
  if (value.currency === "VND" && value.exchangeRate != null && value.exchangeRate !== 1) {
    ctx.addIssue({ code: "custom", path: ["exchangeRate"], message: "Tỷ giá VND phải bằng 1" });
  }
  const converted = ledgerAmountVnd(value);
  if (converted <= 0 || converted > 9_999_999_999_999) {
    ctx.addIssue({ code: "custom", path: ["amount"], message: "Số tiền quy đổi VND phải lớn hơn 0 và không vượt 9.999.999.999.999" });
  }
}
export function ledgerAmountVnd(value: { currency: string; exchangeRate: number | null; amount: number }): number {
  if (value.currency === "VND") return value.amount;
  // Integer arithmetic matches Postgres numeric rounding, including 0.29 × 50 = 14.5.
  const product = BigInt(Math.round(value.amount * 100)) * BigInt(Math.round((value.exchangeRate ?? 0) * 1_000_000));
  return Number((product + BigInt(50_000_000)) / BigInt(100_000_000));
}
export function ledgerMatchesStatement(ledger: { kind: string; currency: string; amount: number; amountVnd: number; orderCode: string | null }, statement: { kind: string; currency: string; amount: number; orderCode: string | null }): boolean {
  return ledger.kind === statement.kind
    && !(ledger.orderCode && statement.orderCode && ledger.orderCode !== statement.orderCode)
    && (statement.currency === "VND" ? ledger.amountVnd === statement.amount : ledger.currency === statement.currency && ledger.amount === statement.amount);
}

export const createStatementSchema = z.object({
  date: ledgerDay,
  kind: z.enum(ledgerKinds),
  amount: ledgerMoney,
  ...ledgerCurrency,
  counterparty: z.string().trim().min(1, "Nhập đối tượng").max(200),
  description: z.string().trim().max(1000).optional(),
  orderCode,
}).superRefine(validateCurrency);
export type CreateStatementInput = z.infer<typeof createStatementSchema>;

export const receivingAccountNameSchema = z.string().trim().min(1, "Nhập tài khoản nhận").max(200);
export const createReceivingAccountSchema = z.object({ name: receivingAccountNameSchema });

export function ledgerIncomeInCurrency(rows: readonly { kind: string; currency: string; amount: number }[], currency: string): number {
  return rows.filter(row => row.kind === "THU" && row.currency === currency)
    .reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
}

export const createLedgerEntrySchema = z.object({
  date: ledgerDay,
  kind: z.enum(ledgerKinds),
  category: z.enum(ledgerCategories),
  counterparty: z.string().trim().min(1, "Nhập đối tượng").max(200),
  orderCode,
  amount: ledgerMoney,
  ...ledgerCurrency,
  reference: z.string().trim().max(120).optional(),
  receivingAccount: receivingAccountNameSchema.nullable().optional(),
  bankAccount: z.string().trim().min(1).max(200).nullable().optional(),
  /** Ảnh bill chi/thu tiền (đường dẫn HTTPS từ bước tải ảnh). */
  billImages: z.array(z.string().trim().url().max(2000).startsWith("https://", "Ảnh bill phải dùng HTTPS")).max(10, "Tối đa 10 ảnh bill").optional(),
  transactionDate: ledgerDay.nullable().optional(),
  department: z.string().trim().min(1).max(120).nullable().optional(),
  item: z.string().trim().min(1).max(120).nullable().optional(),
  content: z.string().trim().min(1).max(500).nullable().optional(),
}).superRefine((value, ctx) => {
  validateCurrency(value, ctx);
  if (value.bankAccount && !isBankLedgerCategory(value.category)) {
    ctx.addIssue({ code: "custom", path: ["bankAccount"], message: "Tài khoản ngân hàng chỉ dùng cho sổ thu chi ngân hàng" });
  }
  if (value.kind !== (value.category.startsWith("CHI_") ? "CHI" : "THU")) {
    ctx.addIssue({ code: "custom", path: ["category"], message: "Khoản mục không khớp loại thu/chi" });
  }
  if (isInternalLedgerCategory(value.category)) {
    if (value.orderCode) ctx.addIssue({ code: "custom", path: ["orderCode"], message: "Khoản nội bộ không gắn hợp đồng" });
    if (!value.department) ctx.addIssue({ code: "custom", path: ["department"], message: "Chọn phòng ban" });
    if (!value.item) ctx.addIssue({ code: "custom", path: ["item"], message: "Nhập hạng mục nội bộ" });
    if (!value.content) ctx.addIssue({ code: "custom", path: ["content"], message: "Nhập nội dung" });
  } else if (value.department || value.item) {
    ctx.addIssue({ code: "custom", path: ["category"], message: "Phòng ban và hạng mục nội bộ chỉ dùng cho khoản nội bộ" });
  }
});
export type CreateLedgerEntryInput = z.infer<typeof createLedgerEntrySchema>;

export const ledgerReportGroups = ["month", "customer", "month-customer"] as const;
export type LedgerReportGroup = typeof ledgerReportGroups[number];
export type LedgerReportRow = {
  id: string;
  month: string | null;
  customerKey: string | null;
  customerName: string | null;
  income: string;
  expense: string;
  balance: string;
  entryCount: number;
};

export type LedgerAccountBreakdown = {
  fromAccount: string | null;
  toAccount: string | null;
  income: number;
  expense: number;
};

/** Báo cáo thu chi theo hợp đồng (VND): phải thu, phải chi, ngày dự thu/chi, lợi nhuận; gộp theo khách hàng, tháng hoặc nhân viên sale ở phía giao diện. */
export type ContractFinanceRow = {
  id: string; code: string; customerName: string | null; customerKey: string;
  saleId: string | null; saleName: string | null;
  /** Tháng ký hợp đồng (YYYY-MM). */
  month: string;
  contractDate: string;
  totalIncome: number; paidIncome: number; dueIncome: number; expectedIncomeDate: string | null;
  totalExpense: number; paidExpense: number; dueExpense: number; expectedExpenseDate: string | null;
  accounts: LedgerAccountBreakdown[];
  /** Chỉ dùng phía server để tra báo giá; bị bỏ trước khi trả về giao diện. */
  costSource?: { lane: "vn" | "global"; quoteId: string | null; vndRates: Record<string, number>; directCosts?: DirectContractCosts } | null;
};

export const expectedDatesSchema = z.object({
  expectedIncomeDate: ledgerDay.nullable(),
  expectedExpenseDate: ledgerDay.nullable(),
});
export type ExpectedDatesInput = z.infer<typeof expectedDatesSchema>;

export const cashflowPeriods = ["day", "week", "month", "quarter", "year"] as const;
export type CashflowPeriod = typeof cashflowPeriods[number];
/** Thu chi thực tế trong kỳ, quy đổi sang VND. */
export type CashflowRow = {
  period: string;
  income: number;
  expense: number;
  accounts: (LedgerAccountBreakdown & {
    entries: {
      id: string; date: string; kind: typeof ledgerKinds[number]; category: typeof ledgerCategories[number]; content: string | null;
      amount: number;
      originalAmount?: number;
      currency?: string;
    }[];
  })[];
};

export const reconcileLedgerEntrySchema = z.object({ statementId: z.string().uuid() });
export type ReconcileLedgerEntryInput = z.infer<typeof reconcileLedgerEntrySchema>;

/** Khớp enum ke_toan.* trong migration 031. */
export const paymentPayeeKinds = ["NHA_CUNG_CAP", "DOI_TAC_VAN_CHUYEN", "NHAN_VIEN"] as const;
export const paymentPurposes = ["DAT_COC_XUONG", "THANH_TOAN_XUONG", "CUOC_VAN_CHUYEN", "KHAC"] as const;
export const paymentStatuses = ["NHAP", "CHO_DUYET", "DA_DUYET", "DA_CHI", "TU_CHOI", "HUY"] as const;
export const expenseStatuses = ["CHO_DUYET", "DA_CHI"] as const;

export const paymentPayeeKindSchema = z.enum(paymentPayeeKinds);
export const paymentPurposeSchema = z.enum(paymentPurposes);
export const paymentStatusSchema = z.enum(paymentStatuses);
export const expenseStatusSchema = z.enum(expenseStatuses);

export const paymentPayeeKindLabels: Record<(typeof paymentPayeeKinds)[number], string> = {
  NHA_CUNG_CAP: "Nhà cung cấp",
  DOI_TAC_VAN_CHUYEN: "Đối tác vận chuyển",
  NHAN_VIEN: "Nhân viên công ty",
};

export const paymentPurposeLabels: Record<(typeof paymentPurposes)[number], string> = {
  DAT_COC_XUONG: "Cọc xưởng",
  THANH_TOAN_XUONG: "Thanh toán xưởng",
  CUOC_VAN_CHUYEN: "Cước vận chuyển",
  KHAC: "Khác",
};

export const paymentStatusLabels: Record<(typeof paymentStatuses)[number], string> = {
  NHAP: "Nháp",
  CHO_DUYET: "Chờ duyệt",
  DA_DUYET: "Đã duyệt, chờ chi",
  DA_CHI: "Đã chi (ghi nhận)",
  TU_CHOI: "Bị từ chối",
  HUY: "Đã hủy",
};

export const expenseStatusLabels: Record<(typeof expenseStatuses)[number], string> = {
  CHO_DUYET: "Chờ duyệt",
  DA_CHI: "Đã chi",
};

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((value) => (value ? value : undefined));

const money = z.number({ message: "Nhập số tiền" }).finite().max(9_999_999_999_999);
const day = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không đúng định dạng");

/** Nhập đề nghị thanh toán (bước 1/3). Nội dung thanh toán là bắt buộc. */
export const createPaymentRequestSchema = z.object({
  orderCode: z.string().trim().min(1, "Chọn đơn hàng").max(64),
  payeeKind: paymentPayeeKindSchema,
  purpose: paymentPurposeSchema,
  payeeName: z.string().trim().min(1, "Nhập người nhận").max(200),
  payeeCode: optionalText(64),
  refCode: optionalText(64),
  references: z.array(z.object({
    source: z.string().trim().min(1, "Nhập nguồn tham chiếu").max(100),
    code: z.string().trim().min(1, "Nhập mã tham chiếu").max(100),
  })).max(20, "Tối đa 20 mã tham chiếu").default([]),
  content: z.string().trim().min(1, "Nhập nội dung thanh toán").max(500),
  amount: money.positive("Số tiền phải lớn hơn 0"),
  currency: z.string().trim().length(3).toUpperCase().default("VND"),
  note: optionalText(1000),
  accountNumber: optionalText(64),
  bankName: optionalText(200),
  transferFee: money.min(0, "Phí chuyển tiền không được âm").default(0),
}).superRefine((value, ctx) => {
  if (value.payeeKind !== "NHAN_VIEN") {
    if (!value.accountNumber) ctx.addIssue({ code: "custom", message: "Nhập số tài khoản", path: ["accountNumber"] });
    if (!value.bankName) ctx.addIssue({ code: "custom", message: "Nhập tên ngân hàng", path: ["bankName"] });
  }
  if (value.payeeKind === "NHAN_VIEN" && !value.payeeCode) {
    ctx.addIssue({ code: "custom", message: "Chọn nhân viên công ty", path: ["payeeCode"] });
  }
});

/** Người nhận (xưởng / đối tác) lưu trong danh bạ để chọn lại. */
export const createPaymentRecipientSchema = z.object({
  kind: z.enum(["NHA_CUNG_CAP", "DOI_TAC_VAN_CHUYEN"]),
  name: z.string().trim().min(1, "Nhập tên người nhận").max(200),
  accountNumber: z.string().trim().min(1, "Nhập số tài khoản").max(64),
  bankName: z.string().trim().min(1, "Nhập tên ngân hàng").max(200),
  /** Số định tuyến (routing number) và quốc gia của ngân hàng, nhập tay, không bắt buộc. */
  routingNumber: z.string().trim().max(64).default(""),
  country: z.string().trim().max(100).default(""),
});
export type CreatePaymentRecipientInput = z.infer<typeof createPaymentRecipientSchema>;
export type PaymentRecipient = CreatePaymentRecipientInput & { code: string };

export const createUsTransferSchema = createPaymentRecipientSchema.extend({
  amount: money.positive("Số tiền phải lớn hơn 0").multipleOf(0.01, "Số tiền có tối đa 2 chữ số thập phân"),
  currency: quoteCurrencySchema.default("USD"),
  content: z.string().trim().min(1, "Nhập nội dung chuyển tiền").max(500),
  transferFee: money.min(0, "Phí chuyển tiền không được âm").multipleOf(0.01, "Phí có tối đa 2 chữ số thập phân").default(0),
});
export type CreateUsTransferInput = z.infer<typeof createUsTransferSchema>;
export type UsTransferRecord = CreateUsTransferInput & {
  id: string; code: string; createdAt: string; createdBy: string;
  confirmedAt: string | null; confirmedBy: string | null; confirmBillImages: string[];
};

const billImages = z.array(z.string().trim().url().max(2000)).min(1, "Đính kèm ít nhất một ảnh bill").max(10, "Tối đa 10 ảnh");
export const confirmUsTransferSchema = z.object({
  billImages: z.array(z.string().trim().url().max(2000).startsWith("https://", "Ảnh bill phải dùng HTTPS"))
    .max(10, "Tối đa 10 ảnh").default([]),
});
export type ConfirmUsTransferInput = z.infer<typeof confirmUsTransferSchema>;

/** VN gửi đề nghị xác nhận tiền về. */
export const createReceiptRequestSchema = z.object({
  customerName: z.string().trim().min(1, "Nhập tên khách hàng").max(200),
  product: z.string().trim().min(1, "Nhập tên hàng hóa").max(300),
  amount: money.positive("Số tiền phải lớn hơn 0"),
  currency: z.string().trim().length(3).toUpperCase().default("VND"),
  billImages,
});
export type CreateReceiptRequestInput = z.infer<typeof createReceiptRequestSchema>;

/** US xác nhận tiền về. */
export const confirmReceiptSchema = z.object({
  billImages,
  receivedAmount: money.min(0, "Số tiền thực nhận không được âm"),
  transferFee: money.min(0, "Phí chuyển tiền không được âm").default(0),
  feedback: optionalText(1000),
});
export type ConfirmReceiptInput = z.infer<typeof confirmReceiptSchema>;

export type ReceiptRequestRecord = {
  id: string; code: string; customerName: string; product: string; amount: number; currency: string;
  billImages: string[]; status: "CHO_XAC_NHAN" | "DA_XAC_NHAN"; sentBy: string | null; sentAt: string;
  confirmBillImages: string[]; receivedAmount: number | null; transferFee: number; feedback: string | null;
  confirmedBy: string | null; confirmedAt: string | null;
};

export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;

/** Một dòng lương của một nhân sự trong một kỳ (kỳ dạng YYYY-MM). */
export const createPayrollSchema = z.object({
  period: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Kỳ lương dạng YYYY-MM"),
  employeeCode: z.string().trim().min(1, "Nhập mã nhân sự").max(64),
  fullName: z.string().trim().min(1, "Nhập họ tên").max(200),
  department: z.string().trim().min(1, "Chọn phòng ban").max(120),
  position: optionalText(120),
  baseSalary: money.min(0, "Không được âm"),
  allowance: money.min(0, "Không được âm").default(0),
  insuranceDeduction: money.min(0, "Không được âm").default(0),
}).superRefine((value, ctx) => {
  if (value.insuranceDeduction > value.baseSalary + value.allowance) {
    ctx.addIssue({ code: "custom", message: "Khấu trừ bảo hiểm không được vượt lương cơ bản cộng phụ cấp", path: ["insuranceDeduction"] });
  }
});

export type CreatePayrollInput = z.infer<typeof createPayrollSchema>;

/** Sửa số tiền của dòng lương đã lưu (nhân sự và kỳ giữ nguyên). */
export const updatePayrollSchema = z.object({
  baseSalary: money.min(0, "Không được âm"),
  allowance: money.min(0, "Không được âm").default(0),
  insuranceDeduction: money.min(0, "Không được âm").default(0),
}).refine((value) => value.insuranceDeduction <= value.baseSalary + value.allowance, {
  message: "Khấu trừ bảo hiểm không được vượt lương cơ bản cộng phụ cấp", path: ["insuranceDeduction"],
});
export type UpdatePayrollInput = z.infer<typeof updatePayrollSchema>;

/** Chi phí nội bộ theo phòng ban, không gồm thanh toán nhà cung cấp. */
export const createInternalExpenseSchema = z.object({
  spentOn: day,
  department: z.string().trim().min(1, "Chọn phòng ban").max(120),
  category: z.string().trim().min(1, "Nhập hạng mục").max(120),
  content: z.string().trim().min(1, "Nhập nội dung").max(500),
  amount: money.positive("Số tiền phải lớn hơn 0"),
});

export type CreateInternalExpenseInput = z.infer<typeof createInternalExpenseSchema>;

/** Thực nhận = lương cơ bản + phụ cấp − khấu trừ bảo hiểm (khớp cột sinh sẵn trong DB). */
export function payrollNet(input: { baseSalary: number; allowance: number; insuranceDeduction: number }): number {
  return Math.round((input.baseSalary + input.allowance - input.insuranceDeduction) * 100) / 100;
}
