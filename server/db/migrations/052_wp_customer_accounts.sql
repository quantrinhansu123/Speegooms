-- Transactional outbox: a new contract always retains its account provisioning job.
CREATE TABLE IF NOT EXISTS crm.wp_cap_tai_khoan (
  ma_hop_dong uuid PRIMARY KEY REFERENCES crm.hop_dong(id) ON DELETE CASCADE,
  event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  trang_thai text NOT NULL DEFAULT 'pending' CHECK (trang_thai IN ('pending','queued','processing','synced','error','conflict')),
  so_lan_thu integer NOT NULL DEFAULT 0,
  thu_lai_luc timestamptz NOT NULL DEFAULT now(),
  khoa_den timestamptz,
  khoa_token uuid,
  so_dien_thoai text,
  queue_message_id text,
  da_day_vao_queue_luc timestamptz,
  wp_user_id bigint,
  tai_khoan_moi boolean,
  loi text,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wp_cap_tai_khoan_pending ON crm.wp_cap_tai_khoan(thu_lai_luc) WHERE trang_thai IN ('pending','processing');
-- Server database owner/service role only; browser Supabase clients get no policy.
ALTER TABLE crm.wp_cap_tai_khoan ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS crm.wp_tai_khoan_khach_hang (
  so_dien_thoai text PRIMARY KEY,
  wp_user_id bigint NOT NULL UNIQUE,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE crm.wp_tai_khoan_khach_hang ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION crm.enqueue_wp_customer_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO crm.wp_cap_tai_khoan(ma_hop_dong) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hop_dong_wp_customer_account ON crm.hop_dong;
CREATE TRIGGER hop_dong_wp_customer_account AFTER INSERT ON crm.hop_dong
FOR EACH ROW EXECUTE FUNCTION crm.enqueue_wp_customer_account();
COMMENT ON TABLE crm.wp_cap_tai_khoan IS 'Transactional outbox theo hợp đồng để phát job cấp tài khoản qua Vercel Queues.';
COMMENT ON TABLE crm.wp_tai_khoan_khach_hang IS 'Ánh xạ số điện thoại khách hàng sang tài khoản WordPress để tái sử dụng giữa các hợp đồng.';
