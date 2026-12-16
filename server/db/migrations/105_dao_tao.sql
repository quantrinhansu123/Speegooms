-- Đào tạo: chương trình và tài liệu (PDF...) do Admin quản lý, mọi người xem.
create table if not exists app.dao_tao (
  id uuid primary key default gen_random_uuid(),
  loai text not null check (loai in ('PROGRAM', 'DOCUMENT')),
  tieu_de text not null check (length(btrim(tieu_de)) > 0),
  mo_ta text not null default '',
  duong_dan text,
  ten_tep text,
  kich_thuoc bigint,
  loai_tep text,
  tao_boi text not null default '',
  tao_luc timestamptz not null default now(),
  cap_nhat_luc timestamptz not null default now()
);
create index if not exists dao_tao_loai_tao_luc_idx on app.dao_tao (loai, tao_luc desc);
