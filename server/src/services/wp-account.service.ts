import { createHmac,createHash,randomUUID } from "node:crypto";
import { send } from "@vercel/queue";
import type { PublicUser } from "@speego/shared";
import type { Env } from "../config/env";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";
import type { WpAccountRepository } from "../repositories/wp-account.repository";

export class WpAccountService {
  constructor(private readonly repo:WpAccountRepository|null,private readonly env:Env) {}
  private queueAvailable() { return process.env.VERCEL === "1" || Boolean(process.env.VERCEL_QUEUE_BASE_URL); }
  private configured() {
    if(!this.env.WP_ACCOUNT_PROVISION_URL||!this.env.WP_ACCOUNT_PROVISION_SECRET)return false;
    const url=new URL(this.env.WP_ACCOUNT_PROVISION_URL);
    const local=this.env.NODE_ENV!=="production"&&["localhost","127.0.0.1","host.docker.internal"].includes(url.hostname)&&url.protocol==="http:";
    return !url.username&&!url.password&&(url.protocol==="https:"||local)&&this.queueAvailable();
  }
  private async authorize(actor:PublicUser,id:string) {
    if(!this.repo)throw new AppError(503,"UNAVAILABLE","Chưa cấu hình dữ liệu tài khoản WP");
    const contract=await this.repo.contract(id);
    if(!contract||(actor.role==="sale-vn"&&contract.lane!=="vn")||(actor.role==="sale-global"&&contract.lane!=="global"))throw new AppError(404,"NOT_FOUND","Không tìm thấy hợp đồng");
    return contract;
  }
  async status(actor:PublicUser,id:string) {
    const contract=await this.authorize(actor,id);const job=await this.repo!.get(id);
    return {status:job?.trang_thai??"not_requested",phone:job?.so_dien_thoai??contract.phone,wpUserId:job?.wp_user_id??null,
      created:job?.tai_khoan_moi??false,attempts:job?.so_lan_thu??0,error:job?.loi??null,configured:this.configured()};
  }
  async retry(actor:PublicUser,id:string) {
    await this.authorize(actor,id);
    if(!this.configured())throw new AppError(503,"UNAVAILABLE","Chưa cấu hình URL/secret cấp tài khoản WP");
    await this.repo!.enqueue(id);
    try { await this.dispatchContract(id); }
    catch { throw new AppError(503,"UNAVAILABLE","Đã lưu yêu cầu nhưng chưa đẩy được vào queue. Hệ thống sẽ thử lại."); }
    return this.status(actor,id);
  }
  async dispatchContract(id:string) {
    if(!this.repo||!this.configured())throw new AppError(503,"UNAVAILABLE","Chưa cấu hình API WP hoặc Vercel Queues");
    const job=await this.repo.get(id);
    if(!job||job.trang_thai!=="pending")return;
    const result=await send("wp-customer-account",{contractId:job.ma_hop_dong,eventId:job.event_id},{
      idempotencyKey:`wp-customer-account:${job.event_id}`,retentionSeconds:604800,
    });
    await this.repo.markQueued(job,result.messageId);
  }
  async dispatchPending() {
    if(!this.repo||!this.configured())return {sent:0,failed:0};
    const jobs=await this.repo.dispatchable();let sent=0,failed=0;
    for(const job of jobs){try{await this.dispatchContract(job.ma_hop_dong);sent++;}catch{failed++;logger.warn("WP account outbox publish failed",{contractId:job.ma_hop_dong});}}
    return {sent,failed};
  }
  async processQueued(id:string,eventId:string):Promise<"ack"|"retry"> {
    if(!this.repo||!this.configured())return "retry";
    const prior=await this.repo.get(id);
    if(!prior||prior.event_id!==eventId)return "ack";
    if(["synced","error","conflict"].includes(prior.trang_thai))return "ack";
    const job=await this.repo.claim(id,eventId);
    if(!job)return prior.trang_thai==="pending"?"retry":"ack";
    try {
      const contract=await this.repo.contract(job.ma_hop_dong);
      const phone=(contract?.phone??"").replace(/\D/g,"");
      const normalized=phone.startsWith("84")&&phone.length>=10&&phone.length<=11?`0${phone.slice(2)}`:phone;
      if(!/^\d{8,15}$/.test(normalized)){await this.repo.fail(job,"Khách hàng chưa có số điện thoại hợp lệ.",true);return "ack";}
      if(job.so_dien_thoai&&job.so_dien_thoai!==normalized){await this.repo.fail(job,"Số điện thoại đã thay đổi. Cần nhân viên kiểm tra.",true);return "ack";}
      const existing=await this.repo.mapping(normalized);
      if(existing){
        try { await this.repo.finish(job,normalized,Number(existing.wp_user_id),false);return "ack"; }
        catch { await this.repo.fail(job,"Số điện thoại đang ánh xạ tới tài khoản WP khác. Cần nhân viên kiểm tra.",true);return "ack"; }
      }
      const body=JSON.stringify({eventId:job.event_id,phone:normalized,name:contract?.name??normalized});
      const timestamp=String(Math.floor(Date.now()/1000)),nonce=randomUUID();
      const signature=createHmac("sha256",this.env.WP_ACCOUNT_PROVISION_SECRET!).update(`${timestamp}.${nonce}.${createHash("sha256").update(body).digest("hex")}`).digest("hex");
      const response=await fetch(this.env.WP_ACCOUNT_PROVISION_URL!,{method:"POST",redirect:"error",signal:AbortSignal.timeout(8000),
        headers:{"Content-Type":"application/json","X-Speego-Timestamp":timestamp,"X-Speego-Nonce":nonce,"X-Speego-Signature":signature},body});
      if(!response.ok){await this.repo.fail(job,response.status===409?"Số điện thoại trùng tài khoản không phù hợp. Cần kiểm tra.":`WP trả lỗi ${response.status}.`,response.status===409);return response.status===409?"ack":(job.so_lan_thu>=10?"ack":"retry");}
      const data=await response.json() as {userId?:unknown;created?:unknown;phone?:unknown};
      if(!Number.isSafeInteger(data.userId)||Number(data.userId)<1||typeof data.created!=="boolean"||data.phone!==normalized)throw new Error("Invalid response");
      try { await this.repo.finish(job,normalized,Number(data.userId),data.created); }
      catch { await this.repo.fail(job,"Số điện thoại đang ánh xạ tới tài khoản WP khác. Cần nhân viên kiểm tra.",true);return "ack"; }
      return "ack";
    } catch {
      await this.repo.fail(job,"Chưa kết nối được WP hoặc phản hồi không hợp lệ. OMS sẽ thử lại.");
      return job.so_lan_thu>=10?"ack":"retry";
    }
  }
}
