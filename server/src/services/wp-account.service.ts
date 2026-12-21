import { createHmac, createHash, randomUUID } from "node:crypto";
import type { PublicUser } from "@speego/shared";
import type { Env } from "../config/env";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import type { WpAccountRepository } from "../repositories/wp-account.repository";
import type { NotificationService } from "./notification.service";

export class WpAccountService {
  constructor(
    private readonly repo: WpAccountRepository | null,
    private readonly env: Env,
    private readonly notifications?: NotificationService,
  ) {}

  async notifyPasswordResetRequest(phone: string): Promise<void> {
    if (!this.notifications) throw new AppError(503, "UNAVAILABLE", "ThÃ´ng bÃ¡o cáº§n káº¿t ná»‘i Postgres");
    await this.notifications.notifyRoles({
      roles: ["admin"],
      draft: {
        type: "wp.password_reset.request",
        title: "YÃªu cáº§u Ä‘áº·t láº¡i máº­t kháº©u WP",
        body: `KhÃ¡ch hÃ ng sá»‘ Ä‘iá»‡n thoáº¡i ${phone} yÃªu cáº§u Ä‘áº·t láº¡i máº­t kháº©u tÃ i khoáº£n WP.`,
        href: "/wp-accounts",
        refType: "wp-account",
        refId: createHash("sha256").update(phone).digest("hex"),
        skipIfUnread: true,
      },
    });
  }

  async resetCustomerPassword(phoneInput: string, password: string): Promise<{ phone: string }> {
    if (!this.configured()) throw new AppError(503, "UNAVAILABLE", "ChÆ°a cáº¥u hÃ¬nh káº¿t ná»‘i Speegocorp");
    const digits = phoneInput.replace(/\D/g, "");
    const phone = digits.startsWith("84") && digits.length >= 10 && digits.length <= 11 ? `0${digits.slice(2)}` : digits;
    if (!/^\d{8,15}$/.test(phone)) throw new AppError(400, "VALIDATION_ERROR", "Sá»‘ Ä‘iá»‡n thoáº¡i khÃ´ng há»£p lá»‡");
    if (password.length < 8 || password.length > 128) throw new AppError(400, "VALIDATION_ERROR", "Máº­t kháº©u pháº£i cÃ³ tá»« 8 Ä‘áº¿n 128 kÃ½ tá»±");

    const url = new URL(this.env.WP_ACCOUNT_PROVISION_URL!);
    if (!url.pathname.endsWith("/wp-json/speego/v1/internal/customer-account")) {
      throw new AppError(503, "UNAVAILABLE", "URL cáº¥p tÃ i khoáº£n WP khÃ´ng há»£p lá»‡");
    }
    url.pathname = `${url.pathname.slice(0, -"customer-account".length)}customer-accounts/manage`;
    url.search = "";
    // Base64url keeps the signed JSON body ASCII-only so PHP and Node serialize it identically.
    const body = JSON.stringify({ operation: "set-password", phone, passwordBase64: Buffer.from(password, "utf8").toString("base64url") });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const nonce = randomUUID();
    const signature = createHmac("sha256", this.env.WP_ACCOUNT_PROVISION_SECRET!)
      .update(`${timestamp}.${nonce}.${createHash("sha256").update(body).digest("hex")}`)
      .digest("hex");

    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json", "X-Speego-Timestamp": timestamp, "X-Speego-Nonce": nonce, "X-Speego-Signature": signature },
        body,
      });
    } catch {
      throw new AppError(503, "UNAVAILABLE", "ChÆ°a káº¿t ná»‘i Ä‘Æ°á»£c WP. Vui lÃ²ng thá»­ láº¡i.");
    }
    if (response.status === 404) throw new AppError(404, "NOT_FOUND", "KhÃ´ng tÃ¬m tháº¥y tÃ i khoáº£n khÃ¡ch hÃ ng WP cÃ³ sá»‘ Ä‘iá»‡n thoáº¡i nÃ y");
    if (response.status === 409) throw new AppError(409, "CONFLICT", "KhÃ´ng thá»ƒ Ä‘á»•i máº­t kháº©u: sá»‘ Ä‘iá»‡n thoáº¡i bá»‹ trÃ¹ng hoáº·c khÃ´ng thuá»™c tÃ i khoáº£n khÃ¡ch hÃ ng WP");
    if (!response.ok) throw new AppError(503, "UNAVAILABLE", `WP khÃ´ng Ä‘á»•i Ä‘Æ°á»£c máº­t kháº©u (HTTP ${response.status})`);
    return { phone };
  }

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
    if (!contract || ((actor.role === "sale-vn" || actor.role === "sale-vn-lead") && contract.lane !== "vn") || (actor.role === "sale-global" && contract.lane !== "global")) {
      throw new AppError(404, "NOT_FOUND", "Không tìm thấy hợp đồng");
    }
    return contract;
  }

  async status(actor: PublicUser, id: string) {
    const contract = await this.authorize(actor, id);
    const job = await this.repo!.get(id);
    const digits = (job?.so_dien_thoai ?? contract.phone ?? "").replace(/\D/g, "");
    const phone = digits.startsWith("84") && digits.length >= 10 && digits.length <= 11 ? `0${digits.slice(2)}` : digits;
    // A customer account can have been provisioned through another contract.
    // Reading status must never create an account or reset its password.
    const mapping = /^\d{8,15}$/.test(phone) ? await this.repo!.mapping(phone) : undefined;
    const selectedCustomer = !!(job?.ma_khach_hang_vn || job?.ma_khach_hang_global);
    // A mapping alone is not proof that this explicit contract assignment
    // finished. Do not report success for pending/failed provisioning.
    const hasAccount = !!(job?.wp_user_id || (!selectedCustomer && mapping?.wp_user_id));
    return {
      status: hasAccount ? "synced" : job?.trang_thai ?? "not_requested",
      phone: phone || null,
      wpUserId: job?.wp_user_id ?? (!selectedCustomer ? mapping?.wp_user_id : null) ?? null,
      linked: hasAccount && (job?.trang_thai === "synced" || !selectedCustomer),
      potentialId: job?.ma_khach_hang_vn ?? job?.ma_khach_hang_global ?? null,
      potentialLane: job?.ma_khach_hang_vn ? "vn" : job?.ma_khach_hang_global ? "global" : null,
      created: job?.tai_khoan_moi ?? false,
      matchedByPhone: hasAccount && !!mapping && !job?.wp_user_id,
      attempts: job?.so_lan_thu ?? 0,
      error: hasAccount ? null : job?.loi ?? null,
      configured: this.configured(),
    };
  }

  async potentials(actor: PublicUser, id: string, search: string) {
    await this.authorize(actor, id);
    return this.repo!.potentials(search);
  }

  async createForPotential(actor: PublicUser, id: string, potentialId: string, lane: "vn"|"global") {
    const current = await this.status(actor, id);
    if (current.wpUserId) return current;
    if (!this.configured()) throw new AppError(503, "UNAVAILABLE", "Chưa cấu hình kết nối Speegocorp");
    const potential = await this.repo!.potential(potentialId, lane);
    if (!potential) throw new AppError(404, "NOT_FOUND", "Không tìm thấy khách hàng tiềm năng");
    const digits = (potential.phone ?? "").replace(/\D/g, "");
    const phone = digits.startsWith("84") && digits.length >= 10 && digits.length <= 11 ? `0${digits.slice(2)}` : digits;
    if (!/^\d{8,15}$/.test(phone)) throw new AppError(400, "VALIDATION_ERROR", "Khách hàng chưa có số điện thoại hợp lệ");
    if (!await this.repo!.selectPhone(id, phone, potentialId, lane)) throw new AppError(409, "CONFLICT", "Tài khoản đã được cấp hoặc đang xử lý. Vui lòng làm mới.");
    await this.provisionContract(id);
    return this.status(actor, id);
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
      const phone = (job.so_dien_thoai ?? contract?.phone ?? "").replace(/\D/g, "");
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

      const name = job.so_dien_thoai ? await this.repo.nameForPhone(normalized) : contract?.name;
      const body = JSON.stringify({ eventId: job.event_id, phone: normalized, name: name ?? normalized });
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
