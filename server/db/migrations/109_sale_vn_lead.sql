begin;
alter table public.nguoi_dung drop constraint if exists nguoi_dung_vai_tro_check;
alter table public.nguoi_dung add constraint nguoi_dung_vai_tro_check check (
 vai_tro in ('admin','ban-gd','marketing','marketing-lead','marketing-content','sale-vn','sale-vn-lead','sale-global','sale-global-lead','sale-intern','van-hanh','sourcing','logistics','ke-toan','hcns','phap-che')
);
commit;
