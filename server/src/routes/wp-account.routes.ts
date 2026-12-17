import { Router } from "express";
import { z } from "zod";
import type { AppContainer } from "../container";
import { asyncHandler } from "../lib/async-handler";
import { requirePermission, requireAnyPermission } from "../middlewares/authorize";
import { AppError } from "../lib/errors";

export function wpAccountRoutes(container:AppContainer) {
  const router=Router();
  router.use(container.authenticate);
  router.post("/password",requirePermission("user.role.assign"),asyncHandler(async(req,res)=>{
    const input=z.object({phone:z.string().min(1).max(32),password:z.string().min(8).max(128)}).strict().parse(req.body);
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.resetCustomerPassword(input.phone,input.password));
  }));
  const id=(value:unknown)=>{const parsed=z.string().uuid().safeParse(value);if(!parsed.success)throw new AppError(400,"VALIDATION_ERROR","Mã hợp đồng không hợp lệ");return parsed.data;};
  router.get("/:id/potentials",requireAnyPermission(["contract.create","contract.ops"]),asyncHandler(async(req,res)=>{
    if(!req.user)throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    const search=z.string().trim().max(100).parse(req.query.search ?? "");
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.potentials(req.user,id(req.params.id),search));
  }));
  router.post("/:id/create",requireAnyPermission(["contract.create","contract.ops"]),asyncHandler(async(req,res)=>{
    if(!req.user)throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    const input=z.object({potentialId:z.string().uuid(),lane:z.enum(["vn","global"])}).strict().parse(req.body);
    res.setHeader("Cache-Control","private, no-store");res.json(await container.wpAccounts.createForPotential(req.user,id(req.params.id),input.potentialId,input.lane));
  }));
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
