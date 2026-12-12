BEGIN;

ALTER TABLE crm.chia_don_nguoi_nhan
  ADD COLUMN IF NOT EXISTS tuyen text NOT NULL DEFAULT 'vn' CHECK (tuyen IN ('vn', 'global'));

ALTER TABLE crm.chia_don_nguoi_nhan
  ALTER COLUMN tuyen DROP DEFAULT,
  DROP CONSTRAINT chia_don_nguoi_nhan_pkey,
  ADD PRIMARY KEY (tuyen, ban, nguoi_dung_id);

INSERT INTO crm.chia_don_nguoi_nhan (tuyen, ban, nguoi_dung_id, thu_tu, off_thu_cong)
SELECT 'global', m.ban, m.nguoi_dung_id, m.thu_tu, m.off_thu_cong
FROM crm.chia_don_nguoi_nhan m
JOIN public.nguoi_dung u ON u.ma_nguoi_dung = m.nguoi_dung_id
WHERE m.tuyen = 'vn' AND NOT (m.ban = 'logistics' AND lower(u.thu_dien_tu) = 'vh08@speegocorp.com')
ON CONFLICT DO NOTHING;

INSERT INTO crm.chia_don_nguoi_nhan (tuyen, ban, nguoi_dung_id, thu_tu)
SELECT 'vn', 'logistics', u.ma_nguoi_dung, (
  SELECT coalesce(max(thu_tu), 0) + 1 FROM crm.chia_don_nguoi_nhan WHERE tuyen = 'vn' AND ban = 'logistics'
)
FROM public.nguoi_dung u
WHERE lower(u.thu_dien_tu) = 'vh08@speegocorp.com' AND u.vai_tro = 'logistics'
ON CONFLICT (tuyen, ban, nguoi_dung_id) DO UPDATE SET off_thu_cong = false;

CREATE INDEX IF NOT EXISTS chia_don_tuyen_ban_luc_idx ON crm.chia_don (tuyen, ban, phan_cong_luc DESC);
DROP INDEX IF EXISTS crm.chia_don_ban_luc_idx;

COMMIT;
