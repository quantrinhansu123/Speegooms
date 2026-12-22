-- BC Media và BC Content: cột chung là ngày và nhân sự, các chỉ số riêng theo loại nằm trong du_lieu.
create table if not exists app.bao_cao_mkt_nhap_tay (
    id uuid primary key default gen_random_uuid(),
    loai text not null check (loai in ('media', 'content')),
    ngay_bao_cao date not null,
    mkt text not null,
    du_lieu jsonb not null,
    tao_luc timestamptz not null default now()
);
create index if not exists bao_cao_mkt_nhap_tay_idx on app.bao_cao_mkt_nhap_tay (loai, ngay_bao_cao desc);
