import { AsyncLocalStorage } from "node:async_hooks";
import type { Role } from "@speego/shared";

/** Vai trò của người đang gọi API, để can() cộng thêm quyền kiêm nhiệm mà không phải sửa từng nơi gọi. */
export const requestRoles = new AsyncLocalStorage<{ role: Role; extraRoles: readonly Role[] }>();
