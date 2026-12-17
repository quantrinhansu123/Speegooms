import { createHmac, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { AppError } from "../lib/errors";
import type { AppContainer } from "../container";

/** Signed server-to-server lookup. The phone is sent in the JSON body, never in a URL. */
export function customerOrdersRoutes(container: AppContainer) {
  const router = Router();
  router.use(rateLimit({ windowMs:60_000, limit:120, standardHeaders:true, legacyHeaders:false }));

  router.post("/password-reset-request", asyncHandler(async (req, res) => {
    const secret = container.env.CUSTOMER_ORDERS_API_SECRET;
    if (!secret) throw new AppError(503, "UNAVAILABLE", "Dá»‹ch vá»¥ yÃªu cáº§u Ä‘áº·t láº¡i máº­t kháº©u chÆ°a Ä‘Æ°á»£c cáº¥u hÃ¬nh");
    const input = z.object({ phone: z.string().regex(/^\d{8,15}$/), operation: z.literal("password_reset_request") }).strict().safeParse(req.body);
    if (!input.success) throw new AppError(400, "VALIDATION_ERROR", "YÃªu cáº§u khÃ´ng há»£p lá»‡");

    const timestamp = req.get("x-speego-timestamp") ?? "";
    const signature = req.get("x-speego-signature") ?? "";
    const seconds = Number(timestamp);
    if (req.get("x-speego-version") !== "2" || !/^\d{10}$/.test(timestamp) || !Number.isSafeInteger(seconds)
      || Math.abs(Math.floor(Date.now() / 1000) - seconds) > 60 || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new AppError(401, "UNAUTHENTICATED", "YÃªu cáº§u khÃ´ng há»£p lá»‡");
    }
    const signed = `${timestamp}.${JSON.stringify([input.data.phone, input.data.operation, "", "", ""])}`;
    const expected = createHmac("sha256", secret).update(signed).digest();
    const received = Buffer.from(signature, "hex");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new AppError(401, "UNAUTHENTICATED", "YÃªu cáº§u khÃ´ng há»£p lá»‡");
    }

    await container.wpAccounts.notifyPasswordResetRequest(input.data.phone);
    res.setHeader("Cache-Control", "no-store, private");
    res.status(202).json({ accepted: true });
  }));

  router.post("/", asyncHandler(async (req, res) => {
    const secret = container.env.CUSTOMER_ORDERS_API_SECRET;
    if (!secret) throw new AppError(503, "UNAVAILABLE", "Tra cứu đơn hàng khách chưa được cấu hình");

    const rawPhone = req.body?.phone;
    const phone = typeof rawPhone === "string" ? rawPhone.replace(/\D/g, "") : "";
    if (phone.length < 8 || phone.length > 15) throw new AppError(400, "VALIDATION_ERROR", "Số điện thoại không hợp lệ");

    const timestamp = req.get("x-speego-timestamp") ?? "";
    const signature = req.get("x-speego-signature") ?? "";
    const seconds = Number(timestamp);
    if (!/^\d{10}$/.test(timestamp) || !Number.isSafeInteger(seconds) || Math.abs(Math.floor(Date.now() / 1000) - seconds) > 60 || !/^[a-f0-9]{64}$/i.test(signature)) {
      throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu tra cứu không hợp lệ");
    }

    const operation = req.body?.operation ?? "orders";
    const contractId = req.body?.contractId ?? "";
    const requestId = req.body?.requestId ?? "";
    const message = req.body?.message ?? "";
    if (!["orders","feedback.list","feedback.create"].includes(operation) ||
        ![contractId,requestId,message].every(value => typeof value === "string")) {
      throw new AppError(400,"VALIDATION_ERROR","Yêu cầu không hợp lệ");
    }
    const v2 = req.get("x-speego-version") === "2";
    if (operation !== "orders" && !v2) throw new AppError(401,"UNAUTHENTICATED","Yêu cầu cần chữ ký phiên bản mới");
    const raw = (req as typeof req & { customerSignedBody?: string }).customerSignedBody;
    const original = raw ? JSON.parse(raw) : req.body;
    const signed = v2 ? `${timestamp}.${JSON.stringify([phone, original.operation ?? "orders", original.contractId ?? "", original.requestId ?? "", original.message ?? ""])}` : `${timestamp}.${phone}`;
    const expected = createHmac("sha256", secret).update(signed).digest();
    const received = Buffer.from(signature, "hex");
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      throw new AppError(401, "UNAUTHENTICATED", "Yêu cầu tra cứu không hợp lệ");
    }

    res.setHeader("Cache-Control", "no-store, private");
    if (operation !== "orders") {
      if (!z.string().uuid().safeParse(contractId).success) throw new AppError(400,"VALIDATION_ERROR","Mã hợp đồng không hợp lệ");
      if (operation === "feedback.list") {
        res.json({feedback:await container.customerFeedback.customerList(phone,contractId)});
      } else {
        if (!z.string().uuid().safeParse(requestId).success || !message.trim() || message.length > 2000) {
          throw new AppError(400,"VALIDATION_ERROR","Phản hồi phải từ 1 đến 2000 ký tự và có mã yêu cầu hợp lệ");
        }
        const result = await container.customerFeedback.create(phone,contractId,message.trim(),requestId);
        res.status(result.created ? 201 : 200).json({feedbackId:result.id});
      }
      return;
    }
    await container.crmController.customerOrdersByPhone(req, res);
  }));
  return router;
}
