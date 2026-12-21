import type { Request, Response } from "express";
import { type CloudinaryConfig, uploadContractDocument, uploadImage, validateDocument } from "../adapters/cloudinary/upload";
import type { DriveStorage } from "../adapters/google-drive/storage";
import { AppError } from "../lib/errors";

export class UploadController {
  constructor(private readonly cloudinary: CloudinaryConfig | undefined, private readonly drive?: DriveStorage) {}

  createImage = async (req: Request, res: Response) => {
    const result = await uploadImage(this.cloudinary, String(req.body.image ?? ""));
    res.status(201).json({ url: result.url, publicId: result.publicId });
  };

  createDocument = async (req: Request, res: Response) => {
    if (!Buffer.isBuffer(req.body)) throw new AppError(400, "VALIDATION_ERROR", "File rỗng hoặc không hợp lệ");
    const encodedName = req.get("x-file-name") ?? "";
    let fileName = encodedName;
    try { fileName = decodeURIComponent(encodedName); } catch { throw new AppError(400, "VALIDATION_ERROR", "Tên file không hợp lệ"); }
    const { name, mimeType } = validateDocument(req.body, fileName);
    if (this.drive && !mimeType.startsWith("image/")) {
      const file = await this.drive.put(req.body, name, mimeType);
      res.status(201).json({
        ...file, size: req.body.length, mimeType, name, resourceType: "raw",
      });
      return;
    }
    const result = await uploadContractDocument(this.cloudinary, req.body, fileName);
    res.status(201).json({ url: result.url, publicId: result.publicId, size: result.bytes, mimeType: result.mimeType, name: result.fileName, resourceType: result.resourceType });
  };
  readDriveFile = async (req: Request, res: Response) => {
    if (!this.drive) throw new AppError(503, "UPLOAD_UNAVAILABLE", "Google Drive chưa được cấu hình");
    const { bytes, mimeType, name } = await this.drive.read(String(req.params.id), req.query.expires, req.query.key);
    if (!mimeType.startsWith("image/") && mimeType !== "application/pdf") res.attachment(name);
    res.set("Cache-Control", "private, no-store").type(mimeType).send(bytes);
  };
}
