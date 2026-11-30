import type pg from "pg";

export type AccountJob = {
  ma_hop_dong:string; event_id:string; trang_thai:string; so_lan_thu:number; so_dien_thoai:string|null;
  wp_user_id:string|null; tai_khoan_moi:boolean|null;
  loi:string|null; cap_nhat_luc:Date; khoa_token:string|null;
};
export type AccountMapping = { so_dien_thoai:string; wp_user_id:string };
export class WpAccountRepository {
  constructor(private readonly pool:pg.Pool) {}
  async contract(id:string) {
    const result=await this.pool.query<{id:string;code:string;lane:"vn"|"global";name:string;phone:string|null}>(
      `select h.id::text,h.ma_hien_thi as code,h.tuyen as lane,h.ten_khach_hang as name,p.phone
       from crm.hop_dong h left join lateral (
         select l.so_dien_thoai_chuan as phone from crm.bao_gia_sourcing_viet_nam q join crm.khach_hang_tiem_nang_viet_nam l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='vn' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_logistics_viet_nam q join crm.khach_hang_tiem_nang_viet_nam l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='vn' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_sourcing_global q join crm.khach_hang_tiem_nang_global l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='global' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_logistics_global q join crm.khach_hang_tiem_nang_global l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='global' and q.id=h.ma_bao_gia
       ) p on true where h.id=$1::uuid limit 1`,[id]);
    return result.rows[0];
  }
  async get(id:string) {
    return (await this.pool.query<AccountJob>("select * from crm.wp_cap_tai_khoan where ma_hop_dong=$1::uuid",[id])).rows[0];
  }
  async mapping(phone:string) {
    return (await this.pool.query<AccountMapping>("select so_dien_thoai,wp_user_id from crm.wp_tai_khoan_khach_hang where so_dien_thoai=$1",[phone])).rows[0];
  }
  async dispatchable(limit=50) {
    await this.pool.query(`update crm.wp_cap_tai_khoan set trang_thai='pending',khoa_den=null,khoa_token=null,
      thu_lai_luc=now(),cap_nhat_luc=now(),loi='Job xử lý bị gián đoạn; đang gửi lại vào queue.'
      where trang_thai='processing' and khoa_den<now()`);
    return (await this.pool.query<AccountJob>(`select * from crm.wp_cap_tai_khoan
      where trang_thai='pending' and thu_lai_luc<=now()
      order by tao_luc limit $1`,[limit])).rows;
  }
  async markQueued(job:AccountJob,messageId:string|null) {
    await this.pool.query(`update crm.wp_cap_tai_khoan set trang_thai='queued',loi=null,khoa_den=null,khoa_token=null,
      queue_message_id=$3,da_day_vao_queue_luc=now(),cap_nhat_luc=now()
      where ma_hop_dong=$1::uuid and event_id=$2::uuid and trang_thai='pending'`,[job.ma_hop_dong,job.event_id,messageId]);
  }
  async enqueue(id:string) {
    await this.pool.query(`insert into crm.wp_cap_tai_khoan(ma_hop_dong) values($1::uuid) on conflict(ma_hop_dong)
      do update set trang_thai='pending',thu_lai_luc=now(),loi=null,so_lan_thu=0,khoa_den=null,khoa_token=null,
        queue_message_id=null,da_day_vao_queue_luc=null
      where crm.wp_cap_tai_khoan.trang_thai in ('error','conflict')`,[id]);
  }
  async claim(id:string,eventId:string) {
    return (await this.pool.query<AccountJob>(`with picked as (
      select ma_hop_dong from crm.wp_cap_tai_khoan where ma_hop_dong=$1::uuid and event_id=$2::uuid
      and ((trang_thai in ('pending','queued') and thu_lai_luc<=now()) or (trang_thai='processing' and khoa_den<now()))
      for update skip locked
    ) update crm.wp_cap_tai_khoan j set trang_thai='processing',khoa_den=now()+interval '45 seconds',
      khoa_token=gen_random_uuid(),so_lan_thu=so_lan_thu+1,cap_nhat_luc=now()
      from picked where j.ma_hop_dong=picked.ma_hop_dong returning j.*`,[id,eventId])).rows[0];
  }
  async finish(job:AccountJob,phone:string,userId:number,created:boolean) {
    const client=await this.pool.connect();
    try {
      await client.query("begin");
      await client.query(`insert into crm.wp_tai_khoan_khach_hang(so_dien_thoai,wp_user_id)
        values($1,$2) on conflict(so_dien_thoai) do nothing`,[phone,userId]);
      const mapping=await client.query<{wp_user_id:string}>("select wp_user_id from crm.wp_tai_khoan_khach_hang where so_dien_thoai=$1 for update",[phone]);
      if(mapping.rows[0]?.wp_user_id!==String(userId))throw new Error("Phone account mapping conflict");
      await client.query(`update crm.wp_cap_tai_khoan set trang_thai='synced',so_dien_thoai=$3,wp_user_id=$4,tai_khoan_moi=$5,
        loi=null,khoa_den=null,khoa_token=null,cap_nhat_luc=now()
        where ma_hop_dong=$1::uuid and khoa_token=$2::uuid`,[job.ma_hop_dong,job.khoa_token,phone,userId,created]);
      await client.query("commit");
    } catch(error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  }
  async fail(job:AccountJob,message:string,conflict=false) {
    await this.pool.query(`update crm.wp_cap_tai_khoan set trang_thai=$3,loi=$4,
      thu_lai_luc=now()+($5::integer * interval '1 second'),khoa_den=null,khoa_token=null,cap_nhat_luc=now()
      where ma_hop_dong=$1::uuid and khoa_token=$2::uuid`,
      [job.ma_hop_dong,job.khoa_token,conflict?'conflict':job.so_lan_thu>=10?'error':'pending',message,Math.min(3600,30*2**Math.min(job.so_lan_thu,7))]);
  }
}
