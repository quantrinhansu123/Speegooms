import type { PublicUser } from "@speego/shared";
import { AppError } from "../lib/errors";
import type { CustomerFeedbackRepository } from "../repositories/customer-feedback.repository";
import type { CrmService } from "./crm.service";
import type { NotificationService } from "./notification.service";

export class CustomerFeedbackService {
  constructor(private readonly repository: CustomerFeedbackRepository | null, private readonly crm: CrmService, private readonly notifications: NotificationService) {}
  private ready() {
    if (!this.repository) throw new AppError(503, "UNAVAILABLE", "Phản hồi khách hàng chưa sẵn sàng");
    return this.repository;
  }
  private async customerContract(phone: string, id: string) {
    const orders = await this.crm.listCustomerOrdersByPhone(phone);
    const order = orders.find(order => order.contractId === id);
    if (!order) throw new AppError(404, "NOT_FOUND", "Không tìm thấy đơn hàng");
    return order;
  }
  async customerList(phone: string, id: string) {
    await this.customerContract(phone, id);
    return this.ready().list(id, phone);
  }
  async create(phone: string, id: string, message: string, requestId: string) {
    await this.customerContract(phone, id);
    const result = await this.ready().create(id, phone, message, requestId);
    if (!result) throw new AppError(409, "CONFLICT", "Mã yêu cầu đã được sử dụng cho phản hồi khác");
    if (result.created) {
      const contract = await this.ready().contract(id);
      if (contract) await this.notifications.notifyRoles({roles:["admin","van-hanh"], draft:{
        type:"customer.feedback", title:"Phản hồi mới từ khách hàng", body:`Hợp đồng ${contract.code} có phản hồi mới.`,
        href:`/van-hanh/don-hang?id=${id}&lane=${contract.lane}`, lane:contract.lane, refType:"contract", refId:id,
      }}).catch(() => undefined);
    }
    return result;
  }
  private async staffContract(actor: PublicUser, id: string) {
    const contract = await this.ready().contract(id);
    if (!contract || ((actor.role === "sale-vn" || actor.role === "sale-vn-lead") && contract.lane !== "vn") || (actor.role === "sale-global" && contract.lane !== "global")) {
      throw new AppError(404,"NOT_FOUND","Không tìm thấy hợp đồng");
    }
    return contract;
  }
  async staffList(actor: PublicUser, id: string) {
    await this.staffContract(actor,id);
    return this.ready().list(id);
  }
  async update(actor: PublicUser, contractId: string, id: string, reply: string, status: string) {
    await this.staffContract(actor,contractId);
    if (!await this.ready().update(contractId,id,reply,status,actor.id)) throw new AppError(404,"NOT_FOUND","Không tìm thấy phản hồi");
  }
}
