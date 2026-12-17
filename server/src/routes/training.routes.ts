import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/async-handler";
import { AppError } from "../lib/errors";
import { requirePermission } from "../middlewares/authorize";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";

const kindOf = (value: unknown) => {
  if (value === "programs") return "PROGRAM" as const;
  if (value === "documents") return "DOCUMENT" as const;
  throw new AppError(400, "VALIDATION", "Loại đào tạo không hợp lệ");
};

const fileSchema = z.object({
  publicId: z.string().trim().min(1).max(500),
  resourceType: z.enum(["image", "raw"]),
  fileName: z.string().trim().min(1).max(255),
  size: z.number().int().nonnegative(),
  mimeType: z.string().max(120),
});
const bodySchema = z.object({
  title: z.string().trim().min(1, "Nhập tiêu đề").max(200),
  description: z.string().trim().max(5000).default(""),
  file: fileSchema.nullable().optional(),
}).strict();

/** Đào tạo: mọi tài khoản xem được, chỉ Admin thêm/sửa/xóa. */
export function trainingRoutes(container: AppContainer) {
  const router = Router();
  router.use(container.authenticate);
  const repo = () => {
    if (!container.training) throw new AppError(503, "UNAVAILABLE", "Chưa cấu hình cơ sở dữ liệu");
    return container.training;
  };
  const admin = requirePermission("user.role.assign");
  router.get("/:kind", asyncHandler(async (req, res) => {
    res.json({ items: await repo().list(kindOf(req.params.kind)) });
  }));
  router.post("/:kind", admin, validate({ body: bodySchema }), asyncHandler(async (req, res) => {
    res.status(201).json({ item: await repo().create(kindOf(req.params.kind), req.body, req.user?.name ?? "") });
  }));
  router.put("/:kind/:id", admin, validate({ body: bodySchema }), asyncHandler(async (req, res) => {
    kindOf(req.params.kind);
    const item = await repo().update(String(req.params.id), req.body);
    if (!item) throw new AppError(404, "NOT_FOUND", "Không tìm thấy mục đào tạo");
    res.json({ item });
  }));
  router.delete("/:kind/:id", admin, asyncHandler(async (req, res) => {
    kindOf(req.params.kind);
    if (!(await repo().remove(String(req.params.id)))) throw new AppError(404, "NOT_FOUND", "Không tìm thấy mục đào tạo");
    res.status(204).end();
  }));
  return router;
}
