# Trạng thái bàn giao

Các trạng thái: **chưa làm**, **đang làm**, **đã làm chưa kiểm thử**, **đã kiểm thử**, **bị chặn**.

Cập nhật ngày 09/11/2026. Trong đợt tour đã chạy toàn bộ backend SQLite (286 đạt, 11 bỏ qua dành cho PostgreSQL), PostgreSQL 18.6 tạm (297 đạt), 55 Node tests và 112 E2E desktop/Pixel 7 mô phỏng. Kết quả, phạm vi Mobile và checklist thực địa nằm tại [TOUR-PILOT](./docs/guides/TOUR-PILOT.md). Các báo cáo [TEST-REPORT](./docs/reports/TEST-REPORT.md), [bàn giao 25/10](./docs/reports/HANDOVER-2026-10-25.md), [GPS/TTS](./docs/reports/NARRATION-VERIFICATION.md) và [Expo SDK 58](./docs/guides/MOBILE-SDK58.md) giữ bằng chứng lịch sử theo ngày. Chưa migrate database nghiệp vụ hoặc triển khai thay đổi tour trong đợt này.

| Mục | Trạng thái | Ghi chú |
| --- | --- | --- |
| Giai đoạn 0: kiểm tra repo và runtime | đã kiểm thử | Repo ban đầu trống, ghi tại docs/architecture/ARCHITECTURE.md |
| Admin tiếng Việt/Anh, responsive, chữ lớn | đã kiểm thử | Desktop/Pixel 7 mô phỏng, lưu lựa chọn sau reload |
| Danh sách, tìm kiếm không dấu, bộ lọc, phân trang | đã kiểm thử | Backend + thao tác tìm kiếm/empty/filter trên trình duyệt |
| Tạo/sửa địa điểm, bản dịch văn bản, upload ảnh | đã kiểm thử | Backend và luồng duyệt/xuất bản trên trình duyệt |
| Gửi duyệt, duyệt, từ chối, xuất bản, lưu trữ | đã kiểm thử | Vai trò kiểm tra tại server |
| Snapshot bất biến, sửa nháp giữ bản công khai | đã kiểm thử | Backend regression tests |
| Lịch sử, khôi phục thành draft mới | đã kiểm thử | Không sửa snapshot phát hành |
| Trang du khách và TTS từ văn bản | đã kiểm thử | Kiểm tra lời gọi Web Speech API bằng mock; cần nghe giọng thật trên thiết bị |
| Alembic SQLite và seed 12 POI/hai tour mẫu | đã kiểm thử | Migration đến 0013, seed lặp giữ chỉnh sửa; POI/tour mới đều là nháp |
| Danh sách mở rộng 15 ngôn ngữ | đã kiểm thử | Admin thêm/sửa/bật/tắt, cấu hình bắt buộc; frontend đọc từ DB |
| Bảng bản dịch chuẩn hóa | đã kiểm thử | Khóa chính địa điểm/ngôn ngữ, khóa ngoại, chỉ lưu văn bản |
| Khả năng tiếp cận admin | đã kiểm thử | Axe WCAG 2 A/AA + 2.1 AA: login, danh sách, bước 1 editor; không phải chứng nhận toàn bộ sản phẩm |
| Lệnh chạy local một terminal | đã kiểm thử | Ba URL trả 200; phím q dừng, xác nhận cả ba cổng đóng |
| PostgreSQL | đã kiểm thử | 297 ca trên PostgreSQL 18.6 tạm, gồm migration/concurrency/importer; không suy ra schema cloud hiện tại |
| PostGIS | đã làm chưa kiểm thử | Nhánh extension tùy chọn; cần kiểm chứng riêng trên máy chủ có PostGIS |
| Nội dung mẫu | đã kiểm thử | Văn bản Việt/Anh, bản nháp; các ngôn ngữ khác cần biên tập bản dịch |
| Danh mục: tạo/xem/đổi tên/xóa trống | đã kiểm thử | Tên VI/EN, backend phân quyền; xem BILINGUAL-CATEGORIES và NARRATION-VERIFICATION |
| Tour và sắp xếp điểm | đã kiểm thử | Backend SQLite/PostgreSQL và E2E Admin, snapshot ghim POI, ẩn điểm gỡ tuyến; schema 0013 |
| Tiến độ tour Web | đã kiểm thử | E2E bắt đầu/mở lại/hoàn tất, phiên bản mới, lỗi lưu trữ và Back; không cần đăng nhập |
| Tiến độ tour Mobile native | đã làm chưa kiểm thử | TypeScript, Hermes export và logic dùng chung đạt; UI/SecureStore/vòng đời trên điện thoại thật còn chờ |
| Expo SDK 58/mobile và narration | đã kiểm thử | Có bản đồ, native auth, SecureStore, Expo Speech; báo cáo SDK/logic không thay nghiệm thu thiết bị |
| GPS foreground/geofence | đã kiểm thử | Logic dùng chung: độ chính xác, dwell, cooldown và trạng thái app; GPS thật còn cần thực địa |
| Gói tuyến offline (web service worker, mobile expo-file-system) | đã làm, kiểm thử trình duyệt | E2E desktop/Pixel 7 mô phỏng: tải, mất mạng, mở lại, đồng bộ sự kiện; chưa thử trên điện thoại thật |
| Đo hành trình tour (bắt đầu/điểm dừng/hoàn thành/lỗi giọng đọc) | đã kiểm thử | Backend, unit và E2E; Admin hiển thị theo tuyến; schema 0014 |
| Đồng bộ tiến độ giữa thiết bị | chưa làm | Tiến độ vẫn lưu trên từng thiết bị |
| TTS trình duyệt | đã kiểm thử | Không cần API key; giọng và kết nối phụ thuộc trình duyệt/hệ điều hành |
| Dịch AI hỗ trợ biên tập | đã kiểm thử | Queue/validator/duyệt có kiểm thử; model qwen3:4b chưa vượt pilot theo báo cáo AI-TRANSLATION-RELIABILITY |
| TTS máy chủ/audio sinh trước | chưa làm | Web Speech/Expo Speech hiện đọc văn bản trên thiết bị |
| Worker AI qua HTTPS và media Supabase | đã kiểm thử | Có báo cáo lịch sử tại CLOUD-DEPLOYMENT, SUPABASE-MEDIA và AI-TRANSLATION-RELIABILITY; không xác nhận cloud hiện tại |
| Worker Celery/Redis, S3 | chưa làm | Queue DB và Supabase Storage hiện có; chưa dùng các công nghệ này |
| Quản trị tài khoản/đa vai trò | chưa làm | Có role visitor/editor/reviewer/admin và auth web/native; chưa có UI quản trị tài khoản hoặc nhiều role trên một user |
| Thống kê visits/presence/view/listen và chống trùng | đã kiểm thử | Theo phiên/cửa sổ thời gian, không đếm staff; listen bắt đầu không chứng minh nghe hết; xem SITE-STATISTICS/MAPS-STATISTICS |
| GPS nền/khóa màn hình/cuộc gọi trên thiết bị | chưa làm | Mobile hiện foreground; nghiệm thu hành vi nền, giọng thật và gián đoạn trên điện thoại còn thiếu |
| CI build/typecheck/tests | đã kiểm thử | Có workflow Ubuntu, PostgreSQL 17/18, build/E2E/security và runbook; bằng chứng từng run tại CICD/CICD-VERIFICATION, đợt tour chưa có run cloud mới được xác nhận |
| Diễn tập backup/restore | đã kiểm thử trên cluster tạm | `scripts/database/restore_drill.py --disposable` đạt; chưa diễn tập với archive production và media |
| Load test | chưa làm | Chưa đo khả năng phục vụ |
| Phát hành thay đổi tour lên cloud | chưa làm | Chưa deploy hoặc migrate schema 0013 vào DB nghiệp vụ trong đợt này; đối chiếu artifact/schema bằng runbook trước phát hành |
