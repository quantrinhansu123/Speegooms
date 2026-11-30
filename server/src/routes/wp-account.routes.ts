import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AppContainer } from "../container";
import { asyncHandler } from "../lib/async-handler";
import { requirePermission, requireAnyPermission } from "../middlewares/authorize";
import { AppError } from "../lib/errors";

export function wpAccountRoutes(container:AppContainer) {
  const router=Router();
  router.get("/dispatch-outbox",asyncHandler(async(req,res)=>{
    const expected=container.env.CRON_SECRET;
    const supplied=req.header("authorization")?.replace(/^Bearer\s+/i,"")??"";
    if(!expected)throw new AppError(503,"UNAVAILABLE","Chưa cấu hình CRON_SECRET");
    const actualBytes=Buffer.from(supplied),expectedBytes=Buffer.from(expected);
    if(actualBytes.length!==expectedBytes.length||!timingSafeEqual(actualBytes,expectedBytes))throw new AppError(401,"UNAUTHENTICATED","Không xác thực được cron");
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.dispatchPending());
  }));
  router.use(container.authenticate);
  const id=(value:unknown)=>{const parsed=z.string().uuid().safeParse(value);if(!parsed.success)throw new AppError(400,"VALIDATION_ERROR","Mã hợp đồng không hợp lệ");return parsed.data;};
  router.get("/:id",requirePermission("contract.read"),asyncHandler(async(req,res)=>{
    if(!req.user)throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.status(req.user,id(req.params.id)));
  }));
  router.post("/:id/retry",requireAnyPermission(["contract.create","contract.ops"]),asyncHandler(async(req,res)=>{
    if(!req.user)throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.retry(req.user,id(req.params.id)));
  }));
  return router;
}
