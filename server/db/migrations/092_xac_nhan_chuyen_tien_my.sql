begin;

alter table ke_toan.de_nghi_chuyen_tien_my
  add column if not exists xac_nhan_luc timestamptz,
  add column if not exists nguoi_xac_nhan text,
  add column if not exists anh_bill_xac_nhan jsonb not null default '[]'::jsonb;

commit;
