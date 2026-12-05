ALTER TABLE ke_toan.so_thu_chi
  ADD COLUMN IF NOT EXISTS tai_khoan_ngan_hang text;

ALTER TABLE ke_toan.so_thu_chi
  ADD CONSTRAINT so_thu_chi_tai_khoan_ngan_hang_chk CHECK (
    tai_khoan_ngan_hang IS NULL OR (
      khoan_muc::text IN ('THU_NGAN_HANG', 'CHI_NGAN_HANG')
      AND char_length(btrim(tai_khoan_ngan_hang)) BETWEEN 1 AND 200
    )
  );
