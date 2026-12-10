-- Nhóm quyền kiêm nhiệm: người dùng có thể có thêm các vai trò phụ ngoài vai trò chính.
alter table public.nguoi_dung add column if not exists vai_tro_phu text[] not null default '{}';
