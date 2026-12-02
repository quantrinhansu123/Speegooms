ALTER TABLE crm.hop_dong_tai_lieu
  DROP CONSTRAINT IF EXISTS hop_dong_tai_lieu_nhom_tao_check;

ALTER TABLE crm.hop_dong_tai_lieu
  ADD CONSTRAINT hop_dong_tai_lieu_nhom_tao_check CHECK (nhom_tao IN ('sale', 'ops', 'accounting'));
