import { BadRequestException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

@Injectable()
export class PaymentAssetStorageService {
  private readonly directory = join(process.cwd(), "public", "uploads", "payment-qrcodes");
  async store(file?: { originalname: string; mimetype: string; size: number; buffer: Buffer }) {
    if (!file) throw new BadRequestException("QR_IMAGE_REQUIRED");
    const allowed = new Map([["image/png", ".png"], ["image/jpeg", ".jpg"], ["image/webp", ".webp"]]);
    if (!allowed.has(file.mimetype)) throw new BadRequestException("QR_IMAGE_TYPE_NOT_ALLOWED");
    if (!file.size || file.size > 5 * 1024 * 1024) throw new BadRequestException("QR_IMAGE_SIZE_INVALID");
    const extension = allowed.get(file.mimetype) ?? extname(file.originalname).toLowerCase();
    const name = `${Date.now()}-${randomUUID()}${extension}`;
    await mkdir(this.directory, { recursive: true });
    await writeFile(join(this.directory, name), file.buffer, { flag: "wx" });
    return `/uploads/payment-qrcodes/${name}`;
  }
}
