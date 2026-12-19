# Công cụ dự án

Chạy các lệnh từ thư mục gốc repo. Script Python dùng môi trường backend, ví dụ trên Windows:

```powershell
services/backend/.venv/Scripts/python.exe scripts/checks/check_connections.py
```

Trên Linux/macOS, thay executable bằng `services/backend/.venv/bin/python`, hoặc dùng `uv run --project services/backend --frozen python`.

| Thư mục | Script và mục đích |
| --- | --- |
| `dev/` | `dev.mjs`: khởi động backend, Admin và Web qua `npm run start:local` |
| `build/` | `build-site.mjs`: build Web và Admin thành một artifact qua `npm run build:site` |
| `ai/` | `ollama_worker.py`, `configure_ai_worker.py`: chạy/cấu hình worker; `audit_ai_translations.py`, `benchmark_translations.py`, `calibrate_translation_validator.py`: đánh giá bản dịch; `evaluate_fidelity.py`, `translation_fidelity.py`: chấm giữ tên riêng, số liệu và (với bản đã duyệt) ý nghĩa; `export_reviewed_pairs.py`: xuất cặp VI→ngôn ngữ đích đã được admin duyệt vào `.runtime` |
| `database/` | `setup_postgresql.py`, `migrate_cloud.py`, `repair_categories.py`, `link_supabase_media.py`: chuyển dữ liệu, sửa danh mục và nối media; `restore_drill.py`: diễn tập khôi phục backup PostgreSQL vào DB mới rồi xóa đúng DB đó |
| `admin/` | `create_admin.py`: tạo tài khoản quản trị bằng thao tác chủ động |
| `checks/` | `check_connections.py`, `smoke.py`, `verify_cloud_login.py`, `audit_media_storage.py`: kiểm tra kết nối, phát hành, đăng nhập và media |
| `testing/` | `e2e_backend.py`, `serve-built.mjs`: máy chủ test Playwright; `test_postgres.py`: cluster PostgreSQL tạm |
| `release/` | `release-bundle.mjs`, `release_preflight.py`, `release_migrate.py`, `release_control.py`: đóng gói và kiểm soát phát hành |
| `security/` | `security-audit.mjs`: xác minh/bổ sung bản vá dependency và xử lý audit theo chính sách |

Các script database, tài khoản, cấu hình worker và release có thể ghi dữ liệu khi được gọi với tùy chọn tương ứng. Đọc hướng dẫn của từng script và [runbook](../docs/operations/DEPLOYMENT-RUNBOOK.md) trước khi chạy trên môi trường nghiệp vụ.

Tên lệnh npm hiện có được giữ nguyên sau khi đổi đường dẫn. Hướng dẫn chức năng và vận hành nằm trong [chỉ mục tài liệu](../docs/README.md).
