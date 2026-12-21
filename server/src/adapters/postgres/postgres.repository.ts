import { randomBytes } from "node:crypto";
import type { Role, UpdateUserInput, UserAssignments } from "@speego/shared";
import type pg from "pg";
import { AppError, InfrastructureError } from "../../lib/errors";
import { hashSessionId, isSessionId } from "../../lib/session-id";
import { toUserRecord, type UserRecord } from "../../models/user.model";
import type { SessionRepository } from "../../repositories/session.repository";
import type { UserDirectory, UserRepository } from "../../repositories/user.repository";

type UserRow = {
  id: string;
  email: string;
  name: string;
  role: string;
  department: string;
  title: string;
  sales_grants: unknown;
  extra_roles: string[] | null;
  password_hash: string;
};

export class PostgresUserRepository implements UserRepository, UserDirectory {
  constructor(private readonly pool: pg.Pool) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.query<UserRow>(
      `select ma_nguoi_dung as id, thu_dien_tu as email, ho_ten as name, vai_tro as role, vai_tro_phu as extra_roles, quyen_sale as sales_grants,
              phong_ban as department, chuc_danh as title, mat_khau_bam as password_hash
       from nguoi_dung
       where thu_dien_tu = $1`,
      [email.trim().toLowerCase()],
    );
    const row = result.rows[0];
    return row ? toUserRecord(row) : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const result = await this.query<UserRow>(
      `select ma_nguoi_dung as id, thu_dien_tu as email, ho_ten as name, vai_tro as role, vai_tro_phu as extra_roles, quyen_sale as sales_grants,
              phong_ban as department, chuc_danh as title, mat_khau_bam as password_hash
       from nguoi_dung
       where ma_nguoi_dung = $1`,
      [id],
    );
    const row = result.rows[0];
    return row ? toUserRecord(row) : null;
  }

  async create(user: UserRecord): Promise<void> {
    await this.query(
      `insert into nguoi_dung (ma_nguoi_dung, thu_dien_tu, ho_ten, vai_tro, phong_ban, chuc_danh, mat_khau_bam, vai_tro_phu)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [user.id, user.email, user.name, user.role, user.department, user.title, user.passwordHash, user.extraRoles ?? []],
    );
  }

  async update(id: string, input: UpdateUserInput): Promise<UserRecord | null> {
    const result = await this.query<UserRow>(
      `update nguoi_dung set thu_dien_tu=$2, ho_ten=$3, vai_tro=$4, phong_ban=$5, chuc_danh=$6, vai_tro_phu=$7
       where ma_nguoi_dung=$1
       returning ma_nguoi_dung as id, thu_dien_tu as email, ho_ten as name, vai_tro as role, vai_tro_phu as extra_roles, quyen_sale as sales_grants,
                 phong_ban as department, chuc_danh as title, mat_khau_bam as password_hash`,
      [id, input.email, input.name, input.role, input.department, input.title, (input.extraRoles ?? []).filter((role) => role !== input.role)],
    );
    return result.rows[0] ? toUserRecord(result.rows[0]) : null;
  }

  async assignments(id: string): Promise<UserAssignments> {
    const result = await this.query<{ potentials: number; quotes: number; data_lanh: number }>(
      `select
         (select count(*) from crm.khach_hang_tiem_nang_viet_nam where nguoi_xu_ly_id = $1 and xoa_luc is null)::int
         + (select count(*) from crm.khach_hang_tiem_nang_global where nguoi_xu_ly_id = $1 and xoa_luc is null)::int as potentials,
         (select count(*) from crm.chia_don where nguoi_nhan_id = $1)::int as quotes,
         (select count(*) from crm.data_lanh where sale_care_id = $1 or intern_id = $1)::int as data_lanh`,
      [id],
    );
    const row = result.rows[0]!;
    return { potentials: row.potentials, quotes: row.quotes, dataLanh: row.data_lanh, total: row.potentials + row.quotes + row.data_lanh };
  }

  async delete(id: string, transferTo?: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      if (transferTo) {
        for (const sql of [
          `update crm.khach_hang_tiem_nang_viet_nam set nguoi_xu_ly_id = $2 where nguoi_xu_ly_id = $1`,
          `update crm.khach_hang_tiem_nang_global set nguoi_xu_ly_id = $2 where nguoi_xu_ly_id = $1`,
          `update crm.chia_don set nguoi_nhan_id = $2 where nguoi_nhan_id = $1`,
          `update crm.data_lanh set sale_care_id = $2 where sale_care_id = $1`,
          `update crm.data_lanh set intern_id = $2 where intern_id = $1`,
        ]) await client.query(sql, [id, transferTo]);
      }
      const result = await client.query(`delete from nguoi_dung where ma_nguoi_dung=$1 returning ma_nguoi_dung`, [id]);
      await client.query("commit");
      return result.rows.length > 0;
    } catch (cause) {
      await client.query("rollback").catch(() => undefined);
      throw cause;
    } finally {
      client.release();
    }
  }

  async changePassword(id: string, currentHash: string, nextHash: string): Promise<boolean> {
    const result = await this.query(
      `update nguoi_dung set mat_khau_bam=$3 where ma_nguoi_dung=$1 and mat_khau_bam=$2 returning ma_nguoi_dung`,
      [id, currentHash, nextHash],
    );
    return result.rows.length > 0;
  }

  async upsert(user: UserRecord): Promise<void> {
    await this.query(
      `insert into nguoi_dung (ma_nguoi_dung, thu_dien_tu, ho_ten, vai_tro, phong_ban, chuc_danh, mat_khau_bam)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (ma_nguoi_dung) do update set
         thu_dien_tu = excluded.thu_dien_tu,
         ho_ten = excluded.ho_ten,
         vai_tro = excluded.vai_tro,
         phong_ban = excluded.phong_ban,
         chuc_danh = excluded.chuc_danh,
         mat_khau_bam = excluded.mat_khau_bam`,
      [user.id, user.email.toLowerCase(), user.name, user.role, user.department, user.title, user.passwordHash],
    );
  }

  async ping(): Promise<void> {
    await this.query("select 1 as ok", []);
  }

  async list(): Promise<UserRecord[]> {
    const result = await this.query<UserRow>(
      `select ma_nguoi_dung as id, thu_dien_tu as email, ho_ten as name, vai_tro as role, vai_tro_phu as extra_roles, quyen_sale as sales_grants,
              phong_ban as department, chuc_danh as title, mat_khau_bam as password_hash
       from nguoi_dung
       order by ho_ten`,
      [],
    );
    return result.rows.map((row) => toUserRecord(row));
  }

  async updateRole(id: string, role: Role): Promise<UserRecord | null> {
    const result = await this.query<UserRow>(
      `update nguoi_dung set vai_tro = $2
       where ma_nguoi_dung = $1
       returning ma_nguoi_dung as id, thu_dien_tu as email, ho_ten as name, vai_tro as role, vai_tro_phu as extra_roles, quyen_sale as sales_grants,
                 phong_ban as department, chuc_danh as title, mat_khau_bam as password_hash`,
      [id, role],
    );
    const row = result.rows[0];
    return row ? toUserRecord(row) : null;
  }

  private async query<T extends pg.QueryResultRow>(sql: string, params: readonly unknown[]): Promise<pg.QueryResult<T>> {
    try {
      return await this.pool.query<T>(sql, [...params]);
    } catch (cause) {
      if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505") {
        throw new AppError(409, "EMAIL_EXISTS", "Email đã được sử dụng");
      }
      throw new InfrastructureError("database query failed", { cause });
    }
  }
}

type SessionRow = { user_id: string; expires_at: Date | string };

export class PostgresSessionRepository implements SessionRepository {
  constructor(private readonly pool: pg.Pool) {}

  async create(input: { userId: string; expiresAt: Date }): Promise<string> {
    const id = randomBytes(32).toString("base64url");
    await this.query(
      `insert into phien_dang_nhap (bam_ma_phien, ma_nguoi_dung, het_han_luc) values ($1, $2, $3)`,
      [hashSessionId(id), input.userId, input.expiresAt.toISOString()],
    );
    return id;
  }

  async findValid(sessionId: string): Promise<{ userId: string } | null> {
    if (!isSessionId(sessionId)) return null;
    const key = hashSessionId(sessionId);
    const result = await this.query<SessionRow>(
      `select ma_nguoi_dung as user_id, het_han_luc as expires_at
       from phien_dang_nhap where bam_ma_phien = $1`,
      [key],
    );
    const row = result.rows[0];
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await this.query(`delete from phien_dang_nhap where bam_ma_phien = $1`, [key]);
      return null;
    }
    return { userId: row.user_id };
  }

  async revokeForUser(userId: string): Promise<void> {
    await this.query(`delete from phien_dang_nhap where ma_nguoi_dung=$1`, [userId]);
  }

  async revoke(sessionId: string): Promise<void> {
    if (!isSessionId(sessionId)) return;
    await this.query(`delete from phien_dang_nhap where bam_ma_phien = $1`, [hashSessionId(sessionId)]);
  }

  private async query<T extends pg.QueryResultRow>(sql: string, params: readonly unknown[]): Promise<pg.QueryResult<T>> {
    try {
      return await this.pool.query<T>(sql, [...params]);
    } catch (cause) {
      throw new InfrastructureError("database query failed", { cause });
    }
  }
}
