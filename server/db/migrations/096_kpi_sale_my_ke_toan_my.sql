begin;

alter table app.kpi_definitions drop constraint if exists kpi_definitions_department_check;
alter table app.kpi_definitions add constraint kpi_definitions_department_check
  check (department in ('marketing', 'sale-vn', 'sale-global', 'sale-my', 'van-hanh', 'ke-toan', 'ke-toan-my', 'hcns', 'phap-che'));

commit;
