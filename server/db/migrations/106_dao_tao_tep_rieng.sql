-- Tệp đào tạo lưu ở Cloudinary dạng riêng tư: cần public_id và loại tài nguyên để cấp link xem có thời hạn.
alter table app.dao_tao add column if not exists ma_tep text;
alter table app.dao_tao add column if not exists loai_tai_nguyen text;
