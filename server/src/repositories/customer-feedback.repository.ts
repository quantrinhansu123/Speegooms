import type pg from "pg";

export class CustomerFeedbackRepository {
  constructor(private readonly pool: pg.Pool) {}

  async contract(id: string) {
    const result = await this.pool.query<{ id: string; code: string; lane: "vn" | "global" }>(
      "select id::text, ma_hien_thi as code, tuyen as lane from crm.hop_dong where id=$1::uuid", [id]);
    return result.rows[0];
  }

  async list(contractId: string, phone?: string) {
    const result = await this.pool.query(
      `select id::text, noi_dung as message, trang_thai as status, tra_loi as reply,
        tra_loi_luc as "repliedAt", tao_luc as "createdAt"
       from crm.phan_hoi_khach_hang where ma_hop_dong=$1::uuid
       and ($2::text is null or so_dien_thoai=app.normalize_phone($2)) order by tao_luc desc limit 100`,
      [contractId, phone ?? null]);
    return result.rows;
  }

  async create(contractId: string, phone: string, message: string, requestId: string) {
    const result = await this.pool.query(
      `insert into crm.phan_hoi_khach_hang(ma_hop_dong,so_dien_thoai,noi_dung,request_id)
       values($1::uuid,app.normalize_phone($2),$3,$4::uuid)
       on conflict(request_id) do nothing returning id::text`, [contractId, phone, message, requestId]);
    if (result.rows[0]) return { id: result.rows[0].id as string, created: true };
    const existing = await this.pool.query(
      `select id::text from crm.phan_hoi_khach_hang where request_id=$1::uuid and ma_hop_dong=$2::uuid
       and so_dien_thoai=app.normalize_phone($3) and noi_dung=$4`, [requestId, contractId, phone, message]);
    return existing.rows[0] ? { id: existing.rows[0].id as string, created: false } : null;
  }

  async update(contractId: string, id: string, reply: string, status: string, userId: string) {
    const result = await this.pool.query(
      `update crm.phan_hoi_khach_hang set tra_loi=$3, trang_thai=$4, nguoi_tra_loi=$5,
       tra_loi_luc=case when tra_loi is distinct from $3 then now() else tra_loi_luc end,
       cap_nhat_luc=now() where id=$1::uuid and ma_hop_dong=$2::uuid returning id::text`,
      [id, contractId, reply, status, userId]);
    return Boolean(result.rows[0]);
  }
}
