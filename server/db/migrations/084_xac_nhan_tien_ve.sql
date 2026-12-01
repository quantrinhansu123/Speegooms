begin;

-- Đề nghị xác nhận tiền về: Kế toán VN gửi bill khách chuyển, Kế toán US xác nhận số tiền thực nhận.
create table if not exists ke_toan.xac_nhan_tien_ve (
  id uuid primary key default gen_random_uuid(),
  ma_hien_thi text not null unique default app.next_code('XNTV'),
  ten_khach_hang text not null check (btrim(ten_khach_hang) <> ''),
  ten_hang_hoa text not null check (btrim(ten_hang_hoa) <> ''),
  so_tien numeric(18,2) not null check (so_tien > 0),
  tien_te char(3) not null default 'VND',
  anh_bill_khach jsonb not null default '[]'::jsonb,
  trang_thai text not null default 'CHO_XAC_NHAN' check (trang_thai in ('CHO_XAC_NHAN', 'DA_XAC_NHAN')),
  nguoi_gui text,
  gui_luc timestamptz not null default now(),
  anh_bill_xac_nhan jsonb not null default '[]'::jsonb,
  so_tien_thuc_nhan numeric(18,2),
  phi_chuyen_tien numeric(18,2) not null default 0 check (phi_chuyen_tien >= 0),
  phan_hoi text,
  nguoi_xac_nhan text,
  xac_nhan_luc timestamptz
);

commit;
