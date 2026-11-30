import { createHmac, createHash, randomUUID } from "node:crypto";
import type { PublicUser } from "@speego/shared";
import type { Env } from "../config/env";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import type { WpAccountRepository } from "../repositories/wp-account.repository";

export class WpAccountService {
  constructor(private readonly repo: WpAccountRepository | null, private readonly env: Env) {}

  private configured() {
    if (!this.env.WP_ACCOUNT_PROVISION_URL || !this.env.WP_ACCOUNT_PROVISION_SECRET) return false;
    const url = new URL(this.env.WP_ACCOUNT_PROVISION_URL);
    const local = this.env.NODE_ENV !== "production"
      && ["localhost", "127.0.0.1", "host.docker.internal"].includes(url.hostname)
      && url.protocol === "http:";
    return !url.username && !url.password && (url.protocol === "https:" || local);
  }

  private async authorize(actor: PublicUser, id: string) {
    if (!this.repo) throw new AppError(503, "UNAVAILABLE", "Chưa cấu hình dữ liệu tài khoản WP");
    const contract = await this.repo.contract(id);
    if (!contract || (actor.role === "sale-vn" && contract.lane !== "vn") || (actor.role === "sale-global" && contract.lane !== "global")) {
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    }
    return contract;
  }

  async status(actor: PublicUser, id: string) {
    const contract = await this.authorize(actor, id);
    const job = await this.repo!.get(id);
    return {
      status: job?.trang_thai ?? "not_requested",
      phone: job?.so_dien_thoai ?? contract.phone,
      wpUserId: job?.wp_user_id ?? null,
      created: job?.tai_khoan_moi ?? false,
      attempts: job?.so_lan_thu ?? 0,
      error: job?.loi ?? null,
      configured: this.configured(),
    };
  }

  async retry(actor: PublicUser, id: string) {
    await this.authorize(actor, id);
    if (!this.configured()) throw new AppError(503, "UNAVAILABLE", "Chưa cấu hình URL/secret cấp tài khoản WP");
    await this.repo!.prepareRetry(id);
    await this.provisionContract(id);
    return this.status(actor, id);
  }

  /** Gọi WP sau khi hợp đồng đã commit; lỗi đồng bộ được lưu lại để nhân viên thử lại. */
  async provisionContract(id: string): Promise<void> {
    if (!this.repo) return;
    const prior = await this.repo.get(id);
    if (!prior || ["synced", "error", "conflict"].includes(prior.trang_thai)) return;
    const job = await this.repo.claim(id, prior.event_id);
    if (!job) return;

    try {
      if (!this.configured()) throw new Error("WP_ACCOUNT_PROVISION_NOT_CONFIGURED");
      const contract = await this.repo.contract(job.ma_hop_dong);
      const phone = (contract?.phone ?? "").replace(/\D/g, "");
      const normalized = phone.startsWith("84") && phone.length >= 10 && phone.length <= 11 ? `0${phone.slice(2)}` : phone;
      if (!/^\d{8,15}$/.test(normalized)) {
        await this.repo.fail(job, "Khách hàng chưa có số điện thoại hợp lệ.", true);
        return;
      }
      if (job.so_dien_thoai && job.so_dien_thoai !== normalized) {
        await this.repo.fail(job, "Số điện thoại đã thay đổi. Cần nhân viên kiểm tra.", true);
        return;
      }

      const existing = await this.repo.mapping(normalized);
      if (existing) {
        try {
          await this.repo.finish(job, normalized, Number(existing.wp_user_id), false);
        } catch {
          await this.repo.fail(job, "Số điện thoại đang ánh xạ tới tài khoản WP khác. Cần nhân viên kiểm tra.", true);
        }
        return;
      }

      const body = JSON.stringify({ eventId: job.event_id, phone: normalized, name: contract?.name ?? normalized });
      const timestamp = String(Math.floor(Date.now() / 1000));
      const nonce = randomUUID();
      const signature = createHmac("sha256", this.env.WP_ACCOUNT_PROVISION_SECRET!)
        .update(`${timestamp}.${nonce}.${createHash("sha256").update(body).digest("hex")}`)
        .digest("hex");
      const response = await fetch(this.env.WP_ACCOUNT_PROVISION_URL!, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        headers: {
          "Content-Type": "application/json",
          "X-Speego-Timestamp": timestamp,
          "X-Speego-Nonce": nonce,
          "X-Speego-Signature": signature,
        },
        body,
      });
      if (!response.ok) {
        await this.repo.fail(
          job,
          response.status === 409 ? "Số điện thoại trùng tài khoản không phù hợp. Cần kiểm tra." : `WP trả lỗi ${response.status}.`,
          response.status === 409,
        );
        return;
      }

      const data = await response.json() as { userId?: unknown; created?: unknown; phone?: unknown };
      if (!Number.isSafeInteger(data.userId) || Number(data.userId) < 1 || typeof data.created !== "boolean" || data.phone !== normalized) {
        throw new Error("Invalid WP provisioning response");
      }
      try {
        await this.repo.finish(job, normalized, Number(data.userId), data.created);
      } catch {
        await this.repo.fail(job, "Số điện thoại đang ánh xạ tới tài khoản WP khác. Cần nhân viên kiểm tra.", true);
      }
    } catch (error) {
      const message = error instanceof Error && error.message === "WP_ACCOUNT_PROVISION_NOT_CONFIGURED"
        ? "Chưa cấu hình URL/secret cấp tài khoản WP."
        : "Chưa kết nối được WP hoặc phản hồi không hợp lệ.";
      await this.repo.fail(job, message);
      logger.warn("WP account provisioning failed", { contractId: id, reason: message });
    }
  }
}
