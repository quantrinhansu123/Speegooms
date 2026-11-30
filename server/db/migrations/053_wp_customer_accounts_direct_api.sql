-- Convert the account provisioning state from the retired Vercel queue to direct WP API calls.
UPDATE crm.wp_cap_tai_khoan
SET trang_thai='error',
    loi=COALESCE(loi,'Đã chuyển sang gọi API trực tiếp. Hãy thử lại để đồng bộ tài khoản.'),
    khoa_den=NULL,
    khoa_token=NULL,
    thu_lai_luc=now(),
    cap_nhat_luc=now()
WHERE trang_thai='queued';

ALTER TABLE crm.wp_cap_tai_khoan
  DROP COLUMN IF EXISTS queue_message_id,
  DROP COLUMN IF EXISTS da_day_vao_queue_luc;

ALTER TABLE crm.wp_cap_tai_khoan
  DROP CONSTRAINT IF EXISTS wp_cap_tai_khoan_trang_thai_check;
ALTER TABLE crm.wp_cap_tai_khoan
  ADD CONSTRAINT wp_cap_tai_khoan_trang_thai_check
  CHECK (trang_thai IN ('pending','processing','synced','error','conflict'));

DROP TRIGGER IF EXISTS hop_dong_wp_customer_account ON crm.hop_dong;
CREATE OR REPLACE FUNCTION crm.track_wp_customer_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO crm.wp_cap_tai_khoan(ma_hop_dong) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER hop_dong_wp_customer_account AFTER INSERT ON crm.hop_dong
FOR EACH ROW EXECUTE FUNCTION crm.track_wp_customer_account();
DROP FUNCTION IF EXISTS crm.enqueue_wp_customer_account();

COMMENT ON TABLE crm.wp_cap_tai_khoan IS 'Trạng thái gọi API trực tiếp sang WordPress để cấp tài khoản theo hợp đồng.';
