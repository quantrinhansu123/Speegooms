import type pg from "pg";
import { salesGrantsSchema, type PublicUser, type SalesGrantHistory } from "@speego/shared";
import type { z } from "zod";
import type { editSalesGrantsSchema } from "@speego/shared";
import { AppError } from "../../lib/errors";

type Edit = z.infer<typeof editSalesGrantsSchema>;

export class PostgresSalesPermissionsRepository {
  constructor(private readonly pool: pg.Pool) {}

  async get(id: string) {
    const result = await this.pool.query<{ grants: unknown; revision: number }>(
      "select quyen_sale as grants, phien_ban_quyen_sale as revision from nguoi_dung where ma_nguoi_dung = $1", [id],
    );
    const row = result.rows[0];
    if (!row) throw new AppError(404, "NOT_FOUND", "Không tìm thấy tài khoản");
    const { rows: history } = await this.pool.query<SalesGrantHistory>(
      'select phien_ban as revision, doi_luc as "changedAt", ten_nguoi_doi as "actorName", quyen_truoc as previous, quyen_sau as current from lich_su_quyen_sale where ma_nguoi_dung = $1 and phien_ban <= $2 order by phien_ban desc limit 30',
      [id, row.revision],
    );
    return { grants: salesGrantsSchema.parse(row.grants), revision: row.revision, history };
  }

  async save(id: string, actor: PublicUser, input: Edit) {
    if (id === actor.id) throw new AppError(403, "FORBIDDEN", "Không tự sửa quyền của chính mình");
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const { rows } = await client.query<{ role: string; grants: unknown; revision: number }>(
        "select vai_tro as role, quyen_sale as grants, phien_ban_quyen_sale as revision from nguoi_dung where ma_nguoi_dung = $1 for update",
        [id],
      );
      const current = rows[0];
      if (!current) throw new AppError(404, "NOT_FOUND", "Không tìm thấy tài khoản");
      if (current.role === "admin") throw new AppError(403, "FORBIDDEN", "Quyền này không áp dụng cho tài khoản Admin");
      if (current.revision !== input.revision) throw new AppError(409, "CONFLICT", "Quyền đã thay đổi. Hãy mở lại để xem bản mới nhất.");
      const previous = salesGrantsSchema.parse(current.grants);
      const changed = previous.length !== input.grants.length || previous.some((grant) =>
        !input.grants.some((next) => next.lane === grant.lane && next.action === grant.action && next.scope === grant.scope),
      );
      if (changed) {
        const revision = current.revision + 1;
        const next = JSON.stringify(input.grants);
        await client.query("update nguoi_dung set quyen_sale = $2::jsonb, phien_ban_quyen_sale = $3 where ma_nguoi_dung = $1", [id, next, revision]);
        await client.query(
          "insert into lich_su_quyen_sale (ma_nguoi_dung, phien_ban, nguoi_doi_id, ten_nguoi_doi, quyen_truoc, quyen_sau) values ($1, $2, $3, $4, $5::jsonb, $6::jsonb)",
          [id, revision, actor.id, actor.name, JSON.stringify(previous), next],
        );
      }
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }
}
