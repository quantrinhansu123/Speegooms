-- Sale Mỹ dùng vai trò sale-global (menu /sale-my khớp quyền /sale-global); phòng ban "Sale Mỹ" để vào nhóm Giao mục tiêu Sale Mỹ.
update public.nguoi_dung
   set vai_tro = 'sale-global', phong_ban = 'Sale Mỹ'
 where lower(thu_dien_tu) = 'sale09@speegocorp.com' and vai_tro not in ('admin', 'ban-gd');
