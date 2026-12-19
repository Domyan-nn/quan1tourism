# Triển khai trên tài nguyên Free hiện có

Đọc [quy trình và quyền](CICD.md). Mốc schema lấy từ [release-metadata.json](../../services/backend/app/release-metadata.json), hiện là 0014, worker protocol 3. Không seed, chạy downgrade hoặc trỏ bản thử vào production.

## Thiết lập một lần

- Dùng GitHub Environment production, chọn riêng main và cấu hình các biến, secrets theo [CI/CD](CICD.md). Mặc định MIGRATION_APPROVED=false. Staging chạy tạm trên runner.
- Render giữ service Git hiện hữu, nhánh main, root services/backend, Auto-Deploy Off, gói free, health check `/api/v1/health/ready`, không có pre-deploy. Nhãn runtime trên service cũ là Node nhưng lệnh build là `python -m pip install uv==0.13.4 && python -m uv sync --locked --no-dev`, start là `.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Không áp Blueprint tạo thêm service. render.yaml mô tả phương án Docker.
- Render dùng APP_ENV=production, QUAN1_IGNORE_LOCAL_ENV=1, COOKIE_SECURE=true, AI_MODE=worker, MEDIA_ROOT=/tmp/quan1-media và cấu hình [ảnh Supabase](../guides/SUPABASE-MEDIA.md). Tệp bền vững trong bucket private place-images. DB dùng session pooler, khóa Storage chỉ ở backend.
- Tắt trigger tự phát hành Workers Builds trong dashboard nếu có quyền. Script build từ chối môi trường WORKERS_CI, nên trigger cũ còn bật sẽ báo lỗi riêng dù Actions đã đạt. Không bỏ chặn để sửa dấu đỏ. Giữ workers.dev và routes đã duyệt, kiểm tra tên Worker, account và origin. Không chạy deploy trực tiếp từ mã nguồn.

## Phát hành từng phiên bản

1. Kiểm tra PR và CI trước gộp. Đối chiếu migration từ schema thực tế, dừng các thao tác sửa nội dung trong cửa sổ nâng cấp. Từ máy tin cậy có PostgreSQL client, Python 3.12 và venv dự án, cấp qua môi trường riêng DATABASE_URL, SUPABASE_PROJECT_REF, SUPABASE_URL, SUPABASE_STORAGE_BUCKET, SUPABASE_SECRET_KEY. Không bật log biến môi trường.
2. Chạy tại gốc repo. Thay đường dẫn bằng thư mục mới do lệnh đầu in. Trên máy có PostGIS sẵn có thể bỏ đối số thư mục bin. Bản kiểm tra tạo cluster loopback tạm, dùng mật khẩu riêng, không kết nối database cloud. Với PostGIS, số dòng danh mục hệ tọa độ theo phiên bản extension được báo riêng.

```powershell
services/backend/.venv/Scripts/python.exe scripts/database/backup_release.py
services/backend/.venv/Scripts/python.exe scripts/database/verify_release_backup.py .runtime/backups/<thu-muc-moi> <duong-dan-bin-co-PostGIS>
```

3. Đối chiếu SHA-256, số bảng và ảnh, log restore, nâng cấp hai lần, các API 200 và schema đích. Bản sao chỉ bao gồm schema public và ảnh bucket của ứng dụng. Bảo quản file riêng, mã hóa và có thêm bản dự phòng nếu cần. Giữ nguyên tệp và lịch sử nội dung. Khi có lỗi, dừng trước migration.
4. Sau khi gộp, chờ Quality checks và Deploy staging đều thành công cho SHA main mới. Lấy ID của Deploy staging. Trong production, đặt VERIFIED_BACKUP bằng JSON một dòng có reference bằng `backup-` cộng SHA-256 của inventory.json, release là SHA main 40 ký tự, timestamp và database_identity từ inventory, restore_verified và media_verified là boolean true sau xác minh. Không đưa cả inventory lên GitHub. Để tạo JSON sau khi kiểm lại, chạy verify_release_backup.py với ba đối số theo thứ tự thư mục backup, thư mục bin PostgreSQL và SHA của bản main đang kiểm. Dùng chuỗi JSON sau VERIFIED_BACKUP. Đặt MIGRATION_APPROVED=true. Hai giờ tính từ lúc tạo backup, không được sửa mốc thời gian. Nếu quá hạn hoặc dữ liệu thay đổi đáng kể, sao lưu và kiểm tra lại.
5. Chọn Actions → Release production → Run workflow, nhánh main, nhập staging_run_id và backup_reference. Không điền URL, khóa hay đường dẫn. Gói staging được kiểm checksum lại trước migration. Đợi Render báo live và Cloudflare công bố xong. Kiểm tra production-receipt, `/api/v1/health/ready`, `/api/v1/version`, `/release.json` và ảnh, cả Web lẫn /admin/. Kết thúc bằng MIGRATION_APPROVED=false và xóa VERIFIED_BACKUP.
6. Nếu workflow dừng, đối chiếu reconcile, revision và deployment ID trước khi thử lại. [Xử lý sự cố](ROLLBACK-RUNBOOK.md). Khi API ngủ, cho phép khởi động lại. Nếu DB đang tạm dừng, xử lý trên Supabase trước.
