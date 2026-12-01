begin;

-- Hồ sơ hợp đồng (ảnh, bản scan, CCCD) tách khỏi tài liệu thanh toán / vận hành.
alter table crm.hop_dong_tai_lieu add column if not exists loai text not null default 'tai_lieu' check (loai in ('tai_lieu', 'ho_so'));

commit;
