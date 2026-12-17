-- Thông báo bàn giao khách tiềm năng trước đây không ghi tuyến nên bị ẩn khỏi chuông của Sale (lọc theo tuyến). Bổ sung tuyến từ đường dẫn.
update app.thong_bao
   set tuyen = substring(duong_dan from 'lane=(vn|global)')
 where loai = 'crm.handover' and tuyen is null and duong_dan ~ 'lane=(vn|global)';
