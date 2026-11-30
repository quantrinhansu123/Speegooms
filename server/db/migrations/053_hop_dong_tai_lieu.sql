create table if not exists crm.hop_dong_tai_lieu (
  id uuid primary key default gen_random_uuid(),
  ma_hop_dong uuid not null references crm.hop_dong(id) on delete cascade,
  ten_file text not null,
  mime_type text not null,
  dung_luong bigint not null default 0,
  url text not null,
  public_id text not null,
  resource_type text not null check (resource_type in ('image', 'raw')),
  nguoi_tao text references public.nguoi_dung(ma_nguoi_dung) on delete set null,
  nhom_tao text not null check (nhom_tao in ('sale', 'ops')),
  tao_luc timestamptz not null default now()
);
create index if not exists hop_dong_tai_lieu_contract_created_idx
  on crm.hop_dong_tai_lieu (ma_hop_dong, tao_luc, id);
