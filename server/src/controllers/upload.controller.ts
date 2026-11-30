import type { Request, Response } from "express";
import { type CloudinaryConfig, uploadContractDocument, uploadImage } from "../adapters/cloudinary/upload";
import { AppError } from "../lib/errors";

export class UploadController {
  constructor(private readonly cloudinary: CloudinaryConfig | undefined) {}

  createImage = async (req: Request, res: Response) => {
    const result = await uploadImage(this.cloudinary, String(req.body.image ?? ""));
    res.status(201).json({ url: result.url, publicId: result.publicId });
  };

  createDocument = async (req: Request, res: Response) => {
    if (!Buffer.isBuffer(req.body)) throw new AppError(400, "VALIDATION_ERROR", "File rỗng hoặc không hợp lệ");
    const encodedName = req.get("x-file-name") ?? "";
    let fileName = encodedName;
    try { fileName = decodeURIComponent(encodedName); } catch { throw new AppError(400, "VALIDATION_ERROR", "Tên file không hợp lệ"); }
    const result = await uploadContractDocument(this.cloudinary, req.body, fileName, req.get("content-type")?.split(";")[0] ?? "");
    res.status(201).json({ url: result.url, publicId: result.publicId, size: result.bytes, mimeType: result.mimeType, name: result.fileName, resourceType: result.resourceType });
  };
}
