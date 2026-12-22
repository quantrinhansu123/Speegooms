-- Ghi chú riêng của Sourcing trên báo giá: Sale và Logistics xem.
-- Cột riêng để việc lưu cả phiếu báo giá không ghi đè.
ALTER TABLE crm.bao_gia_sourcing_viet_nam ADD COLUMN IF NOT EXISTS ghi_chu_sourcing text;
ALTER TABLE crm.bao_gia_sourcing_global ADD COLUMN IF NOT EXISTS ghi_chu_sourcing text;
