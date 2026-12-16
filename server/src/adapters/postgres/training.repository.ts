import type pg from "pg";

export type TrainingKind = "PROGRAM" | "DOCUMENT";
export type TrainingItem = {
  id: string; kind: TrainingKind; title: string; description: string;
  url: string | null; fileName: string | null; size: number | null; mimeType: string | null;
  createdBy: string; createdAt: string; updatedAt: string;
};
export type TrainingInput = {
  title: string; description: string;
  file?: { url: string; fileName: string; size: number; mimeType: string } | null;
};

const columns = `id::text, loai as kind, tieu_de as title, mo_ta as description, duong_dan as url, ten_tep as "fileName",
  kich_thuoc::float8 as size, loai_tep as "mimeType", tao_boi as "createdBy", tao_luc as "createdAt", cap_nhat_luc as "updatedAt"`;

const iso = (row: Record<string, unknown>): TrainingItem => ({ ...(row as TrainingItem), createdAt: new Date(row.createdAt as string).toISOString(), updatedAt: new Date(row.updatedAt as string).toISOString() });

/** Chương trình và tài liệu đào tạo: Admin sửa, mọi người xem. */
export class PostgresTrainingRepository {
  constructor(private readonly pool: pg.Pool) {}

  async list(kind: TrainingKind): Promise<TrainingItem[]> {
    const result = await this.pool.query(`select ${columns} from app.dao_tao where loai = $1 order by tao_luc desc`, [kind]);
    return result.rows.map(iso);
  }

  async create(kind: TrainingKind, input: TrainingInput, actor: string): Promise<TrainingItem> {
    const file = input.file;
    const result = await this.pool.query(
      `insert into app.dao_tao (loai, tieu_de, mo_ta, duong_dan, ten_tep, kich_thuoc, loai_tep, tao_boi)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning ${columns}`,
      [kind, input.title, input.description, file?.url ?? null, file?.fileName ?? null, file?.size ?? null, file?.mimeType ?? null, actor]);
    return iso(result.rows[0]);
  }

  /** `file` undefined giữ tệp cũ; null xóa tệp; có giá trị thì thay tệp. */
  async update(id: string, input: TrainingInput): Promise<TrainingItem | null> {
    const replace = input.file !== undefined;
    const file = input.file;
    const result = await this.pool.query(
      `update app.dao_tao set tieu_de = $2, mo_ta = $3, cap_nhat_luc = now(),
         duong_dan = case when $4 then $5 else duong_dan end,
         ten_tep = case when $4 then $6 else ten_tep end,
         kich_thuoc = case when $4 then $7 else kich_thuoc end,
         loai_tep = case when $4 then $8 else loai_tep end
       where id = $1::uuid returning ${columns}`,
      [id, input.title, input.description, replace, file?.url ?? null, file?.fileName ?? null, file?.size ?? null, file?.mimeType ?? null]);
    return result.rows[0] ? iso(result.rows[0]) : null;
  }

  async remove(id: string): Promise<boolean> {
    return Boolean((await this.pool.query(`delete from app.dao_tao where id = $1::uuid`, [id])).rowCount);
  }
}
