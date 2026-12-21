begin;

alter table app.bao_cao_mkt
    add column if not exists dich_vu text
    check (dich_vu in ('Sourcing', 'Logistisc', 'Gom cont', 'Tuyển dụng', 'Khác'));

commit;
