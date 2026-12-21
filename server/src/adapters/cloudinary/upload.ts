import { v2 as cloudinary } from "cloudinary";
import { AppError } from "../../lib/errors";
import {
  CLOUDINARY_FOLDER,
  CLOUDINARY_IMAGE_MAX_CHARS,
  DATA_IMAGE,
  normalizeCloudinaryFolder,
} from "./rules";

export type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  uploadFolder: string;
};

export type CloudinaryUploadResult = {
  url: string;
  publicId: string;
};

export type CloudinaryDocumentUploadResult = CloudinaryUploadResult & { bytes: number; mimeType: string; fileName: string; resourceType: "image" | "raw" };

/** Tránh gọi cloudinary.config() mỗi request. */
let configuredFingerprint: string | null = null;

function fingerprint(config: CloudinaryConfig): string {
  return `${config.cloudName}\0${config.apiKey}\0${config.apiSecret}`;
}

export function cloudinaryConfigFromParts(parts: {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
  uploadFolder?: string;
}): CloudinaryConfig | undefined {
  const cloudName = parts.cloudName?.trim();
  const apiKey = parts.apiKey?.trim();
  const apiSecret = parts.apiSecret?.trim();
  if (!cloudName || !apiKey || !apiSecret) return undefined;
  const uploadFolder = normalizeCloudinaryFolder(parts.uploadFolder);
  if (!CLOUDINARY_FOLDER.test(uploadFolder)) {
    throw new AppError(503, "UPLOAD_UNAVAILABLE", "CLOUDINARY_UPLOAD_FOLDER không hợp lệ");
  }
  return { cloudName, apiKey, apiSecret, uploadFolder };
}

export function ensureCloudinary(config: CloudinaryConfig): void {
  const next = fingerprint(config);
  if (configuredFingerprint === next) return;
  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: true,
  });
  configuredFingerprint = next;
}

export function normalizeUploadFolder(folder: string | undefined): string {
  const value = normalizeCloudinaryFolder(folder);
  if (!CLOUDINARY_FOLDER.test(value)) {
    throw new AppError(503, "UPLOAD_UNAVAILABLE", "CLOUDINARY_UPLOAD_FOLDER không hợp lệ");
  }
  return value;
}

export async function uploadImage(
  config: CloudinaryConfig | undefined,
  dataUri: string,
): Promise<CloudinaryUploadResult> {
  if (!config) {
    throw new AppError(
      503,
      "UPLOAD_UNAVAILABLE",
      "Chưa cấu hình CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET",
    );
  }
  ensureCloudinary(config);
  const folder = normalizeUploadFolder(config.uploadFolder);
  const image = dataUri.trim();
  if (!DATA_IMAGE.test(image) || image.length > CLOUDINARY_IMAGE_MAX_CHARS) {
    throw new AppError(400, "VALIDATION_ERROR", "Ảnh không hợp lệ hoặc quá lớn");
  }
  try {
    const result = await cloudinary.uploader.upload(image, {
      folder,
      resource_type: "image",
      overwrite: false,
    });
    if (!result.secure_url || !result.public_id) {
      throw new AppError(502, "UPLOAD_FAILED", "Cloudinary không trả về URL ảnh");
    }
    return { url: result.secure_url, publicId: result.public_id };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const http =
      err && typeof err === "object" && "http_code" in err && typeof err.http_code === "number"
        ? err.http_code
        : undefined;
    const detail =
      err && typeof err === "object" && "error" in err && err.error && typeof err.error === "object" && "message" in err.error
        ? String(err.error.message)
        : err instanceof Error
          ? err.message
          : undefined;
    if (http === 401 || http === 403) {
      throw new AppError(
        502,
        "UPLOAD_FAILED",
        "Cloudinary từ chối upload (sai key hoặc API key thiếu quyền Upload). Dùng Master key hoặc bật quyền Upload trong Console, rồi cập nhật CLOUDINARY_* trong server/.env",
      );
    }
    throw new AppError(
      502,
      "UPLOAD_FAILED",
      detail ? `Không tải được ảnh lên Cloudinary: ${detail}` : "Không tải được ảnh lên Cloudinary",
    );
  }
}

const DOCUMENT_MIME_EXTENSIONS: Record<string, readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"], "image/webp": ["webp"],
  "application/pdf": ["pdf"], "application/msword": ["doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["docx"],
  "application/vnd.ms-excel": ["xls"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.ms-powerpoint": ["ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["pptx"],
  "application/vnd.rar": ["rar"], "application/zip": ["zip"],
};
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export function matchesFileSignature(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "application/pdf") return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mimeType === "image/jpeg") return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === "image/webp") return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  if (["application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint"].includes(mimeType)) {
    return buffer.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  }
  if (mimeType === "application/vnd.rar") return buffer.subarray(0, 6).equals(Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07]));
  return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
}

/** Link xem/tải có thời hạn (6 giờ) cho tệp riêng tư trên Cloudinary. */
export function privateDocumentUrl(config: CloudinaryConfig | undefined, publicId: string, name: string, resourceType: "image" | "raw"): string {
  if (!config) throw new AppError(503, "UPLOAD_UNAVAILABLE", "Cloudinary chưa được cấu hình để cấp quyền xem tài liệu");
  ensureCloudinary(config);
  return cloudinary.utils.private_download_url(publicId, name.split(".").pop()?.toLowerCase() ?? "pdf", {
    resource_type: resourceType, type: "private", expires_at: Math.floor(Date.now() / 1000) + 6 * 60 * 60, attachment: false,
  });
}

export function supportedDocumentMime(name: string): string | undefined {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return Object.keys(DOCUMENT_MIME_EXTENSIONS).find((mime) => DOCUMENT_MIME_EXTENSIONS[mime].includes(extension));
}

export function validateDocument(buffer: Buffer, fileName: string) {
  const name = fileName.trim().replaceAll("/", "_").replaceAll("\\", "_").replace(/[\r\n\0]/g, "_").replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/[. ]+$/g, "").slice(0, 180);
  if (!buffer.length || buffer.length > MAX_DOCUMENT_BYTES) throw new AppError(413, "FILE_TOO_LARGE", "Tài liệu tối đa 10 MB");
  const safeMime = supportedDocumentMime(name);
  if (!safeMime || !matchesFileSignature(buffer, safeMime)) {
    throw new AppError(400, "VALIDATION_ERROR", "Định dạng file không khớp nội dung hoặc không được hỗ trợ");
  }
  return { name, mimeType: safeMime };
}

export async function uploadContractDocument(config: CloudinaryConfig | undefined, buffer: Buffer, fileName: string): Promise<CloudinaryDocumentUploadResult> {
  if (!config) throw new AppError(503, "UPLOAD_UNAVAILABLE", "Chưa cấu hình Cloudinary");
  const { name, mimeType: safeMime } = validateDocument(buffer, fileName);
  ensureCloudinary(config);
  const folder = `${normalizeUploadFolder(config.uploadFolder)}/contract-documents`;
  try {
    const result = await new Promise<{ secure_url?: string; public_id?: string; bytes?: number; resource_type?: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream({ folder, resource_type: "auto", type: "private", use_filename: true, unique_filename: true, overwrite: false, filename_override: name }, (error, uploaded) => error ? reject(error) : resolve(uploaded ?? {}));
      stream.end(buffer);
    });
    if (!result.secure_url || !result.public_id) throw new AppError(502, "UPLOAD_FAILED", "Cloudinary không trả về URL tài liệu");
    if (result.resource_type !== "image" && result.resource_type !== "raw") throw new AppError(502, "UPLOAD_FAILED", "Cloudinary trả về loại tài nguyên không được hỗ trợ");
    return { url: result.secure_url, publicId: result.public_id, bytes: Number(result.bytes ?? buffer.length), mimeType: safeMime, fileName: name, resourceType: result.resource_type };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, "UPLOAD_FAILED", "Không tải được tài liệu lên Cloudinary");
  }
}
