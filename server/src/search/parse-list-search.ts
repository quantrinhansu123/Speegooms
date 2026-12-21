import {
  customerKindSchema,
  customerTypeSchema,
  expenseStatuses,
  leadSourceSchema,
  ledgerCategories,
  ledgerReportGroups,
  listSearchSchema,
  messageClassificationSchema,
  messageProcessingOptions,
  messageDemandSchema,
  opsStatusOptions,
  paymentPayeeKinds,
  paymentPurposes,
  paymentStatuses,
  potentialStatusSchema,
  quoteStatusSchema,
  contractQuoteStatusSchema,
  type ListSearch,
  type LedgerReportGroup,
} from "@speego/shared";
import type { Request } from "express";
import { AppError } from "../lib/errors";
import type { ContractListSearch, MessageListSearch, PotentialListSearch, QuoteListSearch } from "./crm-list-search";
import type { ExpenseListSearch, PaymentListSearch, PayrollListSearch, LedgerListSearch } from "./ke-toan-list-search";

const messageStatuses = ["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST", "DORMANT"] as const;
const accountingStatuses = ["DA_HOAN_THANH_COC", "DA_HOAN_THANH_THANH_TOAN", "CHUA_HOAN_THANH_COC", "CHUA_HOAN_THANH_THANH_TOAN"] as const;
const quoteDesks = ["sourcing", "logistics"] as const;

function queryText(req: Request, key: string): string {
  const raw = req.query[key];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value : "";
}

function oneOf(req: Request, key: string, allowed: readonly string[]): string {
  const value = queryText(req, key).trim();
  if (!value) return "";
  if (!allowed.includes(value)) throw new AppError(400, "VALIDATION_ERROR", "Bộ lọc không hợp lệ");
  return value;
}

function saleIdFilter(req: Request): { saleId?: string } {
  const value = queryText(req, "saleId").trim();
  if (!value) return {};
  if (!/^[\w.-]{1,64}$/.test(value)) throw new AppError(400, "VALIDATION_ERROR", "Bộ lọc không hợp lệ");
  return { saleId: value };
}

function readListSearch(req: Request): ListSearch {
  const parsed = listSearchSchema.safeParse({
    q: queryText(req, "q"),
    from: queryText(req, "from"),
    to: queryText(req, "to"),
  });
  if (!parsed.success) {
    throw new AppError(400, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Bộ lọc không hợp lệ");
  }
  return parsed.data;
}

export function readMessageSearch(req: Request): MessageListSearch {
  return {
    ...readListSearch(req),
    status: oneOf(req, "status", messageStatuses),
    classification: oneOf(req, "classification", messageClassificationSchema.options),
    demand: oneOf(req, "demand", messageDemandSchema.options),
    customerType: oneOf(req, "customerType", customerTypeSchema.options),
    market: queryText(req, "market").trim(),
    saleName: queryText(req, "saleName").trim().slice(0, 2000),
    processingStatus: oneOf(req, "processingStatus", messageProcessingOptions.map(([value]) => value)),
  };
}

export function readPotentialSearch(req: Request): PotentialListSearch {
  return {
    ...readListSearch(req),
    source: oneOf(req, "source", leadSourceSchema.options),
    potential: oneOf(req, "potential", potentialStatusSchema.options),
    customerKind: oneOf(req, "customerKind", customerKindSchema.options),
    customerType: oneOf(req, "customerType", customerTypeSchema.options),
    ...saleIdFilter(req),
  };
}

export function readQuoteSearch(req: Request): QuoteListSearch {
  return {
    ...readListSearch(req),
    quoteStatus: oneOf(req, "quoteStatus", quoteStatusSchema.options),
    contractStatus: oneOf(req, "contractStatus", contractQuoteStatusSchema.options),
    mode: oneOf(req, "mode", ["AIR", "LCL", "FCL"]),
    customerKind: oneOf(req, "customerKind", customerKindSchema.options),
    ...saleIdFilter(req),
  };
}

export function readQuoteDeskFilter(req: Request): "" | "sourcing" | "logistics" {
  const value = oneOf(req, "deskFilter", quoteDesks);
  return value === "sourcing" || value === "logistics" ? value : "";
}

export function readPaymentSearch(req: Request): PaymentListSearch {
  return {
    ...readListSearch(req),
    status: oneOf(req, "status", paymentStatuses),
    payeeKind: oneOf(req, "payeeKind", paymentPayeeKinds),
    purpose: oneOf(req, "purpose", paymentPurposes),
  };
}

export function readPayrollSearch(req: Request): PayrollListSearch {
  return { ...readListSearch(req), department: queryText(req, "department").trim().slice(0, 120) };
}

export function readLedgerScope(req: Request) {
  const scope = oneOf(req, "scope", ["internal", "internal-us", "offset", "bank"]);
  return { internal: scope === "internal", internalUs: scope === "internal-us", offset: scope === "offset", bank: scope === "bank" };
}

export function readLedgerSearch(req: Request): LedgerListSearch {
  const reportMonth = queryText(req, "reportMonth").trim();
  if (reportMonth && reportMonth !== "missing" && !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(reportMonth)) {
    throw new AppError(400, "VALIDATION_ERROR", "Tháng báo cáo không hợp lệ");
  }
  return { ...readListSearch(req), kind: oneOf(req, "kind", ["THU", "CHI"]), category: oneOf(req, "category", ledgerCategories),
    dateField: oneOf(req, "dateField", ["transaction"]), counterparty: queryText(req, "counterparty").trim().slice(0, 4000),
    receivingAccount: queryText(req, "receivingAccount").trim().slice(0, 205), ...readLedgerScope(req),
    reportMonth, customerKey: queryText(req, "customerKey").trim() };
}

export function readLedgerReportGroup(req: Request): LedgerReportGroup {
  return (oneOf(req, "group", ledgerReportGroups) || "month") as LedgerReportGroup;
}

export function readLedgerOrderQuery(req: Request): string {
  return readListSearch(req).q;
}

export function readExpenseSearch(req: Request): ExpenseListSearch {
  return {
    ...readListSearch(req),
    department: queryText(req, "department").trim().slice(0, 120),
    status: oneOf(req, "status", expenseStatuses),
  };
}

export function readContractSearch(req: Request): ContractListSearch {
  const payment = oneOf(req, "payment", ["outstanding"]);
  return {
    ...readListSearch(req),
    opsStatus: oneOf(req, "opsStatus", opsStatusOptions),
    accountingStatus: oneOf(req, "accountingStatus", accountingStatuses),
    customerKind: oneOf(req, "customerKind", ["SOURCING", "LOGISTICS"]),
    ...(payment ? { payment } : {}),
    ...saleIdFilter(req),
  };
}
