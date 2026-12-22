import { Router } from "express";
import type { AppContainer } from "../container";
import { asyncHandler } from "../lib/async-handler";
export function marketingRoutes(c: AppContainer) {
  const r = Router(); r.use(c.authenticate);
  r.get("/", asyncHandler(c.marketingController.list));
  r.get("/target-report", asyncHandler(c.marketingController.targetReport));
  r.get("/mkt-report", asyncHandler(c.marketingController.mktReport));
  r.get("/mkt-report/members", asyncHandler(c.marketingController.mktReportMembers));
  r.get("/mkt-report/suggestions", asyncHandler(c.marketingController.mktReportSuggestions));
  r.post("/mkt-report", asyncHandler(c.marketingController.createMktReport));
  r.put("/mkt-report/:id", asyncHandler(c.marketingController.updateMktReport));
  r.delete("/mkt-report/:id", asyncHandler(c.marketingController.deleteMktReport));
  r.get("/manual-reports/:kind", asyncHandler(c.marketingController.manualReportList));
  r.post("/manual-reports/:kind", asyncHandler(c.marketingController.createManualReport));
  r.put("/manual-reports/:kind/:id", asyncHandler(c.marketingController.updateManualReport));
  r.delete("/manual-reports/:kind/:id", asyncHandler(c.marketingController.deleteManualReport));
  r.get("/settings", asyncHandler(c.marketingController.settings));
  r.put("/settings", asyncHandler(c.marketingController.saveSettings));
  r.get("/tasks/:id", asyncHandler(c.marketingController.task));
  r.post("/tasks", asyncHandler(c.marketingController.saveTasks));
  r.post("/reports", asyncHandler(c.marketingController.saveReports));
  return r;
}
