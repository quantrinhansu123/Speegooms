import { defaultQuoteBank, quoteLineImages, type QuoteBank, type QuoteLine, type QuoteNotes, type QuoteOrder } from "./crm";
import { activeLogisticsFees, quoteMoneyValue, quotePaymentSummary, resolvedFreightCurrency } from "./quote-amounts";
import { formatQuoteNumber, quoteAttrKeyEn, quoteCompanyLabels, quoteDisplayUnit, quotePrintText, quoteValidityText, shippingNoteText, shippingNoteTitle, type QuoteLang, type QuotePrintText } from "./quote-print-text";

/** Thông tin pháp nhân in ở đầu thư. Giá trị dùng chung cho mọi ngôn ngữ. */
export const quoteCompany = {
  name: "SPEEGO LOGISTICS CORPORATION",
  values: [
    "7303 Breen Dr, Houston, TX 77086, US",
    "01 Đường số 4, KDC Cityland Park Hills, phường Gò Vấp, HCM",
    "1800-550-1496",
    "sales@speegologistic.com",
  ],
} as const;

export interface QuoteSheetCustomer {
  customerName: string | null;
  companyName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
}

export interface QuoteSheetInput {
  showPricing?: boolean;
  customer: QuoteSheetCustomer;
  lines: QuoteLine[];
  shippingMode?: "AIR" | "SEA" | null;
  logisticsClass?: string | null;
  currency?: string;
  /** Các loại tiền thêm của đơn (cột đơn giá + thành tiền). */
  priceColumns?: QuoteOrder["priceColumns"];
  notes: QuoteNotes;
  bank: QuoteBank;
  code?: string | null;
  orderName?: string | null;
  issuedOn?: string | null;
  lang?: QuoteLang;
  /** Cân nặng tính phí và CBM của cả đơn, đã tính riêng từng kiện. */
  freightMetrics?: { chargeableKg: number; cbm: number } | null;
}

export interface QuoteSheetLine {
  stt: string;
  productName: string;
  images: string[];
  quantity: number | null;
  /** Đơn vị tính của số lượng, ví dụ "set". */
  unit: string;
  /** Kg, m2 hoặc CBM mỗi đơn vị hàng khi tính giá theo kg/m2/CBM; thành tiền = số lượng × định mức × đơn giá. */
  metric: number | null;
  /** Đơn vị của định mức, ví dụ "kg/set". Rỗng khi không tính theo kg/m2/CBM. */
  metricUnit: string;
  /** Kg / CBM / m2 của cả dòng hàng (số lượng × định mức), dùng khi dòng không tính giá theo kg/m2/CBM. */
  measures: string[];
  price: number | null;
  /** Hậu tố đơn giá theo cách tính, ví dụ "/kg". Rỗng khi tính theo đơn vị. */
  priceUnit: string;
  basis: QuoteLine["basis"];
  total: number | null;
  extra: { currency: string; price: number | null; total: number | null; totalManual: boolean }[];
  totalManual: boolean;
  spec: string;
  note: string;
}

export interface QuoteSheetFee {
  rate?: number | null;
  weightKg?: number | null;
  label: string;
  /** Chuỗi gốc người nhập. */
  text: string;
  /** Số đã đọc được, null nếu là chữ. */
  amount: number | null;
  /** Loại tiền hiệu lực (rỗng đã được thay bằng tiền chính của đơn). */
  currency: string;
  itemStt: string;
}

export interface QuoteSheetModel {
  showPricing: boolean;
  lang: QuoteLang;
  t: QuotePrintText;
  currency: string;
  /** Loại tiền thêm, theo thứ tự cột. */
  extraCurrencies: string[];
  meta: { code: string; issuedOn: string; orderName: string };
  company: { name: string; rows: [string, string][] };
  customerRows: [string, string][];
  lines: QuoteSheetLine[];
  /** Đơn vị của dòng đầu, ghi một lần ở tiêu đề cột Số lượng, ví dụ "cái". Ô từng dòng chỉ còn số. */
  quantityUnit: string;
  /** cbm: tổng CBM của đơn = CBM mỗi đơn vị × số lượng. */
  totals: { goods: number | null; extra: Record<string, number | null>; cbm: number; priced: boolean };
  totalLabel: string;
  weightNote: string;
  validityNote: string;
  /** Tổng chi phí vận chuyển người nhập tay (nguyên văn) và số đã đọc được (null nếu là chữ). */
  shippingText: string;
  shippingAmount: number | null;
  fees: QuoteSheetFee[];
  /** Tổng phí logistics theo từng loại tiền, chỉ khi chưa có tổng nhập tay. */
  feeSubtotals: { currency: string; amount: number }[];
  /** Tổng tiền hàng + tổng chi phí vận chuyển cùng loại tiền; null khi thiếu một vế hoặc hai vế khác loại tiền. */
  grandTotal: { amount: number; currency: string } | null;
  /** Bảng cước vận chuyển in cho khách. */
  freight: QuoteSheetFreight;
  deposit: string[];
  bank: { title: string; rows: [string, string][]; sections?: { title: string; rows: [string, string][] }[] };
  payment: { rows: [string, string][]; error: string } | null;
  /** Bản tiếng Anh: các ô tự điền đã có tiếng Việt nhưng chưa có tiếng Anh (để trống trên bản in). */
  missing: string[];
}

export interface QuoteSheetFreight {
  rate: number | null;
  cbmRate: number | null;
  basis: "kg" | "cbm" | "both" | "item" | "lump";
  currency: string;
  chargeableKg: number | null;
  chargeableCbm: number | null;
  total: number | null;
  /** Tiêu đề phần lưu ý ("Lưu ý" / "Notes"). */
  noteTitle: string;
  /** Các lưu ý đã chọn, in dưới dòng Tổng chi phí logistics. Rỗng thì không in phần lưu ý. */
  notes: string[];
}

export interface QuoteSheetDeps {
  /** Mô tả đóng gói theo ngôn ngữ (đặt ở frontend vì cần công thức quy đổi kiện). */
  packagesSpec: (line: QuoteLine, lang: QuoteLang) => string;
}

function filledLine(line: QuoteLine): boolean {
  return Boolean(
    line.stt.trim()
    || line.productName?.trim()
    || quoteLineImages(line).length > 0
    || line.quantity != null
    || line.pricePerSet != null
    || line.lineTotal != null
    || line.weightKg != null
    || line.cbm != null
    || line.areaM2 != null
    || line.spec.trim()
    || line.note.trim()
    || line.packages.length > 0
    || line.attrs.some((item) => item.key.trim() || item.value.trim()),
  );
}

function priceUnitOf(basis: QuoteLine["basis"], t: QuotePrintText): string {
  return { unit: "", kg: t.perKg, m2: t.perM2, cbm: t.perCbm, lump: t.perLump }[basis];
}

/** Định mức mỗi đơn vị hàng theo cách tính giá; null khi tính theo đơn vị hoặc trọn gói. */
function metricOf(line: QuoteLine): number | null {
  if (line.basis === "kg") return line.weightKg;
  if (line.basis === "m2") return line.areaM2;
  if (line.basis === "cbm") return line.cbm;
  return null;
}

const METRIC_LABEL = { kg: "kg", m2: "m2", cbm: "CBM" } as const;

type PickText = (vi: string | undefined, en: string | undefined, label: string) => string;

function attrsTextOf(line: QuoteLine, lang: QuoteLang, pick: PickText, where: string): string[] {
  return line.attrs.flatMap((a) => {
    const key = lang === "en" ? a.keyEn?.trim() || quoteAttrKeyEn[a.key.trim()] || "" : a.key.trim();
    if (lang === "en" && a.key.trim() && !key) pick(a.key, "", `Tên thuộc tính "${a.key.trim()}" (${where})`);
    const value = pick(a.value, a.valueEn, `Thuộc tính "${a.key.trim() || a.value.trim()}" (${where})`);
    if (!key && !value) return [];
    return [key ? `${key}: ${value}` : value];
  });
}

function lineNoteOf(line: QuoteLine, lang: QuoteLang, pick: PickText, where: string): string {
  const attrs = attrsTextOf(line, lang, pick, where);
  return [...attrs, pick(line.note, line.noteEn, `Ghi chú (${where})`)].filter(Boolean).join("\n");
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const round3 = (value: number) => Math.round(value * 1000) / 1000;

export function quoteFreightTotal(freight: QuoteNotes["freight"], chargeableKg: number | null, chargeableCbm: number | null): number | null {
  // Trọn gói: không tính từ cân hay CBM, tiền cước do người báo giá nhập.
  if (freight.basis === "item") return 0;
  if (freight.basis === "lump") return null;
  const kg = freight.basis !== "cbm" && freight.rate != null && chargeableKg != null ? freight.rate * chargeableKg : null;
  const cbm = freight.basis !== "kg" && freight.cbmRate != null && chargeableCbm != null ? freight.cbmRate * chargeableCbm : null;
  if (freight.basis === "both" && (kg == null || cbm == null)) return null;
  const value = (kg ?? 0) + (cbm ?? 0);
  return kg == null && cbm == null ? null : round3(value);
}

/**
 * Lưu ý in dưới Chi phí vận chuyển theo các ô đã tick. Báo giá cũ chưa từng chọn thì giữ lưu ý dự kiến
 * cân nặng như bản in trước đây. "Khác" in nguyên chữ người nhập.
 */
export function shippingNotesOf(notes: Pick<QuoteNotes, "shippingNotes" | "shippingNoteOther">, lang: QuoteLang): string[] {
  const keys = notes.shippingNotes ?? ["estimate"];
  const other = notes.shippingNoteOther?.trim() ?? "";
  return [...keys.map((key) => shippingNoteText[lang][key]), ...(other ? [other] : [])];
}

function freightOf(notes: QuoteNotes, metrics: QuoteSheetInput["freightMetrics"], lang: QuoteLang): QuoteSheetFreight {
  const stored = notes.freight ?? { rate: null, total: null, totalManual: false };
  const chargeableKg = metrics && metrics.chargeableKg > 0 ? metrics.chargeableKg : null;
  const chargeableCbm = metrics && metrics.cbm > 0 ? metrics.cbm : null;
  const auto = quoteFreightTotal(stored, chargeableKg, chargeableCbm);
  return {
    rate: stored.rate,
    cbmRate: stored.cbmRate,
    basis: stored.basis,
    currency: stored.currency || "",
    chargeableKg,
    chargeableCbm,
    total: stored.basis === "item" ? null : stored.totalManual ? stored.total : auto ?? stored.total,
    noteTitle: shippingNoteTitle[lang],
    notes: shippingNotesOf(notes, lang),
  };
}

/** Bank trống thì dùng tài khoản ACH mặc định để bản in luôn có thông tin thanh toán. */
export function effectiveQuoteBank(bank: QuoteBank | null | undefined): QuoteBank {
  if (bank?.custom) return bank;
  // Mẫu ACH cũ là dữ liệu điền sẵn; tài khoản riêng của báo giá vẫn giữ nguyên.
  if (bank?.accountName === "SPEEGO LOGISTICS LLC" && bank.accountNumber === "0370750653" && bank.routingNumber === "111900785") return { ...defaultQuoteBank };
  const orDefault = (value: string | undefined, fallback: string) => (value?.trim() ? value.trim() : fallback);
  return {
    title: orDefault(bank?.title, defaultQuoteBank.title),
    accountName: orDefault(bank?.accountName, defaultQuoteBank.accountName),
    accountNumber: orDefault(bank?.accountNumber, defaultQuoteBank.accountNumber),
    routingNumber: orDefault(bank?.routingNumber, defaultQuoteBank.routingNumber),
  };
}

export function buildQuoteSheetModel(input: QuoteSheetInput, deps: QuoteSheetDeps): QuoteSheetModel {
  const lang = input.lang ?? "vi";
  const t = quotePrintText[lang];
  const missing = new Set<string>();
  /** Tiếng Việt dùng bản gốc; tiếng Anh chỉ dùng bản người dùng điền, thiếu thì để trống và ghi nhận. */
  const pick: PickText = (vi, en, label) => {
    const viText = vi?.trim() ?? "";
    if (lang !== "en") return viText;
    const enText = en?.trim() ?? "";
    if (viText && !enText) missing.add(label);
    return enText;
  };
  const currency = (input.currency ?? "VND").toUpperCase();
  const showPricing = input.showPricing !== false;
  const extraCurrencies = [...new Set((showPricing ? input.priceColumns ?? [] : []).map((column) => column.currency.toUpperCase()))]
    .filter((code) => code !== currency)
    .slice(0, 8);
  const filled = input.lines.filter(filledLine);
  const lines: QuoteSheetLine[] = filled.map((line, lineIndex) => {
    const metric = metricOf(line);
    const unit = quoteDisplayUnit(line.unit, lang);
    return {
    stt: line.stt,
    productName: line.productName?.trim() ?? "",
    images: quoteLineImages(line),
    quantity: line.quantity,
    unit,
    metric: metric != null && metric > 0 ? metric : null,
    metricUnit: metric != null && metric > 0 ? `${METRIC_LABEL[line.basis as keyof typeof METRIC_LABEL]}/${unit}` : "",
    measures: (metric != null && metric > 0 ? [] : [
      [line.cbm, "CBM"] as const, [line.weightKg, "kg"] as const, [line.areaM2, "m2"] as const,
    ].flatMap(([each, label]) => each != null && each > 0 ? [`${formatQuoteNumber(each * (line.quantity ?? 1), lang, 3)} ${label}`] : [])),
    price: showPricing ? line.pricePerSet : null,
    priceUnit: line.pricePerSet == null ? "" : priceUnitOf(line.basis, t),
    basis: line.basis,
    total: showPricing ? line.lineTotal : null,
    totalManual: line.lineTotalManual === true,
    extra: extraCurrencies.map((code) => {
      const price = line.prices.find((item) => item.currency.toUpperCase() === code);
      return { currency: code, price: price?.pricePerSet ?? null, total: price?.lineTotal ?? null, totalManual: price?.lineTotalManual === true };
    }),
    spec: [pick(line.spec, line.specEn, `Quy cách (dòng ${lineIndex + 1})`), deps.packagesSpec(line, lang)].filter(Boolean).join("\n"),
    note: lineNoteOf(line, lang, pick, `dòng ${lineIndex + 1}`),
    };
  });
  const priced = lines.some((line) => line.total != null);
  const extraTotals: Record<string, number | null> = {};
  for (const code of extraCurrencies) {
    const values = lines.map((line) => line.extra.find((item) => item.currency === code)?.total).filter((v): v is number => v != null);
    extraTotals[code] = values.length > 0 ? round3(values.reduce((sum, v) => sum + v, 0)) : null;
  }
  const notes = input.notes;
  const shippingText = notes.shippingLabel?.trim() ?? "";
  /** Dòng phí gắn mặt hàng có tên tự sinh: tiếng Anh dùng "Item <STT>" kèm quy cách tiếng Anh của mặt hàng đó. */
  const itemLabelEn = (stt: string) => {
    const line = input.lines.find((item, i) => (item.stt.trim() || String(i + 1)) === stt);
    return quoteItemFeeLabel("en", stt, line?.specEn);
  };
  /** Phụ phí không ghi loại tiền thì theo loại tiền cước. */
  const feeCurrency = resolvedFreightCurrency(notes, currency);
  const fees: QuoteSheetFee[] = activeLogisticsFees(notes)
    .map((fee) => ({
      label: lang === "en"
        ? fee.itemStt?.trim() ? itemLabelEn(fee.itemStt.trim()) : pick(fee.label, fee.labelEn, `Tên chi phí "${fee.label.trim()}"`)
        : fee.label.trim(),
      rate: fee.rate,
      weightKg: fee.weightKg,
      text: fee.value.trim(),
      amount: quoteMoneyValue(fee.value),
      currency: (fee.currency?.trim() || feeCurrency).toUpperCase(),
      itemStt: fee.itemStt?.trim() ?? "",
    }))
    // Phí theo mặt hàng chỉ in khi đã điền số tiền/ghi chú; tên dòng tự sinh nên không tính là có nội dung.
    .filter((fee) => (fee.itemStt ? fee.text : fee.label || fee.text));
  const subtotalByCurrency = new Map<string, number>();
  for (const fee of fees) {
    if (fee.amount != null) subtotalByCurrency.set(fee.currency, round2((subtotalByCurrency.get(fee.currency) ?? 0) + fee.amount));
  }
  const freight = freightOf(notes, input.freightMetrics, lang);
  freight.currency = feeCurrency;
  if (freight.total != null) subtotalByCurrency.set(freight.currency, round2((subtotalByCurrency.get(freight.currency) ?? 0) + freight.total));
  const customer = input.customer;
  /** Có số ngày hiệu lực thì tự sinh câu; báo giá cũ chưa có số ngày vẫn in ghi chú nhập tay. */
  const validityNote = notes.validityDays
    ? quoteValidityText(notes.validityDays, lang)
    : pick(notes.validityNote, notes.validityNoteEn, "Hiệu lực báo giá");
  const customerRows: [string, string][] = [
    [t.customer, customer.customerName?.trim() ?? ""],
    [t.company, customer.companyName?.trim() ?? ""],
    [t.address, customer.address?.trim() ?? ""],
    [t.phone, customer.phone?.trim() ?? ""],
    [t.email, customer.email?.trim() ?? ""],
    [t.validity, validityNote],
  ];
  const bank = effectiveQuoteBank(input.bank);
  const paymentSummary = quotePaymentSummary({
    orders: [{ currency, lines: input.lines, selected: true, rate: null, priceColumns: input.priceColumns ?? [] }],
    notes: { ...notes, freight: { ...notes.freight, total: freight.total } },
    shippingMode: input.shippingMode,
    logisticsClass: input.logisticsClass,
  });
  const paymentRows: [string, string][] = [];
  if (paymentSummary && !paymentSummary.error) {
    const p = paymentSummary;
    paymentRows.push([lang === "vi" ? "Tổng báo giá" : "Quotation total", `${formatQuoteNumber(p.total!, lang, 3)} ${p.quoteCurrency}`]);
    if (p.currency !== p.quoteCurrency) paymentRows.push([lang === "vi" ? "Tỷ giá thanh toán" : "Payment exchange rate", `1 ${p.quoteCurrency} = ${formatQuoteNumber(p.rate!, lang, 6)} ${p.currency}`]);
    paymentRows.push([lang === "vi" ? "Số tiền thanh toán" : "Payment amount", `${formatQuoteNumber(p.amount!, lang, p.currency === "VND" || p.currency === "JPY" ? 0 : 2)} ${p.currency}`]);
  }
  const labels = quoteCompanyLabels[lang];
  return {
    lang,
    showPricing,
    t,
    currency,
    extraCurrencies,
    meta: { code: input.code?.trim() ?? "", issuedOn: input.issuedOn?.trim() ?? "", orderName: input.orderName?.trim() ?? "" },
    company: { name: quoteCompany.name, rows: quoteCompany.values.map((value, index) => [labels[index] ?? "", value] as [string, string]) },
    customerRows,
    lines,
    quantityUnit: lines[0]?.unit ?? "",
    totals: {
      goods: priced ? round3(lines.reduce((sum, line) => sum + (line.total ?? 0), 0)) : null,
      extra: extraTotals,
      cbm: Math.round(filled.reduce((sum, line) => sum + (line.cbm ?? 0) * (line.quantity ?? 1), 0) * 1000) / 1000,
      priced,
    },
    // Nhãn tổng là chữ; báo giá cũ có số tiền nhập nhầm ở đây không được in như một tổng thứ hai.
    totalLabel: notes.totalLabel?.trim() && !/^[\d\s.,]+$/.test(notes.totalLabel.trim()) ? notes.totalLabel.trim() : t.defaultTotalLabel,
    weightNote: pick(notes.weightNote, notes.weightNoteEn, "Ghi chú cân nặng / CBM"),
    validityNote,
    shippingText,
    shippingAmount: quoteMoneyValue(shippingText),
    fees,
    feeSubtotals: [...subtotalByCurrency].map(([code, amount]) => ({ currency: code, amount })),
    grandTotal: (() => {
      const goods = priced ? round3(lines.reduce((sum, line) => sum + (line.total ?? 0), 0)) : null;
      if (goods == null) return null;
      const subtotals = [...subtotalByCurrency];
      const shipping = subtotals.length > 0
        ? subtotals.every(([code]) => code === currency) ? subtotals.reduce((sum, [, amount]) => sum + amount, 0) : null
        : quoteMoneyValue(shippingText);
      return shipping == null ? null : { amount: round3(goods + shipping), currency };
    })(),
    freight,
    deposit: notes.deposit
      .map((line, index) => pick(line, notes.depositEn?.[index], `Đặt cọc (dòng ${index + 1})`))
      .filter(Boolean),
    bank: {
      title: bank.title,
      rows: [
        ...(bank.bankName ? [[lang === "vi" ? "Ngân hàng" : "Bank", bank.bankName] as [string, string]] : []),
        [t.accountName, bank.accountName],
        [t.accountNumber, bank.accountNumber],
        [t.routingNumber, bank.routingNumber],
        ...(bank.swiftCode ? [["SWIFT", bank.swiftCode] as [string, string]] : []),
      ],
      sections: !bank.custom && bank.accountName === defaultQuoteBank.accountName && bank.accountNumber === defaultQuoteBank.accountNumber && bank.routingNumber === defaultQuoteBank.routingNumber ? [
        { title: lang === "vi" ? "TÀI KHOẢN NGÂN HÀNG" : "BANK INFORMATION", rows: [
          [lang === "vi" ? "Tên công ty" : "Company", quoteCompany.name],
          [lang === "vi" ? "Địa chỉ" : "Address", "7303 Breen Dr, Suite D2, Houston, TX 77086, US."],
          [lang === "vi" ? "Ngân hàng" : "Bank", "REGIONS BANK"],
          [lang === "vi" ? "Địa chỉ ngân hàng" : "Bank address", lang === "vi" ? "2730 Gessner Rd, Houston, TX 77080, Hoa Kỳ." : "2730 Gessner Rd, Houston, TX 77080, USA."],
        ] },
        { title: lang === "vi" ? "CHUYỂN TIỀN NGÂN HÀNG WIRE TRANSFER" : "WIRE TRANSFER", rows: [
          [lang === "vi" ? "Tên chủ tài khoản" : "Account name", defaultQuoteBank.accountName],
          [lang === "vi" ? "Số tài khoản" : "Account number", defaultQuoteBank.accountNumber],
          ["Routing Number", "062005690"],
          [lang === "vi" ? "Mã SWIFT" : "SWIFT code", "UPNBUS44"],
        ] },
        { title: lang === "vi" ? "CHUYỂN TIỀN ACH (ACH TRANSFER)" : "ACH TRANSFER", rows: [
          [lang === "vi" ? "Tài khoản" : "Account", defaultQuoteBank.accountName],
          [lang === "vi" ? "Số tài khoản" : "Account number", defaultQuoteBank.accountNumber],
          ["Routing Number", defaultQuoteBank.routingNumber],
        ] },
      ] : undefined,
    },
    payment: paymentSummary ? { rows: paymentRows, error: paymentSummary.error } : null,
    missing: [...missing],
  };
}

/** Tên dòng chi phí của một mặt hàng: STT kèm dòng đầu của quy cách. */
export function quoteItemFeeLabel(lang: QuoteLang, stt: string, spec: string | undefined): string {
  const head = spec?.trim().split("\n")[0]?.slice(0, 40) ?? "";
  const prefix = lang === "en" ? `Item ${stt}` : `Mặt hàng ${stt}`;
  return head ? `${prefix} - ${head}` : prefix;
}

/** Bản ghi báo giá (hoặc bản nháp trong editor) đủ thông tin để dựng bản in. */
export type QuoteSheetSource = QuoteSheetCustomer & { code: string; notes: QuoteNotes; bank: QuoteBank; customerKind?: string | null; shippingMode?: "AIR" | "SEA" | null; logisticsClass?: string | null; issuedOn?: string | null };

export function quoteSheetInputOf(source: QuoteSheetSource, order: QuoteOrder, lang?: QuoteLang, issuedOn?: string | null): QuoteSheetInput {
  return {
    customer: source,
    showPricing: source.customerKind !== "LOGISTICS" || order.insurance === true,
    lines: order.lines,
    shippingMode: source.shippingMode,
    logisticsClass: source.logisticsClass,
    currency: order.currency,
    priceColumns: order.priceColumns,
    notes: source.notes,
    bank: source.bank,
    code: source.code,
    orderName: order.name,
    issuedOn: issuedOn ?? source.issuedOn,
    lang,
  };
}

/** Tên file tải về: mã báo giá, tên mẫu và ngôn ngữ. */
export function quoteFileBase(code: string, orderName: string, lang: QuoteLang = "vi"): string {
  return `${code || "bao-gia"}${orderName ? `-${orderName}` : ""}-${lang}`;
}

export function safeQuoteFilename(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim();
  return cleaned || "bao-gia";
}
