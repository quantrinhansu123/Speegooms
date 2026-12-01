begin;

-- Thông tin ngân hàng của người nhận và phí chuyển tiền trên đề nghị thanh toán.
alter table ke_toan.danh_ba_nguoi_nhan add column if not exists so_tai_khoan text;
alter table ke_toan.danh_ba_nguoi_nhan add column if not exists ngan_hang text;
alter table ke_toan.de_nghi_thanh_toan add column if not exists so_tai_khoan text;
alter table ke_toan.de_nghi_thanh_toan add column if not exists ngan_hang text;
alter table ke_toan.de_nghi_thanh_toan add column if not exists phi_chuyen_tien numeric(18,2) not null default 0 check (phi_chuyen_tien >= 0);

commit;
