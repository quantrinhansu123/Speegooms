-- Ngày báo cáo MKT. Dòng cũ để trống, người dùng bổ sung khi sửa.
alter table app.bao_cao_mkt add column if not exists ngay_bao_cao date;
