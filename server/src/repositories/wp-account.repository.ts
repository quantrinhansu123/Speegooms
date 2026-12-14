import type pg from "pg";

export type AccountJob = {
  ma_hop_dong:string; event_id:string; trang_thai:string; so_lan_thu:number; so_dien_thoai:string|null;
  wp_user_id:string|null; tai_khoan_moi:boolean|null;
  ma_khach_hang_vn:string|null; ma_khach_hang_global:string|null;
  loi:string|null; cap_nhat_luc:Date; khoa_token:string|null;
};
export type AccountMapping = { so_dien_thoai:string; wp_user_id:string };
export class WpAccountRepository {
  constructor(private readonly pool:pg.Pool) {}
  async contract(id:string) {
    const result=await this.pool.query<{id:string;code:string;lane:"vn"|"global";name:string;phone:string|null}>(
      `select h.id::text,h.ma_hien_thi as code,h.tuyen as lane,h.ten_khach_hang as name,coalesce(h.so_dien_thoai_khach_hang,p.phone) as phone
       from crm.hop_dong h left join lateral (
         select l.so_dien_thoai_chuan as phone from crm.bao_gia_sourcing_viet_nam q join crm.khach_hang_tiem_nang_viet_nam l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='vn' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_logistics_viet_nam q join crm.khach_hang_tiem_nang_viet_nam l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='vn' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_sourcing_global q join crm.khach_hang_tiem_nang_global l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='global' and q.id=h.ma_bao_gia
         union all select l.so_dien_thoai_chuan from crm.bao_gia_logistics_global q join crm.khach_hang_tiem_nang_global l on l.id=q.ma_khach_hang_tiem_nang where h.tuyen='global' and q.id=h.ma_bao_gia
       ) p on true where h.id=$1::uuid limit 1`,[id]);
    return result.rows[0];
  }
  async potentials(search: string) {
    const result = await this.pool.query<{id:string; lane:"vn"|"global"; name:string; phone:string}>(`
      select * from (
        select id::text, 'vn'::text as lane, coalesce(nullif(ho_ten,''),ten_cong_ty,'Khách hàng') as name, so_dien_thoai_chuan as phone
        from crm.khach_hang_tiem_nang_viet_nam
        union all
        select id::text, 'global'::text, coalesce(nullif(ho_ten,''),ten_cong_ty,'Khách hàng'), so_dien_thoai_chuan
        from crm.khach_hang_tiem_nang_global
      ) p where phone is not null and phone <> '' and (name ilike $1 or phone ilike $1)
      order by name, lane, id limit 50`, ['%' + search.replace(/[\\%_]/g, "") + '%']);
    return result.rows;
  }
  async nameForPhone(phone: string) {
    const result = await this.pool.query<{name:string}>(`select coalesce(nullif(ho_ten,''),ten_cong_ty) as name from crm.khach_hang_tiem_nang_viet_nam where so_dien_thoai_chuan=$1
      union all select coalesce(nullif(ho_ten,''),ten_cong_ty) from crm.khach_hang_tiem_nang_global where so_dien_thoai_chuan=$1 limit 1`,[phone]);
    return result.rows[0]?.name;
  }
  async potential(id: string, lane: "vn"|"global") {
    const table = lane === "vn" ? "khach_hang_tiem_nang_viet_nam" : "khach_hang_tiem_nang_global";
    return (await this.pool.query<{name:string;phone:string}>(`select coalesce(nullif(ho_ten,''),ten_cong_ty,'Khách hàng') as name, so_dien_thoai_chuan as phone from crm.${table} where id=$1::uuid`, [id])).rows[0];
  }
  async selectPhone(id: string, phone: string, potentialId: string, lane: "vn"|"global") {
    return (await this.pool.query(`insert into crm.wp_cap_tai_khoan(ma_hop_dong,so_dien_thoai,ma_khach_hang_vn,ma_khach_hang_global)
      values($1::uuid,$2,case when $4='vn' then $3::uuid end,case when $4='global' then $3::uuid end)
      on conflict(ma_hop_dong) do update set so_dien_thoai=$2,ma_khach_hang_vn=excluded.ma_khach_hang_vn,ma_khach_hang_global=excluded.ma_khach_hang_global,
      event_id=gen_random_uuid(),trang_thai='pending',thu_lai_luc=now(),loi=null,so_lan_thu=0,khoa_den=null,khoa_token=null
      where crm.wp_cap_tai_khoan.wp_user_id is null and crm.wp_cap_tai_khoan.trang_thai <> 'synced'
      and (crm.wp_cap_tai_khoan.trang_thai <> 'processing' or crm.wp_cap_tai_khoan.khoa_den < now()) returning ma_hop_dong`,[id,phone,potentialId,lane])).rowCount === 1;
  }
  async get(id:string) {
    return (await this.pool.query<AccountJob>("select * from crm.wp_cap_tai_khoan where ma_hop_dong=$1::uuid",[id])).rows[0];
  }
  async mapping(phone:string) {
    return (await this.pool.query<AccountMapping>("select so_dien_thoai,wp_user_id from crm.wp_tai_khoan_khach_hang where so_dien_thoai=$1",[phone])).rows[0];
  }
  async prepareRetry(id:string) {
    await this.pool.query(`insert into crm.wp_cap_tai_khoan(ma_hop_dong) values($1::uuid) on conflict(ma_hop_dong)
      do update set trang_thai='pending',thu_lai_luc=now(),loi=null,so_lan_thu=0,khoa_den=null,khoa_token=null
      where crm.wp_cap_tai_khoan.trang_thai in ('pending','queued','error','conflict')
        or (crm.wp_cap_tai_khoan.trang_thai='processing' and crm.wp_cap_tai_khoan.khoa_den<now())`,[id]);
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
      const finished = await client.query(`update crm.wp_cap_tai_khoan set trang_thai='synced',so_dien_thoai=$3,wp_user_id=$4,tai_khoan_moi=$5,
        loi=null,khoa_den=null,khoa_token=null,cap_nhat_luc=now()
        where ma_hop_dong=$1::uuid and khoa_token=$2::uuid`,[job.ma_hop_dong,job.khoa_token,phone,userId,created]);
      if (finished.rowCount !== 1) throw new Error("Account provisioning lock expired");
      await client.query("commit");
    } catch(error) { await client.query("rollback"); throw error; }
    finally { client.release(); }
  }
  async fail(job:AccountJob,message:string,conflict=false) {
    await this.pool.query(`update crm.wp_cap_tai_khoan set trang_thai=$3,loi=$4,
      thu_lai_luc=now(),khoa_den=null,khoa_token=null,cap_nhat_luc=now()
      where ma_hop_dong=$1::uuid and khoa_token=$2::uuid`,
      [job.ma_hop_dong,job.khoa_token,conflict?'conflict':'error',message]);
  }
}
