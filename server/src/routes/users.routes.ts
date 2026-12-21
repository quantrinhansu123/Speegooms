import { Router } from "express";
import { createUserSchema, editSalesGrantsSchema, updateUserSchema, updateRoleSchema } from "@speego/shared";
import { asyncHandler } from "../lib/async-handler";
import { requirePermission } from "../middlewares/authorize";
import { AppError } from "../lib/errors";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";

export function userRoutes(container: AppContainer) {
  const router = Router();
  const admin = container.userAdminController;
  router.use(container.authenticate);
  router.use(requirePermission("user.role.assign"));
  router.get("/:id/sales-permissions", asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (!container.salesPermissions) throw new AppError(503, "UNAVAILABLE", "Phân quyền theo tài khoản cần kết nối PostgreSQL");
    res.setHeader("Cache-Control", "private, no-store").json(await container.salesPermissions.get(id));
  }));
  router.put("/:id/sales-permissions", validate({ body: editSalesGrantsSchema }), asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    if (!container.salesPermissions) throw new AppError(503, "UNAVAILABLE", "Phân quyền theo tài khoản cần kết nối PostgreSQL");
    if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Chưa đăng nhập");
    await container.salesPermissions.save(id, req.user, req.body);
    res.sendStatus(204);
  }));
  router.post("/", validate({ body: createUserSchema }), asyncHandler(admin.create));
  router.patch("/:id", validate({ body: updateUserSchema }), asyncHandler(admin.update));
  router.get("/:id/assignments", asyncHandler(admin.assignments));
  router.delete("/:id", asyncHandler(admin.delete));
  router.get("/", asyncHandler(admin.list));
  router.patch("/:id/role", validate({ body: updateRoleSchema }), asyncHandler(admin.updateRole));
  return router;
}
