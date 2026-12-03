-- Ngày dự thu / ngày dự chi do Kế toán nhập trên từng hợp đồng, dùng cho báo cáo thu chi theo hợp đồng và dòng tiền dự kiến.
ALTER TABLE crm.hop_dong
  ADD COLUMN IF NOT EXISTS ngay_du_thu date,
  ADD COLUMN IF NOT EXISTS ngay_du_chi date;
