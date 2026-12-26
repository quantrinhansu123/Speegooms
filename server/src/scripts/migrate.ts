import { readFile } from "node:fs/promises";
import pg from "pg";
import { config } from "dotenv";
import { postgresSsl } from "../adapters/postgres/pool";
import { loadEnv } from "../config/env";
import { logger } from "../lib/logger";

config({ path: new URL("../../.env", import.meta.url) });

const env = loadEnv();
if (env.DB_PROVIDER !== "postgres" || !env.DATABASE_URL) {
  throw new Error("Migrate cần DB_PROVIDER=postgres và DATABASE_URL");
}

const client = new pg.Client({
  connectionString: env.DATABASE_URL,
  ssl: postgresSsl(env),
  connectionTimeoutMillis: 20_000,
  statement_timeout: 120_000,
  application_name: "speego-migrate",
});

const files = [
  "001_users.sql",
  "002_authz.sql",
  "003_crm_message.sql",
  "004_crm_lead.sql",
  "005_lead_mess_unique.sql",
  "006_crm_uuid_ids.sql",
  "007_viet_hoa_ten_bang_cot.sql",
  "008_chuan_hoa_ten_rang_buoc.sql",
  "009_bo_sung_sale_mess.sql",
  "010_tach_tuyen_mess.sql",
  "011_xoa_bang_cu.sql",
  "012_bao_gia.sql",
  "013_bao_gia_chi_tiet.sql",
  "014_ban_bao_gia_da_gui.sql",
  "015_mot_don_hai_bao_gia.sql",
  "016_hop_dong.sql",
  "017_hop_dong_tu_bao_gia.sql",
  "018_khoa_chinh_ten_id.sql",
  "019_hop_dong_gui_lai.sql",
  "020_hop_dong_ban_da_gui.sql",
  "021_mess_link_mess.sql",
  "022_thong_bao.sql",
  "023_hop_dong_loai_tien.sql",
  "024_hop_dong_dong_thanh_toan.sql",
  "025_hop_dong_anh_bill_theo_lan.sql",
  "026_hop_dong_dong_xac_nhan.sql",
  "027_tiem_nang_yeu_cau_chuyen.sql",
  "028_doi_chu_nhiem_thanh_chu_tiem.sql",
  "029_vai_tro_sourcing_logistics.sql",
  "030_luong_bao_gia_sourcing.sql",
  "031_ke_toan.sql",
  "031_thu_chi_doi_soat.sql",
  "032_nganh_hang_ly_do_chua_chot.sql",
  "033_quote_metrics_per_unit.sql",
  "034_tiem_nang_kich_thuoc_trong_luong_text.sql",
  "035_payment_payees_references.sql",
  "036_so_thu_chi_lien_ket_sao_ke.sql",
  "037_hop_dong_khoan_tien.sql",
  "038_thanh_toan_loai_tien.sql",
  "037_logistics_shipping_mode.sql",
  "039_tin_nhan_thong_tin_don_hang.sql",
  "040_nguon_khac.sql",
  "041_hop_dong_ty_gia_thuc_nhan.sql",
  "042_mess_nguon.sql",
  "043_mess_nguoi_tao.sql",
  "044_data_lanh.sql",
  "045_data_lanh_ban_giao_sale.sql",
  "046_data_lanh_nguoi_nhan.sql",
  "047_crm_handover_history.sql",
  "047_de_xuat.sql",
  "048_ledger_currency.sql",
  "048_chia_don.sql",
  "049_de_xuat_gop_y.sql",
  "050_hop_dong_tracking_milestones.sql",
  "051_customer_feedback.sql",
  "052_wp_customer_accounts.sql",
  "053_hop_dong_tai_lieu.sql",
  "050_ledger_receiving_accounts.sql",
  "051_hop_dong_ten_khach_hang.sql",
  "052_mess_processing_status.sql",
  "053_sale_global_lead.sql",
  "069_marketing.sql",
  "070_marketing_assignment_roles.sql",
  "071_department_kpis.sql",
  "072_marketing_kpi_settings.sql",
  "073_lead_brand_self_sourced.sql",
  "074_dau_moc_du_lieu_cu.sql",
  "075_hop_dong_nguoi_tao.sql",
  "076_thu_chi_noi_bo.sql",
  "077_hop_dong_thanh_toan_vuot.sql",
  "078_muc_tieu_theo_nguoi.sql",
  "079_lien_ket_sale_du_lieu_cu.sql",
  "080_muc_tieu_ma_chi_tieu.sql",
  "081_mess_dia_chi.sql",
  "082_freight_rate_settings.sql",
  "082_muc_tieu_loai_tu_tao.sql",
  "083_de_nghi_thanh_toan_ngan_hang.sql",
  "084_xac_nhan_tien_ve.sql",
  "085_hop_dong_ho_so.sql",
  "086_thu_chi_noi_dung.sql",
  "087_doi_tru_noi_bo.sql",
  "087_hop_dong_tai_lieu_ke_toan.sql",
  "088_ngay_du_thu_chi.sql",
  "089_thu_chi_ngan_hang.sql",
  "090_tai_khoan_so_ngan_hang.sql",
  "091_ke_toan_my.sql",
  "092_xac_nhan_chuyen_tien_my.sql",
  "093_thu_chi_anh_bill.sql",
  "094_muc_tieu_sale_my.sql",
  "095_sale09_sale_my.sql",
  "096_kpi_sale_my_ke_toan_my.sql",
  "097_vai_tro_phu.sql",
  "098_chia_don_theo_tuyen.sql",
  "099_thu_chi_noi_bo_us.sql",
  "100_customer_orders_match_contract_phone.sql",
  "101_wp_contract_customer_link.sql",
  "102_chuyen_tien_my_dinh_tuyen_quoc_gia.sql",
  "103_ty_gia_chung.sql",
  "104_nguon_khach_tiem_nang.sql",
  "105_dao_tao.sql",
  "106_dao_tao_tep_rieng.sql",
  "107_thong_bao_ban_giao_tuyen.sql",
  "108_nguon_speego_eu.sql",
  "109_sale_vn_lead.sql",
  "110_quyen_sale_theo_tai_khoan.sql",
  "111_bao_cao_mkt.sql",
  "112_bao_cao_mkt_dich_vu.sql",
  "113_bao_gia_ghi_chu_sourcing.sql",
  "114_bao_cao_mkt_ngay.sql",
  "115_thu_tien_van.sql",
  "116_bao_cao_mkt_nhap_tay.sql",
  "117_tuan_bat_dau_thu_hai.sql",
];

await client.connect();
try {
  await client.query("create extension if not exists pgcrypto");
  await client.query("create schema if not exists app");
  // Bảng theo dõi cũ tên tiếng Anh: đổi sang tiếng Việt nếu còn.
  await client.query(`do $$
  begin
    if to_regclass('app.schema_migrations') is not null
       and to_regclass('app.lich_su_cap_nhat_cau_truc') is null then
      alter table app.schema_migrations rename to lich_su_cap_nhat_cau_truc;
      alter table app.lich_su_cap_nhat_cau_truc rename column ten_file to ten_tep;
    end if;
  end $$`);
  await client.query(`create table if not exists app.lich_su_cap_nhat_cau_truc (
    ten_tep text primary key,
    ap_dung_luc timestamptz not null default now()
  )`);

  const applied = new Set(
    (
      await client.query<{ ten_tep: string }>("select ten_tep from app.lich_su_cap_nhat_cau_truc")
    ).rows.map((row) => row.ten_tep),
  );

  // DB cũ đã chạy 001-005 nhưng chưa có bảng theo dõi: ghi nhận baseline,
  // không chạy lại DDL cũ (sẽ tạo bảng tiếng Anh rỗng sau khi đã đổi tên).
  if (applied.size === 0) {
    const state = await client.query<{ co_users: boolean; co_nguoi_dung: boolean }>(
      `select to_regclass('public.users') is not null as co_users,
              to_regclass('public.nguoi_dung') is not null as co_nguoi_dung`,
    );
    const row = state.rows[0];
    // Chỉ baseline 001-005. 006 (đổi id sang uuid) idempotent nên chạy lại an toàn,
    // còn 007 chỉ chạy khi schema chưa được Việt hoá.
    const baseline = row?.co_users ? files.slice(0, 5) : row?.co_nguoi_dung ? files.slice(0, files.indexOf("030_luong_bao_gia_sourcing.sql")) : [];
    for (const file of baseline) {
      await client.query("insert into app.lich_su_cap_nhat_cau_truc (ten_tep) values ($1) on conflict do nothing", [file]);
      applied.add(file);
    }
    if (baseline.length > 0) logger.info("migration baseline", { count: baseline.length });
  }

  for (const file of files) {
    if (applied.has(file)) {
      logger.info("migration skipped", { file });
      continue;
    }
    const sql = await readFile(new URL(`../../db/migrations/${file}`, import.meta.url), "utf8");
    await client.query(sql);
    await client.query("insert into app.lich_su_cap_nhat_cau_truc (ten_tep) values ($1) on conflict do nothing", [file]);
    logger.info("migration applied", { file });
  }
} catch (err) {
  logger.error("migration failed", { err });
  process.exitCode = 1;
} finally {
  await client.end();
}
