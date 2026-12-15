import { Router } from "express";
import { z } from "zod";
import { quoteCurrencies } from "@speego/shared";
import { asyncHandler } from "../lib/async-handler";
import { AppError } from "../lib/errors";
import { requirePermission } from "../middlewares/authorize";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";

const setRateSchema = z.object({ rate: z.number().finite().positive("Tỷ giá phải lớn hơn 0").max(10_000_000, "Tỷ giá quá lớn") }).strict();
const foreign = quoteCurrencies.filter((code) => code !== "VND");

/** Tỷ giá chung: mọi tài khoản xem được, chỉ Admin cấu hình. */
export function exchangeRatesRoutes(container: AppContainer) {
  const router = Router();
  router.use(container.authenticate);
  const repo = () => {
    if (!container.exchangeRates) throw new AppError(503, "UNAVAILABLE", "Chưa cấu hình cơ sở dữ liệu");
    return container.exchangeRates;
  };
  router.get("/", asyncHandler(async (_req, res) => {
    const saved = await repo().list();
    res.json({ rates: foreign.map((currency) => saved.find((row) => row.currency === currency) ?? { currency, rate: null, updatedAt: null, updatedBy: "" }) });
  }));
  router.put("/:currency", requirePermission("user.role.assign"), validate({ body: setRateSchema }), asyncHandler(async (req, res) => {
    const currency = String(req.params.currency).toUpperCase();
    if (!foreign.includes(currency as (typeof foreign)[number])) throw new AppError(400, "VALIDATION", "Loại tiền không được hỗ trợ");
    await repo().set(currency, req.body.rate, req.user?.name ?? "");
    res.status(204).end();
  }));
  return router;
}
