-- Tuần báo cáo đổi từ CN–T7 sang T2–CN: mục tiêu tuần đã giao (đánh mốc Chủ nhật) dời sang Thứ Hai kế tiếp.
update app.kpi_targets set start_date = start_date + 1
where period = 'week' and extract(dow from start_date) = 0;
