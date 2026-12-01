begin;

-- Thêm phòng ban nhận mục tiêu và cho phép tự tạo loại mục tiêu.
alter table app.kpi_targets drop constraint if exists kpi_targets_department_check;
alter table app.kpi_targets add constraint kpi_targets_department_check
  check (department in ('sale-vn', 'sale-global', 'marketing', 'van-hanh', 'sourcing', 'kho', 'ke-toan', 'nhan-su'));

create table if not exists app.target_metrics (
  code text primary key check (code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$'),
  department text not null,
  name text not null,
  unit text not null default '',
  kind text not null default 'count' check (kind in ('count', 'money', 'rate')),
  created_at timestamptz not null default now()
);

commit;
