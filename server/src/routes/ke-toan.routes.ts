import { Router } from "express";
import { confirmUsTransferSchema, createUsTransferSchema } from "@speego/shared";
import { createReceivingAccountSchema, createInternalExpenseSchema, createLedgerEntrySchema, createPaymentRequestSchema, createPayrollSchema, createReceiptRequestSchema, confirmReceiptSchema, createPaymentRecipientSchema, updatePayrollSchema, createStatementSchema, reconcileLedgerEntrySchema, expectedDatesSchema } from "@speego/shared";
import { asyncHandler } from "../lib/async-handler";
import { requirePermission } from "../middlewares/authorize";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";

export function keToanRoutes(container: AppContainer) {
  const router = Router();
  const keToan = container.keToanController;
  router.use(container.authenticate);

  router.get("/receiving-accounts", requirePermission("ledger.read"), asyncHandler(keToan.listReceivingAccounts));
  router.post("/receiving-accounts", requirePermission("ledger.write"), validate({ body: createReceivingAccountSchema }), asyncHandler(keToan.createReceivingAccount));
  router.get("/ledger", requirePermission("ledger.read"), asyncHandler(keToan.listLedger));
  router.get("/ledger-report", requirePermission("ledger.read"), asyncHandler(keToan.listLedgerReport));
  router.get("/contract-finance", requirePermission("ledger.read"), asyncHandler(keToan.listContractFinance));
  router.patch("/contracts/:id/expected-dates", requirePermission("ledger.write"), validate({ body: expectedDatesSchema }), asyncHandler(keToan.setExpectedDates));
  router.get("/cashflow", requirePermission("ledger.read"), asyncHandler(keToan.cashflow));
  router.post("/ledger", requirePermission("ledger.write"), validate({ body: createLedgerEntrySchema }), asyncHandler(keToan.createLedger));
  router.patch("/ledger/:id", requirePermission("ledger.write"), validate({ body: createLedgerEntrySchema }), asyncHandler(keToan.updateLedger));
  router.delete("/ledger/:id", requirePermission("ledger.write"), asyncHandler(keToan.deleteLedger));
  router.post("/ledger/:id/reconcile", requirePermission("ledger.write"), validate({ body: reconcileLedgerEntrySchema }), asyncHandler(keToan.reconcileLedger));
  router.get("/ledger-counterparties", requirePermission("ledger.read"), asyncHandler(keToan.listLedgerCounterparties));
  router.get("/ledger-orders", requirePermission("ledger.read"), asyncHandler(keToan.listLedgerOrders));
  router.get("/statements", requirePermission("ledger.read"), asyncHandler(keToan.listStatements));
  router.post("/statements", requirePermission("ledger.write"), validate({ body: createStatementSchema }), asyncHandler(keToan.createStatement));

  router.get("/payment-orders", requirePermission("payment.create"), asyncHandler(keToan.listPaymentOrders));
  router.get("/receipts", requirePermission("payment.read"), asyncHandler(keToan.listReceipts));
  router.post("/receipts", requirePermission("payment.create"), validate({ body: createReceiptRequestSchema }), asyncHandler(keToan.createReceipt));
  router.patch("/receipts/:id", requirePermission("payment.create"), validate({ body: createReceiptRequestSchema }), asyncHandler(keToan.updateReceipt));
  router.delete("/receipts/:id", requirePermission("payment.create"), asyncHandler(keToan.deleteReceipt));
  router.post("/receipts/:id/confirm", requirePermission("payment.create"), validate({ body: confirmReceiptSchema }), asyncHandler(keToan.confirmReceipt));
  router.get("/us/transfers", requirePermission("payment.read"), asyncHandler(keToan.listUsTransfers));
  router.post("/us/transfers", requirePermission("payment.create"), validate({ body: createUsTransferSchema }), asyncHandler(keToan.createUsTransfer));
  router.patch("/us/transfers/:id", requirePermission("payment.create"), validate({ body: createUsTransferSchema }), asyncHandler(keToan.updateUsTransfer));
  router.delete("/us/transfers/:id", requirePermission("payment.create"), asyncHandler(keToan.deleteUsTransfer));
  router.post("/us/transfers/:id/confirm", requirePermission("payment.create"), validate({ body: confirmUsTransferSchema }), asyncHandler(keToan.confirmUsTransfer));
  router.get("/us/recipients", requirePermission("payment.create"), asyncHandler(keToan.listUsRecipients));
  router.post("/us/recipients", requirePermission("payment.create"), validate({ body: createPaymentRecipientSchema }), asyncHandler(keToan.createUsRecipient));
  router.get("/payment-recipients", requirePermission("payment.create"), asyncHandler(keToan.listPaymentRecipients));
  router.post("/payment-recipients", requirePermission("payment.create"), validate({ body: createPaymentRecipientSchema }), asyncHandler(keToan.createPaymentRecipient));
  router.get("/payment-employees", requirePermission("payment.create"), asyncHandler(keToan.listPaymentEmployees));
  router.get("/payments", requirePermission("payment.read"), asyncHandler(keToan.listPayments));
  router.post("/payments", requirePermission("payment.create"), validate({ body: createPaymentRequestSchema }), asyncHandler(keToan.createPayment));

  router.get("/payroll-employees", requirePermission("payroll.write"), asyncHandler(keToan.listPaymentEmployees));
  router.get("/payroll", requirePermission("payroll.read"), asyncHandler(keToan.listPayroll));
  router.patch("/payroll/:id", requirePermission("payroll.write"), validate({ body: updatePayrollSchema }), asyncHandler(keToan.updatePayroll));
  router.post("/payroll", requirePermission("payroll.write"), validate({ body: createPayrollSchema }), asyncHandler(keToan.createPayroll));

  router.get("/expenses", requirePermission("expense.read"), asyncHandler(keToan.listExpenses));
  router.post("/expenses", requirePermission("expense.write"), validate({ body: createInternalExpenseSchema }), asyncHandler(keToan.createExpense));
  return router;
}
