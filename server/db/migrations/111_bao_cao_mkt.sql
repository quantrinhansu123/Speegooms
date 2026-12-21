begin;

create table if not exists app.bao_cao_mkt (
    id uuid primary key default gen_random_uuid(),
    mkt text not null,
    team text not null,
    san_pham text not null,
    thi_truong text not null,
    cpqc numeric(18, 2) not null default 0 check (cpqc >= 0),
    so_mess integer not null default 0 check (so_mess >= 0)
);

commit;
