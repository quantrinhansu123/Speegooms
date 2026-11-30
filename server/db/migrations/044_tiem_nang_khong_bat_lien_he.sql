-- Khách tiềm năng nhập từ hồ dữ liệu có thể chưa có số điện thoại hoặc email.
-- Mess đã cho phép trống liên hệ; bỏ ràng buộc tương ứng trên hai tuyến.

ALTER TABLE crm.khach_hang_tiem_nang_viet_nam
  DROP CONSTRAINT IF EXISTS khach_hang_tiem_nang_lien_he_chk_vn;

ALTER TABLE crm.khach_hang_tiem_nang_global
  DROP CONSTRAINT IF EXISTS khach_hang_tiem_nang_lien_he_chk_gl;
