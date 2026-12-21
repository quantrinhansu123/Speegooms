import type pg from "pg";
import type { DriveStorage } from "../google-drive/storage";
import { AppError } from "../../lib/errors";
import { privateDocumentUrl, type CloudinaryConfig } from "../cloudinary/upload";

export type TrainingKind = "PROGRAM" | "DOCUMENT";
export type TrainingItem = {
  id: string; kind: TrainingKind; title: string; description: string;
  url: string | null; fileName: string | null; size: number | null; mimeType: string | null;
  createdBy: string; createdAt: string; updatedAt: string;
};
export type TrainingInput = {
  title: string; description: string;
  file?: { publicId: string; resourceType: "image" | "raw"; fileName: string; size: number; mimeType: string } | null;
};

const columns = `id::text, loai as kind, tieu_de as title, mo_ta as description, ma_tep as "publicId", loai_tai_nguyen as "resourceType", ten_tep as "fileName",
  kich_thuoc::float8 as size, loai_tep as "mimeType", tao_boi as "createdBy", tao_luc as "createdAt", cap_nhat_luc as "updatedAt"`;

const toItem = (config: CloudinaryConfig | undefined, drive?: DriveStorage) => (row: Record<string, unknown>): TrainingItem => {
  const { publicId, resourceType, ...rest } = row as Record<string, unknown> & { publicId: string | null; resourceType: "image" | "raw" | null; fileName: string | null };
  if (publicId?.startsWith("drive:") && !drive) throw new AppError(503, "UPLOAD_UNAVAILABLE", "Google Drive chưa được cấu hình");
  const url = publicId && resourceType
    ? drive?.documentUrl(publicId) ?? privateDocumentUrl(config, publicId, rest.fileName ?? "", resourceType)
    : null;
  return { ...(rest as unknown as TrainingItem), url, createdAt: new Date(row.createdAt as string).toISOString(), updatedAt: new Date(row.updatedAt as string).toISOString() };
};

/** Chương trình và tài liệu đào tạo: Admin sửa, mọi người xem. */
export class PostgresTrainingRepository {
  constructor(private readonly pool: pg.Pool, private readonly cloudinary?: CloudinaryConfig, private readonly drive?: DriveStorage) {}

  async list(kind: TrainingKind): Promise<TrainingItem[]> {
    const result = await this.pool.query(`select ${columns} from app.dao_tao where loai = $1 order by tao_luc desc`, [kind]);
    return result.rows.map(toItem(this.cloudinary, this.drive));
  }

  async create(kind: TrainingKind, input: TrainingInput, actor: string): Promise<TrainingItem> {
    const file = input.file;
    const result = await this.pool.query(
      `insert into app.dao_tao (loai, tieu_de, mo_ta, ma_tep, loai_tai_nguyen, ten_tep, kich_thuoc, loai_tep, tao_boi)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning ${columns}`,
      [kind, input.title, input.description, file?.publicId ?? null, file?.resourceType ?? null, file?.fileName ?? null, file?.size ?? null, file?.mimeType ?? null, actor]);
    return toItem(this.cloudinary, this.drive)(result.rows[0]);
  }

  /** `file` undefined giữ tệp cũ; null xóa tệp; có giá trị thì thay tệp. */
  async update(id: string, input: TrainingInput): Promise<TrainingItem | null> {
    const replace = input.file !== undefined;
    const file = input.file;
    const result = await this.pool.query(
      `update app.dao_tao set tieu_de = $2, mo_ta = $3, cap_nhat_luc = now(),
         ma_tep = case when $4 then $5 else ma_tep end,
         loai_tai_nguyen = case when $4 then $6 else loai_tai_nguyen end,
         ten_tep = case when $4 then $7 else ten_tep end,
         kich_thuoc = case when $4 then $8 else kich_thuoc end,
         loai_tep = case when $4 then $9 else loai_tep end
       where id = $1::uuid returning ${columns}`,
      [id, input.title, input.description, replace, file?.publicId ?? null, file?.resourceType ?? null, file?.fileName ?? null, file?.size ?? null, file?.mimeType ?? null]);
    return result.rows[0] ? toItem(this.cloudinary, this.drive)(result.rows[0]) : null;
  }

  async remove(id: string): Promise<boolean> {
    return Boolean((await this.pool.query(`delete from app.dao_tao where id = $1::uuid`, [id])).rowCount);
  }
}
