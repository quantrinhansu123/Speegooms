-- Tỷ giá chung toàn hệ thống do Admin cấu hình: số VND cho 1 đơn vị ngoại tệ. Nhân viên chỉ chọn loại tiền, hệ thống tự điền.
create table if not exists app.ty_gia_chung (
  tien_te char(3) primary key check (tien_te ~ '^[A-Z]{3}$' and tien_te <> 'VND'),
  vnd_moi_don_vi numeric(18, 4) not null check (vnd_moi_don_vi > 0),
  cap_nhat_luc timestamptz not null default now(),
  cap_nhat_boi text not null default ''
);

-- Lịch sử đổi tỷ giá để đối chiếu khi doanh thu/chi phí lệch.
create table if not exists app.ty_gia_chung_lich_su (
  id bigserial primary key,
  tien_te char(3) not null,
  vnd_moi_don_vi numeric(18, 4) not null,
  luc timestamptz not null default now(),
  boi text not null default ''
);
