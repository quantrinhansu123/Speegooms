begin;

create table if not exists ke_toan.danh_ba_nguoi_nhan_my (
  ma text primary key default app.next_code('NNUS'),
  doi_tuong_nhan text not null check (doi_tuong_nhan in ('NHA_CUNG_CAP', 'DOI_TAC_VAN_CHUYEN')),
  ten text not null check (btrim(ten) <> ''),
  so_tai_khoan text not null check (btrim(so_tai_khoan) <> ''),
  ngan_hang text not null check (btrim(ngan_hang) <> ''),
  unique (doi_tuong_nhan, ten, so_tai_khoan, ngan_hang)
);

create table if not exists ke_toan.de_nghi_chuyen_tien_my (
  id uuid primary key default gen_random_uuid(),
  ma_hien_thi text not null unique default app.next_code('DNUS'),
  doi_tuong_nhan text not null check (doi_tuong_nhan in ('NHA_CUNG_CAP', 'DOI_TAC_VAN_CHUYEN')),
  nguoi_nhan text not null check (btrim(nguoi_nhan) <> ''),
  so_tai_khoan text not null check (btrim(so_tai_khoan) <> ''),
  ngan_hang text not null check (btrim(ngan_hang) <> ''),
  so_tien numeric(18,2) not null check (so_tien > 0),
  tien_te char(3) not null,
  noi_dung text not null check (btrim(noi_dung) <> ''),
  phi_chuyen_tien numeric(18,2) not null default 0 check (phi_chuyen_tien >= 0),
  nguoi_tao text not null,
  tao_luc timestamptz not null default now()
);

revoke all on table ke_toan.danh_ba_nguoi_nhan_my, ke_toan.de_nghi_chuyen_tien_my from public;

commit;
