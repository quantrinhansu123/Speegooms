import { Router } from "express";
import { z } from "zod";
import type { AppContainer } from "../container";
import { asyncHandler } from "../lib/async-handler";
import { requirePermission } from "../middlewares/authorize";
import { AppError } from "../lib/errors";

export function customerFeedbackStaffRoutes(container: AppContainer) {
  const uuid=(value:unknown)=>{
    const parsed=z.string().uuid().safeParse(value);
    if(!parsed.success)throw new AppError(400,"VALIDATION_ERROR","Mã phản hồi hoặc hợp đồng không hợp lệ");
    return parsed.data;
  };
  const router=Router();
  router.use(container.authenticate);
  router.get("/:contractId/feedback",requirePermission("contract.read"),asyncHandler(async(req,res)=>{
    const id=uuid(req.params.contractId);
    if(!req.user) throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    res.json({feedback:await container.customerFeedback.staffList(req.user,id)});
  }));
  router.patch("/:contractId/feedback/:id",requirePermission("contract.ops"),asyncHandler(async(req,res)=>{
    const contractId=uuid(req.params.contractId);
    const id=uuid(req.params.id);
    const parsed=z.object({reply:z.string().trim().max(2000),status:z.enum(["moi","dang-xu-ly","da-xu-ly"])}).safeParse(req.body);
    if(!parsed.success)throw new AppError(400,"VALIDATION_ERROR","Nội dung hoặc trạng thái phản hồi không hợp lệ");
    const body=parsed.data;
    if(!req.user) throw new AppError(401,"UNAUTHENTICATED","Chưa đăng nhập");
    await container.customerFeedback.update(req.user,contractId,id,body.reply,body.status);
    res.status(204).end();
  }));
  return router;
}
