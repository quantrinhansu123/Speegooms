-- Ảnh bill chi tiền (hoặc thu tiền) đính kèm khoản thu chi nội bộ; lưu danh sách đường dẫn ảnh HTTPS.
ALTER TABLE ke_toan.so_thu_chi
  ADD COLUMN IF NOT EXISTS anh_bill jsonb NOT NULL DEFAULT '[]'::jsonb;
