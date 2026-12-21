import { config } from "dotenv";
import pg from "pg";
import { cloudinaryConfigFromParts, MAX_DOCUMENT_BYTES, privateDocumentUrl, validateDocument } from "../adapters/cloudinary/upload";
import { DriveStorage } from "../adapters/google-drive/storage";
import { postgresSsl } from "../adapters/postgres/pool";
import { loadEnv } from "../config/env";

type DocumentRow = {
  id: string;
  providerId: string | null;
  url: string | null;
  name: string;
  mime: string;
  resourceType: "image" | "raw" | null;
};

const sources = [
  { table: "crm.hop_dong_tai_lieu", id: "public_id", name: "ten_file", mime: "mime_type", type: "resource_type", url: "url", size: "dung_luong" },
  { table: "app.dao_tao", id: "ma_tep", name: "ten_tep", mime: "loai_tep", type: "loai_tai_nguyen", url: "duong_dan", size: "kich_thuoc" },
] as const;

function sourceUrl(row: DocumentRow, cloudinary: NonNullable<ReturnType<typeof cloudinaryConfigFromParts>>): string {
  if (row.providerId && row.resourceType) return privateDocumentUrl(cloudinary, row.providerId, row.name, row.resourceType);
  if (row.url) {
    const url = new URL(row.url);
    const prefix = "/" + cloudinary.cloudName + "/";
    if (url.origin === "https://res.cloudinary.com" && !url.username && !url.password && url.pathname.startsWith(prefix)) {
      const legacy = /^(image|raw)\/private\/(?:s--[A-Za-z0-9_-]+--\/)?(?:v\d+\/)?(.+)$/.exec(url.pathname.slice(prefix.length));
      if (legacy) {
        const resourceType = legacy[1] === "image" ? "image" : "raw";
        const assetPath = decodeURIComponent(legacy[2]);
        const publicId = resourceType === "image" ? assetPath.replace(/\.[A-Za-z0-9]+$/, "") : assetPath;
        return privateDocumentUrl(cloudinary, publicId, row.name, resourceType);
      }
      return url.href;
    }
  }
  throw new Error("Thiếu đường dẫn Cloudinary hợp lệ");
}

async function download(url: string): Promise<Buffer> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok || !response.body) throw new Error("Không đọc được tệp nguồn");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > MAX_DOCUMENT_BYTES) throw new Error("Tệp vượt giới hạn 10 MB");
      chunks.push(next.value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    await reader.cancel();
  }
}

async function main() {
  config({ path: new URL("../../.env", import.meta.url), quiet: true });
  const env = loadEnv();
  if (env.DB_PROVIDER !== "postgres" || !env.DATABASE_URL) throw new Error("Cần kết nối PostgreSQL");
  const apply = process.argv.includes("--apply");
  const client = new pg.Client({ connectionString: env.DATABASE_URL, ssl: postgresSsl(env) });
  let drive: DriveStorage | undefined;
  let cloudinary: ReturnType<typeof cloudinaryConfigFromParts>;
  if (apply) {
    const { DRIVE_STORAGE_ENDPOINT: endpoint, DRIVE_STORAGE_TOKEN: token, DRIVE_STORAGE_ORIGIN: origin } = env;
    if (!endpoint || !token || !origin) throw new Error("Cần cấu hình Apps Script trước khi chuyển tài liệu");
    drive = new DriveStorage({ endpoint, token, origin, signingSecret: env.SESSION_SECRET });
    cloudinary = cloudinaryConfigFromParts({
      cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET, uploadFolder: env.CLOUDINARY_UPLOAD_FOLDER,
    });
    if (!cloudinary) throw new Error("Cần cấu hình Cloudinary để đọc tài liệu cũ");
  }

  await client.connect();
  try {
    const { rows: [lock] } = await client.query<{ acquired: boolean }>(
      "select pg_try_advisory_lock(hashtext('speego:drive-document-migration')) as acquired",
    );
    if (!lock.acquired) throw new Error("Một tiến trình chuyển tài liệu khác đang chạy");
    let failed = 0;
    for (const source of sources) {
      const { rows } = await client.query<DocumentRow>(
        "select id, " + source.id + ' as "providerId", ' + source.name + " as name, " + source.mime +
        ' as mime, ' + source.type + ' as "resourceType", ' + source.url + ' as url from ' + source.table +
        " where (" + source.id + " is not null or " + source.url + " is not null)" +
        " and coalesce(" + source.mime + ",'') not like 'image/%'" +
        " and coalesce(" + source.id + ",'') not like 'drive:%' order by id",
      );
      console.log(source.table, rows.length, "tài liệu cần rà");
      if (!drive || !cloudinary) continue;
      for (const row of rows) {
        try {
          if (!row.name) throw new Error("Thiếu tên tài liệu");
          const bytes = await download(sourceUrl(row, cloudinary));
          const { name, mimeType } = validateDocument(bytes, row.name);
          if (mimeType.startsWith("image/")) throw new Error("Tệp ảnh giữ nguyên trên Cloudinary");
          const stored = await drive.put(bytes, name, mimeType);
          const url = new URL(stored.url);
          const copied = await drive.read(stored.publicId.slice("drive:".length), url.searchParams.get("expires"), url.searchParams.get("key"));
          if (!bytes.equals(copied.bytes)) throw new Error("Nội dung tệp Drive khác nguồn");
          const result = await client.query(
            "update " + source.table + " set " + source.id + "=$2, " + source.url + "=$3, " +
            source.name + "=$4, " + source.mime + "=$5, " + source.size + "=$6, " + source.type + "='raw'" +
            " where id=$1 and " + source.id + " is not distinct from $7 and " + source.name + "=$8 and " + source.mime + " is not distinct from $9 and " + source.type + " is not distinct from $10 and " + source.url + " is not distinct from $11",
            [row.id, stored.publicId, stored.url, name, mimeType, bytes.length, row.providerId, row.name, row.mime, row.resourceType, row.url],
          );
          if (result.rowCount !== 1) throw new Error("Bản ghi đã thay đổi trong lúc sao chép");
          console.log("Đã chuyển", source.table, row.id);
        } catch (error) {
          failed++;
          console.error("Chưa chuyển", source.table, row.id, error instanceof Error && !error.message.includes("http") ? error.message : "Lỗi đọc hoặc ghi tệp");
        }
      }
    }
    if (failed) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Không chạy được chuyển tài liệu");
  process.exitCode = 1;
});
