# Tour pilot · 09/11/2026

Đã bổ sung quản lý tuyến tham quan và hành trình du khách trên Web/Mobile. Phạm vi triển khai là P1 và phần chuẩn bị kỹ thuật của P0 trong [định hướng dự án](../reports/PROJECT-DEVELOPMENT-DIRECTION-2026-11-09.md). Nội dung và nghiệm thu điện thoại/đi thực địa vẫn cần người phụ trách xác nhận.

## Chức năng

- Admin tạo/sửa bản nháp tuyến, đặt tên/giới thiệu/thời lượng dự kiến, thêm và sắp xếp tối đa 30 địa điểm.
- Editor/reviewer xem tuyến; các thao tác ghi chỉ dành cho admin.
- Công bố cần xác nhận đã kiểm tra, tối thiểu hai điểm công khai có tọa độ và đầy đủ nội dung ở các ngôn ngữ bắt buộc đang bật.
- Mỗi lần công bố tạo snapshot tuyến, giữ thứ tự và đúng phiên bản bài của từng POI. Sửa nháp tuyến hoặc POI không thay bản tuyến đang phục vụ.
- Khi POI có phiên bản công khai mới, tuyến vẫn dùng phiên bản đã ghim. Muốn cập nhật, lưu nháp tuyến rồi công bố lại sau khi kiểm tra.
- Ẩn tuyến hoặc ẩn một POI làm tuyến ngừng hiển thị ở lần tải API tiếp theo; các snapshot lịch sử vẫn giữ lại.
- Du khách chọn tuyến, bắt đầu/tiếp tục, đọc/nghe từng điểm, đánh dấu hoàn thành, chọn lại điểm và tham quan lại sau khi kết thúc.
- Tiến độ lưu tại trình duyệt hoặc SecureStore trên điện thoại, không cần tài khoản. Phiên bản tuyến mới không kế thừa tiến độ phiên bản cũ. Lỗi lưu trữ không chặn tiến độ trong phiên đang mở.

Giao diện hỗ trợ Việt/Anh; bài thuyết minh theo danh sách ngôn ngữ hiện có. Tên/giới thiệu tuyến hiện là một bản văn bản do admin nhập, chưa có bảng bản dịch riêng cho metadata tuyến.

## Chuẩn bị local

Migration mới là `0013`; worker protocol giữ `3`. Trước khi nâng cấp database phát triển, xác định đúng cấu hình `DATABASE_URL` và sao lưu theo [runbook](../operations/ROLLBACK-RUNBOOK.md). Các bước này chưa được chạy trên database nghiệp vụ/cloud trong lượt triển khai.

Trong `services/backend`:

```powershell
uv run alembic upgrade head
```

Nếu cần dữ liệu mẫu **chỉ cho local**, dùng seed tường minh:

```powershell
uv run python -m app.seed --demo
```

Seed giữ nguyên dữ liệu đã sửa, thêm các bản nháp còn thiếu theo ID cố định. Có hai tuyến mẫu:

| ID | Các điểm mẫu theo thứ tự | Thời lượng nhập sẵn |
| --- | --- | --- |
| `demo-tour-heritage` | Dinh Độc Lập → Nhà thờ Đức Bà → Bưu điện Trung tâm | 45 phút |
| `demo-tour-riverside` | Nhà hát Thành phố → Phố đi bộ Nguyễn Huệ → Bến Bạch Đằng | 60 phút |

Thời lượng và đường đi là gợi ý để biên tập, chưa đo thực địa. Hai tuyến và toàn bộ POI mới từ seed đều là **bản nháp**, không tự công bố hoặc gắn dấu duyệt. Một số POI mẫu còn thiếu tiếng Anh; hoàn thiện nội dung bắt buộc trước khi công bố. Tài khoản demo và lệnh khởi chạy nằm trong [README](../../README.md).

Từ thư mục gốc, sau khi chuẩn bị database/dependencies:

```powershell
npm.cmd run start:local
```

- Admin: `http://127.0.0.1:5173/#tours`.
- Web du khách: `http://127.0.0.1:5174/?section=tours`.
- Mobile: mở mục **Tuyến tham quan**; hướng dẫn cấu hình API và Expo tại [MOBILE-EXPO.md](./MOBILE-EXPO.md). Mobile hiện yêu cầu API HTTPS công khai theo cấu hình hiện hữu.

## Kịch bản demo

1. Admin kiểm tra nguồn, quyền sử dụng ảnh, tọa độ và nội dung VI/EN; công bố từng POI cần dùng.
2. Mở **Tuyến tham quan**, chọn tuyến mẫu hoặc **Thêm tuyến tham quan**. Thêm các điểm đã công bố, dùng **Đưa lên/Đưa xuống** để chỉnh thứ tự và lưu nháp.
3. Kiểm tra tuyến đi bộ/thời lượng/nội dung, xác nhận duyệt rồi công bố. Thao tác này không kiểm chứng thực địa thay người phụ trách.
4. Mở Web du khách hoặc Mobile → **Tuyến tham quan** → xem tuyến → bắt đầu. Chọn ngôn ngữ bài, nghe thử và đánh dấu hoàn thành một điểm.
5. Mở lại tuyến: Web phục hồi điểm hiện tại; Mobile có nút tiếp tục. Hoàn tất các điểm còn lại và tham quan lại nếu muốn.
6. Kiểm tra lưu nháp giữ bản công khai; công bố phiên bản mới yêu cầu bắt đầu tiến độ mới. Khi ẩn một điểm, tải lại tuyến để kiểm tra trạng thái không còn công khai.

Nút chỉ đường mở ứng dụng/trang bản đồ ngoài; dự án chưa tính đường đi bộ động hoặc xác nhận lộ trình tối ưu. Việc đánh dấu hoàn thành là thao tác của du khách, chưa phải bằng chứng đã đến địa điểm hoặc đã nghe hết bài.

## API và dữ liệu

| Endpoint | Quyền / hành vi |
| --- | --- |
| `GET /api/v1/admin/tours`, `GET .../tours/{id}` | Staff xem bản nháp và trạng thái |
| `POST /api/v1/admin/tours` | Admin tạo nháp |
| `PUT /api/v1/admin/tours/{id}` | Admin lưu nháp; bắt buộc revision; giữ release công khai trước đó |
| `POST /api/v1/admin/tours/{id}/publish` | Admin gửi revision và `confirmed_review:true` |
| `POST /api/v1/admin/tours/{id}/archive` | Admin gửi revision để ẩn |
| `GET /api/v1/tours`, `GET .../tours/{id}` | Công khai; chỉ dùng release còn khả dụng, loại thông tin riêng và locale không được công bố/đã tắt |

`tours` và `tour_stops` lưu bản nháp; `tour_releases` lưu snapshot. Các bảng bật RLS trên PostgreSQL theo mô hình truy cập backend hiện tại. Lịch sử hành động có tour ID/revision trong `audit_logs`. Import SQLite → PostgreSQL đã mở rộng tới toàn bộ 19 bảng ứng dụng và dừng khi gặp bảng chưa được xử lý.

Tiến độ phiên bản `1` gồm tour ID, release ID, điểm hiện tại, danh sách điểm hoàn thành, trạng thái và thời điểm cập nhật. Bộ phân tích kiểm tra dữ liệu lưu trữ trước khi dùng; không gửi tiến độ hoặc tọa độ lên server. Chưa có đồng bộ tiến độ giữa thiết bị. Từ 09/11/2026, thao tác bắt đầu, hoàn thành điểm dừng, hoàn thành tuyến và lỗi phát giọng đọc được gửi lên `POST /api/v1/journeys` (ẩn danh, chống ghi trùng, xếp hàng khi mất mạng) và tổng hợp ở mục Hiệu quả tuyến tham quan của Admin; xem [báo cáo cải thiện hệ thống](../reports/system-improvements.md).

## Kiểm chứng kỹ thuật

Các bộ backend dùng SQLite tạm hoặc PostgreSQL 18 loopback/database `quan1_ci` với schema riêng. E2E dùng `scripts/testing/e2e_backend.py` với SQLite/media tạm và frontend đã build. Nguồn ảnh/tile/TTS bên ngoài được mock trong E2E; đây không phải kết quả giọng đọc/GPS thực tế.

| Kiểm tra | Kết quả |
| --- | --- |
| TypeScript toàn bộ Admin/Web/Mobile/edge | Đạt |
| Build frontend và Worker dry-run | Đạt, exit 0; log giữ trong workspace bằng `WRANGLER_LOG_PATH`; không deploy |
| Toàn bộ Node logic/edge/release/security fixture tests | 55 passed, exit 0 |
| Tour E2E mới, desktop và Pixel 7 mô phỏng | 10 passed, exit 0 trên build sau chỉnh CSS cuối; có kiểm tra Axe ở màn hình quản trị và điểm dừng |
| Backend SQLite toàn bộ sau cập nhật seed/importer | 286 passed, 11 skipped (ca dành riêng cho PostgreSQL), exit 0 |
| Backend PostgreSQL 18.6 tạm toàn bộ | 297 passed, helper exit 0; cluster tạm đã dọn sạch |
| Ruff toàn bộ backend/tests/migrations/scripts | Đạt |
| E2E hồi quy toàn bộ | 112 passed, exit 0, 6,8 phút; desktop và Pixel 7 mô phỏng |
| Mobile TypeScript và Expo Android Hermes export | Đạt; export tại `.runtime/mobile-tour-export`; chưa cài app native trên điện thoại |

Lượt hồi quy 112 ca đã đạt trước hai chỉnh CSS cuối về hiển thị mục đang chọn và xuống dòng tên tuyến dài. Sau đó đã build/Worker dry-run và chạy lại đầy đủ 10 ca tour trên build cuối, 10 đạt; đây là các ca nằm trong bộ 112, không phải thêm 10 kịch bản riêng.

Ảnh chụp local: `.runtime/screenshots/tour-admin-desktop.png`, `tour-admin-mobile.png`, `tour-visitor-desktop.png`, `tour-visitor-mobile.png`. Báo cáo hồi quy: `.runtime/tour-playwright-report/index.html`; báo cáo tour trên build cuối: `.runtime/tour-final-playwright-report/index.html`. Các artifact là dữ liệu kiểm thử tổng hợp, không phải nội dung du lịch đã duyệt.

Lệnh tái kiểm tra:

```powershell
# Từ gốc, dùng Node >=22.22 trên PATH
npm.cmd run typecheck
npm.cmd run test:tours
npm.cmd run build:site
npm.cmd run test:e2e

# Từ services/backend
uv run pytest -q
uv run ruff check --config pyproject.toml app tests migrations ../../scripts
```

Trên Windows trong lượt này, ba server QA được chạy riêng và dùng config local `.runtime/playwright-tours.config.mjs` với `webServer: undefined` để giữ kiểm soát teardown. Không dùng server hoặc database phát triển cho E2E. Để chạy PostgreSQL tạm từ gốc: `services/backend/.venv/Scripts/python.exe scripts/testing/test_postgres.py`.

## Phiếu nghiệm thu thực địa còn chờ

Kịch bản chi tiết cho cả Android và iOS, gồm tải tuyến ngoại tuyến, khởi động lại khi không có mạng và gửi lại sự kiện: [DEVICE-TEST-SHEET.md](./DEVICE-TEST-SHEET.md).

Ghi người kiểm tra, ngày, release, thiết bị/OS, locale và bằng chứng cho từng dòng; hiện chưa có dòng nào được xác nhận trên điện thoại thật trong lượt này.

| Nội dung cần kiểm tra | Trạng thái | Bằng chứng cần điền |
| --- | --- | --- |
| Tính đúng nội dung, nguồn và giấy phép ảnh từng POI | Chờ người phụ trách | POI/revision, nguồn, người duyệt |
| Tọa độ, thứ tự điểm, đường đi bộ và thời lượng | Chờ thực địa | Tuyến/release, thời gian quan sát, điều chỉnh |
| Android: bắt đầu/tiếp tục/hoàn tất, đóng/mở lại app | Chưa kiểm tra thiết bị thật | Thiết bị, OS, thao tác, video/log |
| iOS: bắt đầu/tiếp tục/hoàn tất, đóng/mở lại app | Chưa kiểm tra thiết bị thật | Thiết bị, OS, thao tác, video/log |
| Giọng VI/EN, thiếu giọng, bài dài, đổi locale/điểm | Chưa nghe trên thiết bị thật | Tên voice, engine, kết quả |
| GPS từ chối/cho phép, vào/ra Tours, chuyển nền/cuộc gọi | Chưa kiểm tra thiết bị thật | Quyền, watcher/audio dừng, kết quả |
| Mạng yếu/mất mạng và lỗi lưu trữ | Chưa kiểm tra thiết bị thật | Thông báo lỗi, khả năng tiếp tục trong phiên |

Gói tuyến ngoại tuyến (nội dung, ảnh, mọi ngôn ngữ đang bật) đã có trên web và mobile từ 09/11/2026, chưa kiểm chứng trên điện thoại thật. Audio sinh trước, GPS nền, bản đồ offline, đồng bộ tiến độ và nghiệm thu production vẫn nằm ngoài bản pilot này. Phần củng cố tài liệu/kỹ thuật đã được thực hiện; việc phê duyệt nội dung và thực địa chỉ được đóng sau khi có bằng chứng tương ứng.
