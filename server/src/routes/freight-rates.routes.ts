import { Router } from "express";
import type { AppContainer } from "../container";
import { asyncHandler } from "../lib/async-handler";

export function freightRatesRoutes(container: AppContainer) {
  const router = Router();
  router.use(container.authenticate);
  router.get("/settings", asyncHandler(container.freightRatesController.settings));
  router.put("/settings", asyncHandler(container.freightRatesController.saveSettings));
  return router;
}
