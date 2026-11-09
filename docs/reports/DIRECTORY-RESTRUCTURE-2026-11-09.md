# Sắp xếp thư mục ngày 09/11/2026

Đã di chuyển 110 tệp được Git quản lý; đối chiếu đủ 254 tệp ban đầu tại đường dẫn tương ứng. Ảnh và bằng chứng JSON được giữ nguyên nội dung. Không chạy migration trên database nghiệp vụ, thay dependency hoặc triển khai cloud trong đợt này.

## Thay đổi

| Trước | Sau |
| --- | --- |
| Các màn hình/hook Admin để phẳng trong `src/` | `src/app/`, `src/features/`, `src/shared/`, `src/styles/` |
| Màn hình/hook Web để phẳng trong `src/` | `src/app/`, `src/features/`, `src/styles/`; `main.tsx` chỉ khởi động React |
| Component Mobile ở `App.tsx` và `src/` | Component gốc tại `src/app/`, tính năng tại `src/features/`, kết nối tại `src/services/`; giữ entry Expo |
| `cloudflare/` | `services/edge/src/`; giữ `functions/` tại gốc theo quy ước Cloudflare Pages |
| Script để phẳng | Nhóm theo build, dev, AI, database, quản trị, kiểm tra, kiểm thử, release và security |
| Kiểm thử Node ở `tests/` | `tests/unit/`; giữ `tests/e2e/`, `tests/qr/`, `tests/fixtures/` |
| Tài liệu để phẳng | `docs/architecture/`, `docs/guides/`, `docs/operations/`, `docs/reports/` |

Đã cập nhật import, npm scripts, Docker COPY, GitHub Actions, Wrangler, Playwright, TypeScript và liên kết tài liệu. Các lệnh npm hiện có giữ nguyên; thêm `npm run test:unit` để chạy toàn bộ kiểm thử Node. Script gọi bằng đường dẫn trực tiếp dùng vị trí mới, xem [danh mục script](../../scripts/README.md).

## Kết quả kiểm tra local

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run typecheck` | Đạt cho Admin, Web, edge và Mobile |
| Ruff cho app, tests, migrations và scripts | Đạt |
| Backend `pytest -q` | 286 passed, 11 skipped; database/media kiểm thử riêng |
| `npm run test:unit` | 55 passed; cũng đạt trên Node 22.22.0 |
| `npm run check:worker` | Build Web/Admin và Worker dry-run đạt, exit 0 |
| Playwright trên artifact đã build | 112 passed, 56 desktop + 56 trình duyệt mô phỏng điện thoại, exit 0 |
| Playwright QR | 8 passed, exit 0 |
| Expo export Android + iOS | Hai bundle tạo thành công trong `.runtime/structure-mobile/` |
| Kiểm tra đường dẫn và tài liệu | Đủ tệp ban đầu, không còn tham chiếu thực thi tới đường dẫn cũ, không có liên kết Markdown hỏng |
| `git diff --check` | Đạt |

Playwright chạy với các máy chủ fixture khởi động riêng và cấu hình tạm bỏ `webServer` để tránh vấn đề dừng máy chủ trên Windows. Báo cáo JSON local ở `.runtime/structure-e2e.json`, `.runtime/structure-qr.json`; mapping và kết quả kiểm tra tệp ở `.runtime/restructure-map.json`, `.runtime/structure-verification.json`. Các máy chủ kiểm thử đã được dừng.

Wrangler có thông báo không ghi được log mặc định ngoài workspace; bước build và dry-run vẫn hoàn tất với exit 0. Không chạy Docker hoặc GitHub Actions trong lượt này. Các kiểm thử PostgreSQL cần môi trường riêng vẫn bị bỏ qua; không có kết quả PostgreSQL mới trong đợt sắp xếp. Kiểm thử UI dùng mock cho GPS/TTS và dịch vụ ngoài; export Mobile không thay cho kiểm thử thiết bị thật.

Xem [cấu trúc và quy ước](../architecture/PROJECT-STRUCTURE.md), [chỉ mục tài liệu](../README.md). Kết quả trên ghi nhận kiểm tra local; trạng thái CI và phát hành được theo dõi riêng trên GitHub.
