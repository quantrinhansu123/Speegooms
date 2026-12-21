# Lưu tệp OMS trên Google Drive

1. Dùng thư mục trên **My Drive** có quyền truy cập chung **Hạn chế**. Thư mục cha cũng cần hạn chế. Chỉ cấp quyền trực tiếp cho người có nhiệm vụ quản lý tệp. Mã Apps Script từ chối thư mục chia sẻ rộng.
2. Tạo dự án Apps Script bằng tài khoản có quyền ghi vào thư mục. Thêm Code.gs và appsscript.json từ thư mục này. Trong **Project settings → Script properties**, đặt OMS_DRIVE_FOLDER_ID và OMS_UPLOAD_TOKEN. Tạo token ngẫu nhiên dành riêng cho kết nối máy chủ và lưu qua nơi quản lý bí mật.
3. Triển khai loại **Web app**, chạy dưới tài khoản triển khai. Cấu hình quyền gọi phù hợp với máy chủ OMS. Nếu dùng quyền gọi **Anyone**, mã Apps Script vẫn yêu cầu token trong mỗi yêu cầu. Nếu chính sách Google Workspace không cho phép máy chủ gọi web app, dùng Drive API với tài khoản dịch vụ thay vì bật chia sẻ thư mục.
4. Cấu hình môi trường máy chủ OMS: DRIVE_STORAGE_ENDPOINT là URL /exec, DRIVE_STORAGE_TOKEN là token ở bước 2, DRIVE_STORAGE_ORIGIN là origin HTTPS của OMS. Giữ cấu hình Cloudinary để lưu ảnh và đọc tài liệu cũ cho đến khi chuyển xong.
5. Trên môi trường thử nghiệm, đăng nhập OMS, tải một ảnh và một PDF mẫu, kiểm tra ảnh vẫn ở Cloudinary, PDF xuất hiện trong Drive, rồi mở lại cả hai từ OMS. Mở đường dẫn OMS bằng cửa sổ chưa đăng nhập để kiểm tra yêu cầu đăng nhập. Dùng dữ liệu giả trong lần kiểm tra đầu.

Sau khi cấu hình Drive, API lưu tài liệu mới vào Drive. Ảnh và bill dạng ảnh tiếp tục lưu trên Cloudinary, kể cả ảnh tải qua mục tài liệu. Tài liệu được trả về với liên kết OMS có thời hạn 6 giờ.

Để kiểm kê tài liệu cũ, chạy lệnh sau với cấu hình PostgreSQL phù hợp:

```powershell
pnpm --filter @speego/server exec tsx src/scripts/migrate-documents-to-drive.ts
```

Sau khi OMS đã đọc được tài liệu từ Drive, chạy lại với `--apply`. Lệnh chỉ đổi liên kết sau khi tải lại và so sánh nội dung từng tệp. Bản nguồn Cloudinary được giữ lại. Có thể chạy lại để tiếp tục các bản ghi chưa chuyển.
