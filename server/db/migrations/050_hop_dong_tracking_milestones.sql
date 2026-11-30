-- Dùng cột tracking hiện có cho mã quốc tế; bổ sung mã nội địa và các mốc ngày.
ALTER TABLE crm.hop_dong
  ADD COLUMN IF NOT EXISTS tracking_noi_dia text,
  ADD COLUMN IF NOT EXISTS ngay_roi_cang date,
  ADD COLUMN IF NOT EXISTS ngay_bat_dau_van_chuyen date,
  ADD COLUMN IF NOT EXISTS ngay_thong_quan date;

COMMENT ON COLUMN crm.hop_dong.tracking IS 'Mã tracking quốc tế hiển thị cho khách hàng.';
COMMENT ON COLUMN crm.hop_dong.tracking_noi_dia IS 'Mã tracking nội địa hiển thị cho khách hàng.';
COMMENT ON COLUMN crm.hop_dong.ngay_roi_cang IS 'Ngày tàu rời cảng.';
COMMENT ON COLUMN crm.hop_dong.ngay_bat_dau_van_chuyen IS 'Ngày trạng thái Vận hành chuyển sang Đang vận chuyển lần đầu.';
COMMENT ON COLUMN crm.hop_dong.ngay_thong_quan IS 'Ngày hàng được thông quan.';
