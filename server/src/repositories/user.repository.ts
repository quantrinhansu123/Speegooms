import type { Role, UpdateUserInput, UserAssignments } from "@speego/shared";
import type { UserRecord } from "../models/user.model";

/** Cổng đọc user. Auth phụ thuộc interface này, không phụ thuộc Postgres .*/
export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  ping(): Promise<void>;
}

/** Ghi tài khoản cho seed, quản trị và đổi mật khẩu cá nhân. */
export interface UserDirectory {
  create(user: UserRecord): Promise<void>;
  update(id: string, input: UpdateUserInput): Promise<UserRecord | null>;
  /** Đếm đơn đang phụ trách: khách tiềm năng, báo giá được chia, data khách hàng. */
  assignments(id: string): Promise<UserAssignments>;
  /** Xóa tài khoản; nếu có transferTo thì chuyển mọi đơn đang phụ trách sang người đó trong cùng một giao dịch. */
  delete(id: string, transferTo?: string): Promise<boolean>;
  changePassword(id: string, currentHash: string, nextHash: string): Promise<boolean>;
  upsert(user: UserRecord): Promise<void>;
  list(): Promise<UserRecord[]>;
  updateRole(id: string, role: Role): Promise<UserRecord | null>;
}
