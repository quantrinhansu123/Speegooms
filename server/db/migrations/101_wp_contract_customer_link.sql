-- Add explicit customer identity to the contract account outbox.
-- Existing jobs and quote/customer relationships remain unchanged.
ALTER TABLE crm.wp_cap_tai_khoan
  ADD COLUMN ma_khach_hang_vn uuid REFERENCES crm.khach_hang_tiem_nang_viet_nam(id) ON DELETE RESTRICT,
  ADD COLUMN ma_khach_hang_global uuid REFERENCES crm.khach_hang_tiem_nang_global(id) ON DELETE RESTRICT,
  ADD CONSTRAINT wp_cap_tai_khoan_one_customer CHECK (num_nonnulls(ma_khach_hang_vn, ma_khach_hang_global) <= 1);
COMMENT ON COLUMN crm.wp_cap_tai_khoan.ma_khach_hang_vn IS 'Customer explicitly selected for the contract Speegocorp account; effective only after synced.';
COMMENT ON COLUMN crm.wp_cap_tai_khoan.ma_khach_hang_global IS 'Global customer explicitly selected for the contract Speegocorp account; effective only after synced.';
