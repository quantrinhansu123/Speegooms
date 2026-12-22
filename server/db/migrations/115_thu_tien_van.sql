-- Khoản mục thu tiền vận chuyển của khách.
ALTER TYPE ke_toan.khoan_muc_thu_chi ADD VALUE IF NOT EXISTS 'THU_VAN_CHUYEN';

ALTER TABLE ke_toan.so_thu_chi
  DROP CONSTRAINT IF EXISTS so_thu_chi_loai_khoan_chk,
  ADD CONSTRAINT so_thu_chi_loai_khoan_chk CHECK (
    (loai = 'THU' AND khoan_muc::text IN ('COC_KHACH', 'THU_KHACH', 'THU_VAN_CHUYEN', 'THU_NOI_BO', 'THU_NOI_BO_US', 'THU_DOI_TRU', 'THU_NGAN_HANG'))
    OR (loai = 'CHI' AND khoan_muc::text IN ('CHI_XUONG', 'CHI_VAN_CHUYEN', 'CHI_KHAC', 'CHI_NOI_BO', 'CHI_NOI_BO_US', 'CHI_DOI_TRU', 'CHI_NGAN_HANG'))
  );
