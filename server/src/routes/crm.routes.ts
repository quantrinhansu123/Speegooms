import { exchangeRate } from "../services/exchange-rate.service";
import express, { Router } from "express";
import { z } from "zod";
import { accountingContractSchema, convertMessageSchema, createContractSchema, createDirectContractSchema, createMessageSchema, opsContractSchema, quoteTemplateSchema, reassignQuoteSchema, repeatQuoteSchema, saleContractPaymentSchema, updateMessageSchema, updateMessageProcessingSchema, updatePotentialSchema, updateQuoteOutcomeSchema, updateQuoteSchema, updateSourcingNoteSchema, quoteOrderSchema } from "@speego/shared";
import { asyncHandler } from "../lib/async-handler";
import { requireAnyPermission, requirePermission } from "../middlewares/authorize";
import { requireSalesPermission } from "../middlewares/sales-permissions";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";
import { crmActor } from "../lib/crm-actor";
import { AppError } from "../lib/errors";
import { protectQuoteOriginalPrices } from "../middlewares/quote-original-price";

export function crmRoutes(container: AppContainer) {
  const router = Router();
  const crm = container.crmController;
  router.use(container.authenticate);
  router.use(protectQuoteOriginalPrices);
  router.use((req, _res, next) => req.user
    ? crmActor.run({ ...req.user, teamRead: req.method === "GET" || req.method === "HEAD" }, next)
    : next());
  router.get("/sales", requireSalesPermission("lead.edit", "message.convert", "potential.write"), asyncHandler(crm.listSales));
  router.get("/potentials/:id/history", requireSalesPermission("lead.view", "potential.read"), asyncHandler(crm.potentialHistory));
  router.get("/exchange-rate", requireAnyPermission(["quote.read", "quote.rfq"]), asyncHandler(async (req, res) => {
    const currency = typeof req.query.currency === "string" ? req.query.currency.toUpperCase() : "";
    // Tỷ giá chung do Admin cấu hình; chỉ khi chạy không có database mới dùng nguồn tham khảo.
    if (!container.exchangeRates) { res.json(await exchangeRate(currency)); return; }
    if (!/^[A-Z]{3}$/.test(currency)) throw new AppError(400, "VALIDATION", "Mã tiền tệ không hợp lệ");
    if (currency === "VND") { res.json({ currency, rate: 1, updatedAt: null }); return; }
    const row = (await container.exchangeRates.list()).find((item) => item.currency === currency);
    if (!row) throw new AppError(404, "NOT_FOUND", `Admin chưa cấu hình tỷ giá ${currency}`);
    res.json({ currency, rate: row.rate, updatedAt: row.updatedAt });
  }));
  router.get("/messages", requireSalesPermission("mess.view", "message.read"), asyncHandler(crm.listMessages));
  router.post("/messages", requireSalesPermission("mess.create", "message.write"), validate({ body: createMessageSchema }), asyncHandler(crm.createMessage));
  router.patch("/messages/:id/processing-status", requireSalesPermission("mess.edit", "message.write"), validate({ body: updateMessageProcessingSchema }), asyncHandler(crm.updateMessageProcessing));
  router.patch("/messages/:id", requireSalesPermission("mess.edit", "message.write"), validate({ body: updateMessageSchema }), asyncHandler(crm.updateMessage));
  router.delete("/messages/:id", requirePermission("message.write"), asyncHandler(crm.deleteMessage));
  router.post("/messages/:id/convert", requirePermission("message.convert"), validate({ body: convertMessageSchema }), asyncHandler(crm.convertMessage));
  router.post("/direct-potentials", requireSalesPermission("lead.create"), validate({ body: z.object({ message: createMessageSchema, conversion: convertMessageSchema }).strict() }), asyncHandler(crm.createDirectPotential));
  router.get("/potentials", requireSalesPermission("lead.view", "potential.read"), asyncHandler(crm.listPotentials));
  router.patch("/potentials/:id", requireSalesPermission("lead.edit", "potential.write"), validate({ body: updatePotentialSchema }), asyncHandler(crm.updatePotential));
  router.put("/potentials/:id/order", requireSalesPermission("lead.edit", "potential.write"), validate({ body: z.object({ order: quoteOrderSchema }) }), asyncHandler(crm.savePotentialOrder));
  router.delete("/potentials/:id", requirePermission("potential.write"), asyncHandler(crm.deletePotential));
  router.get("/potentials/:id/tracking", requireAnyPermission(["quote.read", "quote.rfq"]), asyncHandler(crm.getQuoteTracking));
  router.get("/quote-potential-options", requireSalesPermission("quote.create"), asyncHandler(crm.quotePotentialOptions));
  router.post("/potentials/:id/quotes", requireSalesPermission("quote.create", "quote.request"), asyncHandler(crm.requestQuote));
  router.post("/potentials/:id/repeat-quote", requireSalesPermission("quote.create", "quote.request"), validate({ body: repeatQuoteSchema }), asyncHandler(crm.requestRepeatQuote));
  router.get("/potentials/:id/logistics-quote", requirePermission("quote.read"), asyncHandler(crm.potentialLogisticsQuote));
  router.get("/quotes", requirePermission("quote.read"), asyncHandler(crm.listQuotes));
  router.get("/quotes/:id/contract-source", requireSalesPermission("contract.create", "contract.create"), asyncHandler(crm.contractSource));
  router.get("/rfq-quotes", requireSalesPermission("quote.view", "quote.rfq"), asyncHandler(crm.listRfqQuotes));
  router.patch("/rfq-quotes/:id", requirePermission("quote.request"), validate({ body: reassignQuoteSchema }), asyncHandler(crm.reassignRfqQuote));
  router.delete("/rfq-quotes/:id", requirePermission("quote.request"), asyncHandler(crm.deleteRfqQuote));
  router.post("/quotes/:id/logistics", requirePermission("quote.logistics"), asyncHandler(crm.requestLogisticsQuote));
  router.post("/quotes/:id/handoff-logistics", requirePermission("quote.request"), asyncHandler(crm.handoffLogisticsOrder));
  router.post("/quotes/:id/handoff-sourcing", requirePermission("quote.request"), asyncHandler(crm.handoffSourcingOrder));
  router.patch("/quotes/:id/outcome", requireSalesPermission("quote.outcome", "quote.request"), validate({ body: updateQuoteOutcomeSchema }), asyncHandler(crm.updateQuoteOutcome));
  router.patch("/quotes/:id", requireSalesPermission("quote.edit", "quote.ops", "quote.content"), validate({ body: updateQuoteSchema }), asyncHandler(crm.updateQuote));
  router.patch("/quotes/:id/sourcing-note", requirePermission("quote.ops"), validate({ body: updateSourcingNoteSchema }), asyncHandler(crm.updateSourcingNote));
  router.post("/quotes/:id/send", requirePermission("quote.ops"), validate({ body: updateQuoteSchema }), asyncHandler(crm.sendQuote));
  router.post("/quotes/:id/return", requirePermission("quote.return"), asyncHandler(crm.returnQuote));
  router.get("/quote-templates", requirePermission("quote.read"), asyncHandler(crm.listQuoteTemplates));
  router.post("/quote-templates", requirePermission("quote.ops"), validate({ body: quoteTemplateSchema }), asyncHandler(crm.createQuoteTemplate));
  router.patch("/quote-templates/:id", requirePermission("quote.ops"), validate({ body: quoteTemplateSchema }), asyncHandler(crm.updateQuoteTemplate));
  router.delete("/quote-templates/:id", requirePermission("quote.ops"), asyncHandler(crm.deleteQuoteTemplate));
  router.get("/contracts", requireSalesPermission("contract.view", "contract.read"), asyncHandler(crm.listContracts));
  router.post("/contracts", requireSalesPermission("contract.create", "contract.create"), validate({ body: createDirectContractSchema }), asyncHandler(crm.createDirectContract));
  router.post("/quotes/:id/contract", requireSalesPermission("contract.create", "contract.create"), validate({ body: createContractSchema }), asyncHandler(crm.createContract));
  router.patch("/contracts/:id/ops", requirePermission("contract.ops"), validate({ body: opsContractSchema }), asyncHandler(crm.updateOpsContract));
  router.patch("/contracts/:id/accounting", requirePermission("contract.accounting"), validate({ body: accountingContractSchema }), asyncHandler(crm.updateAccountingContract));
  router.post("/contracts/:id/accounting-feedback", requirePermission("contract.accounting"), validate({ body: z.object({ message: z.string().trim().min(1).max(1000) }) }), asyncHandler(crm.sendAccountingFeedback));
  router.patch("/contracts/:id/direct", requireSalesPermission("contract.edit", "contract.create"), validate({ body: createDirectContractSchema }), asyncHandler(crm.updateDirectContract));
  router.patch("/contracts/:id/commercial", requireSalesPermission("contract.edit", "contract.create"), validate({ body: saleContractPaymentSchema }), asyncHandler(crm.updateCommercialContract));
  router.get("/contracts/:id/documents", requireSalesPermission("contract.view", "contract.read"), asyncHandler(crm.listContractDocuments));
  router.post("/contracts/:id/documents", requireAnyPermission(["contract.create", "contract.ops", "contract.accounting"]), validate({ body: z.object({ name: z.string().trim().min(1).max(180), mimeType: z.string().trim().min(1).max(120), size: z.number().int().positive().max(10_000_000), url: z.string().url().max(2048), publicId: z.string().trim().min(1).max(512), resourceType: z.enum(["image", "raw"]), creatorGroup: z.enum(["sale", "ops", "accounting"]), kind: z.enum(["tai_lieu", "ho_so"]).optional() }) }), asyncHandler(crm.createContractDocument));
  router.delete("/contracts/:id/documents/:documentId", requireAnyPermission(["contract.create", "contract.ops", "contract.accounting"]), asyncHandler(crm.deleteContractDocument));
  router.post("/contracts/:id/resend", requirePermission("contract.resend"), asyncHandler(crm.resendContract));
  router.get("/import/:kind/template", asyncHandler(crm.importTemplate));
  router.post(
    "/import/:kind",
    express.raw({
      type: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"],
      limit: "20mb",
    }),
    asyncHandler(crm.importWorkbook),
  );
  return router;
}
