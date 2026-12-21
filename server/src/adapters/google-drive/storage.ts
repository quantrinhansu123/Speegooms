import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../../lib/errors";
import { MAX_DOCUMENT_BYTES, supportedDocumentMime, matchesFileSignature } from "../cloudinary/upload";

const FILE_ID = /^[A-Za-z0-9_-]{10,160}$/;
const MAX_BASE64 = Math.ceil(MAX_DOCUMENT_BYTES / 3) * 4;

export interface DriveStorageConfig {
  endpoint: string;
  token: string;
  origin: string;
  signingSecret: string;
}

export class DriveStorage {
  constructor(private readonly config: DriveStorageConfig) {}

  private signature(id: string, expires: string): Buffer {
    return createHmac("sha256", this.config.signingSecret).update("oms-drive-file:" + id + ":" + expires).digest();
  }

  url(id: string): string {
    const expires = String(Math.floor(Date.now() / 1000) + 6 * 60 * 60);
    const url = new URL("/api/uploads/drive/" + id, this.config.origin);
    url.searchParams.set("expires", expires);
    url.searchParams.set("key", this.signature(id, expires).toString("base64url"));
    return url.href;
  }

  documentUrl(publicId: string): string | undefined {
    if (!publicId.startsWith("drive:")) return undefined;
    return this.url(publicId.slice("drive:".length));
  }

  private async invoke(body: Record<string, string>) {
    try {
      const signal = AbortSignal.timeout(60_000);
      let response = await fetch(this.config.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, token: this.config.token }),
        redirect: "manual",
        signal,
      });
      if (response.status === 302 || response.status === 303) {
        const location = new URL(response.headers.get("location") ?? "", this.config.endpoint);
        if (location.origin !== "https://script.googleusercontent.com" || location.username || location.password) throw new Error();
        response = await fetch(location, { redirect: "error", signal });
      }
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) throw new Error();
      const result: Record<string, unknown> = await response.json();
      if (result.ok === true) return result;
      if (result.code === "NOT_FOUND") throw new AppError(404, "NOT_FOUND", "Không tìm thấy tệp");
      if (result.code === "FOLDER_NOT_PRIVATE") throw new AppError(503, "UPLOAD_UNAVAILABLE", "Thư mục Google Drive cần được đặt ở chế độ Hạn chế");
    } catch (error) {
      if (error instanceof AppError) throw error;
    }
    throw new AppError(502, "DRIVE_REQUEST_FAILED", "Google Drive chưa xử lý được tệp. Vui lòng thử lại.");
  }

  async put(bytes: Buffer, name: string, mimeType: string) {
    if (mimeType.startsWith("image/")) throw new AppError(400, "VALIDATION_ERROR", "Ảnh được lưu trên Cloudinary");
    const result = await this.invoke({ action: "upload", name, mimeType, base64: bytes.toString("base64") });
    if (typeof result.id !== "string" || !FILE_ID.test(result.id) || result.size !== bytes.length) {
      throw new AppError(502, "DRIVE_REQUEST_FAILED", "Không nhận được xác nhận lưu tệp từ Google Drive");
    }
    return { url: this.url(result.id), publicId: "drive:" + result.id };
  }

  async read(id: string, expires: unknown, key: unknown) {
    if (!FILE_ID.test(id) || typeof expires !== "string" || !/^\d{1,12}$/.test(expires) ||
        Number(expires) <= Math.floor(Date.now() / 1000) ||
        typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key) ||
        !timingSafeEqual(Buffer.from(key, "base64url"), this.signature(id, expires))) {
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy tệp hoặc liên kết đã hết hạn");
    }
    const { base64, name, mimeType } = await this.invoke({ action: "read", id });
    if (typeof base64 !== "string" || !base64.length || base64.length > MAX_BASE64 ||
        typeof name !== "string" || typeof mimeType !== "string" || mimeType.startsWith("image/") || supportedDocumentMime(name) !== mimeType) {
      throw new AppError(502, "DRIVE_REQUEST_FAILED", "Google Drive trả về tệp không hợp lệ");
    }
    const bytes = Buffer.from(base64, "base64");
    if (!bytes.length || bytes.length > MAX_DOCUMENT_BYTES || !matchesFileSignature(bytes, mimeType)) {
      throw new AppError(502, "DRIVE_REQUEST_FAILED", "Google Drive trả về tệp không hợp lệ");
    }
    return { bytes, name, mimeType };
  }
}
