ALTER TABLE crm.hop_dong
  ADD COLUMN IF NOT EXISTS so_dien_thoai_khach_hang text;

UPDATE crm.hop_dong h SET so_dien_thoai_khach_hang = l.so_dien_thoai_chuan
FROM crm.bao_gia_sourcing_viet_nam q
JOIN crm.khach_hang_tiem_nang_viet_nam l ON l.id = q.ma_khach_hang_tiem_nang
WHERE h.tuyen = 'vn' AND q.id = h.ma_bao_gia;

UPDATE crm.hop_dong h SET so_dien_thoai_khach_hang = l.so_dien_thoai_chuan
FROM crm.bao_gia_logistics_viet_nam q
JOIN crm.khach_hang_tiem_nang_viet_nam l ON l.id = q.ma_khach_hang_tiem_nang
WHERE h.tuyen = 'vn' AND q.id = h.ma_bao_gia;

UPDATE crm.hop_dong h SET so_dien_thoai_khach_hang = l.so_dien_thoai_chuan
FROM crm.bao_gia_sourcing_global q
JOIN crm.khach_hang_tiem_nang_global l ON l.id = q.ma_khach_hang_tiem_nang
WHERE h.tuyen = 'global' AND q.id = h.ma_bao_gia;

UPDATE crm.hop_dong h SET so_dien_thoai_khach_hang = l.so_dien_thoai_chuan
FROM crm.bao_gia_logistics_global q
JOIN crm.khach_hang_tiem_nang_global l ON l.id = q.ma_khach_hang_tiem_nang
WHERE h.tuyen = 'global' AND q.id = h.ma_bao_gia;

CREATE OR REPLACE FUNCTION crm.sync_contract_customer_phone() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.ma_bao_gia IS NULL THEN
    NEW.so_dien_thoai_khach_hang := NULLIF(regexp_replace(coalesce(NEW.so_dien_thoai_khach_hang, ''), '\\D', '', 'g'), '');
  ELSIF NEW.tuyen = 'vn' THEN
    SELECT l.so_dien_thoai_chuan INTO NEW.so_dien_thoai_khach_hang
    FROM (
      SELECT ma_khach_hang_tiem_nang FROM crm.bao_gia_sourcing_viet_nam WHERE id = NEW.ma_bao_gia
      UNION ALL SELECT ma_khach_hang_tiem_nang FROM crm.bao_gia_logistics_viet_nam WHERE id = NEW.ma_bao_gia
    ) q JOIN crm.khach_hang_tiem_nang_viet_nam l ON l.id = q.ma_khach_hang_tiem_nang LIMIT 1;
  ELSE
    SELECT l.so_dien_thoai_chuan INTO NEW.so_dien_thoai_khach_hang
    FROM (
      SELECT ma_khach_hang_tiem_nang FROM crm.bao_gia_sourcing_global WHERE id = NEW.ma_bao_gia
      UNION ALL SELECT ma_khach_hang_tiem_nang FROM crm.bao_gia_logistics_global WHERE id = NEW.ma_bao_gia
    ) q JOIN crm.khach_hang_tiem_nang_global l ON l.id = q.ma_khach_hang_tiem_nang LIMIT 1;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS hop_dong_sync_customer_phone ON crm.hop_dong;
CREATE TRIGGER hop_dong_sync_customer_phone
  BEFORE INSERT OR UPDATE OF tuyen, ma_bao_gia, so_dien_thoai_khach_hang ON crm.hop_dong
  FOR EACH ROW EXECUTE FUNCTION crm.sync_contract_customer_phone();
