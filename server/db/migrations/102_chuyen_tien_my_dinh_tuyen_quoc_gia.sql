-- Kế toán Mỹ: thêm số định tuyến và quốc gia của ngân hàng (nhập tay) cho người nhận và đề nghị chuyển tiền.
alter table ke_toan.danh_ba_nguoi_nhan_my add column if not exists so_dinh_tuyen text not null default '', add column if not exists quoc_gia text not null default '';
alter table ke_toan.de_nghi_chuyen_tien_my add column if not exists so_dinh_tuyen text not null default '', add column if not exists quoc_gia text not null default '';
