import { Router } from "express";
import { changePasswordSchema, loginSchema } from "@speego/shared";
import { expandExtraRole } from "@speego/shared";
import { AppError } from "../lib/errors";
import { signHrmSsoToken } from "../lib/hrm-sso";
import { asyncHandler } from "../lib/async-handler";
import { loginRateLimit } from "../middlewares/rate-limit";
import { validate } from "../middlewares/validate";
import type { AppContainer } from "../container";

const hrmRoles = new Set(["admin", "ban-gd", "hcns"]);

export function authRoutes(container: AppContainer) {
  const router = Router();
  const { authController: auth, authenticate } = container;
  router.post("/login", loginRateLimit, validate({ body: loginSchema }), asyncHandler(auth.login));
  router.post("/password", authenticate, loginRateLimit, validate({ body: changePasswordSchema }), asyncHandler(auth.changePassword));
  router.post("/logout", asyncHandler(auth.logout));
  router.get("/me", authenticate, auth.me);
  router.post("/hrm-sso", authenticate, asyncHandler(async (req, res) => {
    const user = req.user;
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "Chưa đăng nhập");
    const roles = [user.role, ...(user.extraRoles ?? []).map(expandExtraRole)];
    if (!roles.some((role) => hrmRoles.has(role))) throw new AppError(403, "FORBIDDEN", "Không có quyền mở HRM");
    const secret = container.env.HRM_SSO_PRIVATE_KEY;
    // Chưa cấu hình khóa: mở trang đăng nhập HRM như cũ.
    const url = secret ? `${container.env.HRM_URL}/sso#token=${signHrmSsoToken(secret, user.email)}` : `${container.env.HRM_URL}/`;
    res.status(200).json({ url });
  }));
  return router;
}
