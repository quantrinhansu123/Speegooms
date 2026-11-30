CREATE TABLE IF NOT EXISTS crm.phan_hoi_khach_hang (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ma_hop_dong uuid NOT NULL REFERENCES crm.hop_dong(id) ON DELETE CASCADE,
  so_dien_thoai text NOT NULL,
  noi_dung text NOT NULL CHECK (length(noi_dung) BETWEEN 1 AND 2000),
  trang_thai text NOT NULL DEFAULT 'moi' CHECK (trang_thai IN ('moi','dang-xu-ly','da-xu-ly')),
  tra_loi text NOT NULL DEFAULT '',
  nguoi_tra_loi text,
  tra_loi_luc timestamptz,
  request_id uuid NOT NULL UNIQUE,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat_luc timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS phan_hoi_khach_hang_hop_dong ON crm.phan_hoi_khach_hang(ma_hop_dong,tao_luc DESC);
