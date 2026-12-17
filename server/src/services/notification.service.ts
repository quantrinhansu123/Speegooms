import { quoteNotifyRoles, type CrmLane, type PublicUser, type QuoteDesk, type Role } from "@speego/shared";
import { AppError } from "../lib/errors";
import type { NotificationDraft, NotificationRecord, NotificationRepository } from "../repositories/notification.repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function salePath(lane: CrmLane, suffix: "rfq" | "hop-dong"): string {
  return lane === "vn" ? `/sale-viet-nam/${suffix}` : `/sale-global/${suffix}`;
}

function deskPath(desk: QuoteDesk): string {
  return desk === "logistics" ? "/van-hanh/logistics-bao-gia" : "/van-hanh/sourcing-bao-gia";
}

/** Deep-link tới đúng bản ghi trên trang danh sách (`?id=` + `lane` khi cần). */
function recordHref(path: string, id: string, lane?: CrmLane): string {
  const query = new URLSearchParams({ id });
  if (lane) query.set("lane", lane);
  return `${path}?${query}`;
}

function laneLabel(lane: CrmLane): string {
  return lane === "vn" ? "Việt Nam" : "Global";
}

export class NotificationService {
  constructor(private readonly notifications: NotificationRepository | null) {}

  list(userId: string): Promise<NotificationRecord[]> {
    return this.ready().listForUser(userId, 30);
  }

  unreadCount(userId: string): Promise<number> {
    return this.ready().unreadCount(userId);
  }

  async markRead(userId: string, id: string): Promise<void> {
    if (!UUID.test(id)) throw new AppError(404, "NOT_FOUND", "Không tìm thấy thông báo");
    const ok = await this.ready().markRead(userId, id);
    if (!ok) throw new AppError(404, "NOT_FOUND", "Không tìm thấy thông báo");
  }

  async markAllRead(userId: string): Promise<number> {
    return this.ready().markAllRead(userId);
  }

  async notifyRoles(input: {
    roles: readonly Role[];
    excludeUserId?: string | null;
    draft: NotificationDraft;
  }): Promise<void> {
    if (!this.notifications) return;
    const ids = await this.notifications.listUserIdsByRoles(input.roles);
    const recipients = [...new Set(ids)].filter((id) => id !== input.excludeUserId);
    if (recipients.length === 0) return;
    await this.notifications.createMany(recipients, input.draft);
  }

  /** Báo giá được chia xoay vòng cho đúng một người: chỉ người đó nhận thông báo. */
  async notifyQuoteAssigned(actor: PublicUser, assigneeId: string, lane: CrmLane, desk: QuoteDesk, quoteCode: string, quoteId: string): Promise<void> {
    if (!this.notifications || assigneeId === actor.id) return;
    await this.notifications.createMany([assigneeId], {
      type: "quote.request",
      title: "Báo giá mới được chia cho bạn",
      body: `${actor.name} yêu cầu báo giá ${quoteCode} (${desk}, ${laneLabel(lane)}). Đơn được chia cho bạn.`,
      href: recordHref(deskPath(desk), quoteId, lane),
      lane,
      refType: "quote",
      refId: quoteId,
      actorId: actor.id,
      skipIfUnread: true,
    });
  }

  /** Sourcing gửi lại báo giá cho Logistics: người phụ trách nhận thông báo có thông tin mới. */
  async notifyQuoteUpdatedForLogistics(actor: PublicUser, assigneeId: string, lane: CrmLane, quoteCode: string, quoteId: string): Promise<void> {
    if (!this.notifications || assigneeId === actor.id) return;
    await this.notifications.createMany([assigneeId], {
      type: "quote.request",
      title: "Sourcing đã gửi lại báo giá",
      body: `${actor.name} gửi lại báo giá ${quoteCode} (${laneLabel(lane)}) với thông tin đơn hàng mới. Kiểm tra và báo giá logistics.`,
      href: recordHref(deskPath("logistics"), quoteId, lane),
      lane,
      refType: "quote",
      refId: quoteId,
      actorId: actor.id,
      skipIfUnread: true,
    });
  }

  async notifyQuoteTransferred(actor: PublicUser, assigneeId: string, lane: CrmLane, desk: QuoteDesk, quoteId: string, quoteCode?: string | null): Promise<void> {
    if (!this.notifications || assigneeId === actor.id) return;
    await this.notifications.createMany([assigneeId], {
      type: "quote.request",
      title: "Báo giá được chuyển cho bạn",
      body: `${actor.name} đã chuyển báo giá ${quoteCode ?? ""} (${desk}, ${laneLabel(lane)}) cho bạn phụ trách.`,
      href: recordHref(deskPath(desk), quoteId, lane),
      lane,
      refType: "quote",
      refId: quoteId,
      actorId: actor.id,
    });
  }

  async notifyQuoteRequested(
    actor: PublicUser,
    lane: CrmLane,
    desk: QuoteDesk,
    quoteCode: string,
    quoteId: string,
    customerKind?: string | null,
  ): Promise<void> {
    await this.notifyRoles({
      roles: quoteNotifyRoles(desk, customerKind).filter((role) => role === "admin" || role === "van-hanh"),
      excludeUserId: actor.id,
      draft: {
        type: "quote.request",
        title: "Yêu cầu báo giá chưa được phân công",
        body: `${actor.name} yêu cầu báo giá ${quoteCode} (${desk}, ${laneLabel(lane)}). Chưa có người nhận; kiểm tra Chia đơn và bàn giao lại.`,
        href: recordHref(deskPath(desk), quoteId, lane),
        lane,
        refType: "quote",
        refId: quoteId,
        actorId: actor.id,
        skipIfUnread: true,
      },
    });
  }

  /** Thông báo cho đúng những người được chọn (bỏ qua chính người thao tác). */
  async notifyUsers(ids: readonly string[], draft: NotificationDraft): Promise<void> {
    if (!this.notifications) return;
    const recipients = [...new Set(ids)].filter((id) => id !== draft.actorId);
    if (recipients.length) await this.notifications.createMany(recipients, draft);
  }

  /** Sale được chọn làm Sale care nhận thông báo trên chuông; bấm vào mở đúng khách trong Data khách hàng. */
  async notifyDataLanhHandover(actor: PublicUser, saleId: string, customerName: string, rowId: string): Promise<void> {
    if (!this.notifications || saleId === actor.id) return;
    await this.notifications.createMany([saleId], {
      type: "datalanh.handover",
      title: "Bàn giao data khách hàng",
      body: `${actor.name} bàn giao khách ${customerName} để bạn care tiếp.`,
      href: recordHref("/sale-viet-nam/data-lanh", rowId),
      refType: "data-lanh",
      refId: rowId,
      actorId: actor.id,
    });
  }

  async notifyCrmHandover(actor: Pick<PublicUser, "id" | "name"> & { role?: string }, lane: CrmLane, id: string, name: string, handlerId: string): Promise<void> {
    if (!this.notifications || handlerId === actor.id) return;
    const fromMarketing = actor.role === "marketing";
    await this.notifications.createMany([handlerId], {
      type: "crm.handover", title: fromMarketing ? "Marketing chuyển khách cho Sale" : "Bàn giao khách tiềm năng",
      body: fromMarketing ? `Marketing ${actor.name} vừa chuyển khách ${name} cho bạn, vào Khách tiềm năng để xử lý.` : `${actor.name} bàn giao khách ${name} để bạn tiếp tục xử lý.`,
      href: recordHref(lane === "vn" ? "/sale-viet-nam/tiem-nang" : "/sale-global/tiem-nang", id, lane),
      refType: "potential", refId: id, actorId: actor.id, lane,
    });
  }

  async notifyQuoteSent(actor: PublicUser, lane: CrmLane, desk: QuoteDesk, quoteCode: string, quoteId: string): Promise<void> {
    const saleRole: Role = lane === "vn" ? "sale-vn" : "sale-global";
    await this.notifyRoles({
      roles: [saleRole, "admin"],
      excludeUserId: actor.id,
      draft: {
        type: "quote.send",
        title: "Báo giá đã gửi",
        body: `${actor.name} đã gửi báo giá ${quoteCode} (${desk}, ${laneLabel(lane)}).`,
        href: recordHref(salePath(lane, "rfq"), quoteId, lane),
        lane,
        refType: "quote",
        refId: quoteId,
        actorId: actor.id,
      },
    });
  }

  async notifyQuoteReturned(
    actor: PublicUser,
    lane: CrmLane,
    desk: QuoteDesk,
    quoteCode: string,
    quoteId: string,
    customerKind?: string | null,
    assigneeId?: string,
  ): Promise<void> {
    const draft: NotificationDraft = {
      type: "quote.return",
      title: "Yêu cầu làm lại báo giá",
      body: `${actor.name} gửi lại báo giá ${quoteCode} (${desk}, ${laneLabel(lane)}).`,
      href: recordHref(deskPath(desk), quoteId, lane),
      lane,
      refType: "quote",
      refId: quoteId,
      actorId: actor.id,
    };
    if (assigneeId) await this.notifyUsers([assigneeId], draft);
    else await this.notifyRoles({
      roles: quoteNotifyRoles(desk, customerKind).filter((role) => role === "admin" || role === "van-hanh"),
      excludeUserId: actor.id,
      draft,
    });
  }

  async notifyContractCreated(actor: PublicUser, lane: CrmLane, contractCode: string, contractId: string): Promise<void> {
    await this.notifyRoles({
      roles: ["van-hanh", "admin"],
      excludeUserId: actor.id,
      draft: {
        type: "contract.create",
        title: "Hợp đồng mới",
        body: `${actor.name} tạo hợp đồng ${contractCode} (${laneLabel(lane)}).`,
        href: recordHref("/van-hanh/don-hang", contractId, lane),
        lane,
        refType: "contract",
        refId: contractId,
        actorId: actor.id,
      },
    });
  }

  async notifyContractResent(
    actor: PublicUser,
    lane: CrmLane,
    target: "ops" | "accounting" | "parties" | "ops-review",
    contractCode: string,
    contractId: string,
    feedback?: string,
  ): Promise<void> {
    if (target === "ops" || target === "ops-review") {
      const review = target === "ops-review";
      await this.notifyRoles({
        roles: review ? ["van-hanh"] : ["van-hanh", "admin"],
        excludeUserId: actor.id,
        draft: {
          type: "contract.resend.ops",
          title: review ? "Kế toán yêu cầu rà soát hợp đồng" : "Hợp đồng gửi Vận hành",
          body: review
            ? `${actor.name} đề nghị Vận hành rà soát hợp đồng ${contractCode} (${laneLabel(lane)}).`
            : `${actor.name} gửi lại hợp đồng ${contractCode} cho Vận hành (${laneLabel(lane)}).`,
          href: recordHref("/van-hanh/don-hang", contractId, lane),
          lane,
          refType: "contract",
          refId: contractId,
          actorId: actor.id,
        },
      });
      return;
    }
    if (target === "accounting") {
      await this.notifyRoles({
        roles: ["ke-toan", "admin"],
        excludeUserId: actor.id,
        draft: {
          type: "contract.resend.accounting",
          title: "Hợp đồng gửi Kế toán",
          body: `${actor.name} gửi lại hợp đồng ${contractCode} cho Kế toán (${laneLabel(lane)}).`,
          href: recordHref("/ke-toan/hop-dong", contractId, lane),
          lane,
          refType: "contract",
          refId: contractId,
          actorId: actor.id,
        },
      });
      return;
    }
    const saleRole: Role = lane === "vn" ? "sale-vn" : "sale-global";
    const body = feedback
      ? `${actor.name} phản hồi về hợp đồng ${contractCode} (${laneLabel(lane)}): ${feedback}`
      : `${actor.name} gửi lại hợp đồng ${contractCode} cho Sale và Vận hành (${laneLabel(lane)}).`;
    const title = feedback ? "Kế toán gửi phản hồi khác" : "Kế toán xác nhận hợp đồng";
    const type = feedback ? "contract.accounting.feedback" : "contract.resend.parties";
    await this.notifyRoles({
      roles: [saleRole, "admin"],
      excludeUserId: actor.id,
      draft: {
        type,
        title,
        body,
        href: recordHref(salePath(lane, "hop-dong"), contractId, lane),
        lane,
        refType: "contract",
        refId: contractId,
        actorId: actor.id,
      },
    });
    await this.notifyRoles({
      roles: ["van-hanh"],
      excludeUserId: actor.id,
      draft: {
        type,
        title,
        body,
        href: recordHref("/van-hanh/don-hang", contractId, lane),
        lane,
        refType: "contract",
        refId: contractId,
        actorId: actor.id,
      },
    });
  }

  /** Vận hành sửa thông tin hợp đồng: Sale của tuyến nhận thông báo, không cần chờ Vận hành bấm Gửi lại. */
  async notifyContractOpsUpdated(actor: PublicUser, lane: CrmLane, contractCode: string, contractId: string): Promise<void> {
    const saleRole: Role = lane === "vn" ? "sale-vn" : "sale-global";
    await this.notifyRoles({
      roles: [saleRole, "admin"],
      excludeUserId: actor.id,
      draft: {
        type: "contract.ops.updated",
        title: "Vận hành cập nhật hợp đồng",
        body: `${actor.name} vừa cập nhật thông tin vận hành của hợp đồng ${contractCode} (${laneLabel(lane)}).`,
        href: recordHref(salePath(lane, "hop-dong"), contractId, lane),
        lane,
        refType: "contract",
        refId: contractId,
        actorId: actor.id,
        skipIfUnread: true,
      },
    });
  }

  private ready(): NotificationRepository {
    if (!this.notifications) throw new AppError(503, "UNAVAILABLE", "Thông báo cần kết nối Postgres");
    return this.notifications;
  }
}
