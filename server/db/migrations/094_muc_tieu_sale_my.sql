begin;

alter table app.kpi_targets drop constraint if exists kpi_targets_department_check;
alter table app.kpi_targets add constraint kpi_targets_department_check
  check (department in ('sale-vn', 'sale-global', 'sale-my', 'marketing', 'van-hanh', 'sourcing', 'kho', 'ke-toan', 'nhan-su'));

commit;
