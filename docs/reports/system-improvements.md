# Cải thiện hệ thống — 09/11/2026

Phạm vi: bảo trì Admin, danh sách nhẹ và tìm kiếm tại DB, tour ngoại tuyến, đo tiến trình tham quan, bằng chứng chất lượng AI, quan sát vận hành và diễn tập phục hồi. Thay đổi nằm trong working tree, **chưa commit, chưa deploy, chưa chạy migration vào database nghiệp vụ hoặc cloud**.

## Nguyên tắc triển khai

- Giữ nguyên nội dung, bản phát hành và dữ liệu vận hành hiện có. Mọi kiểm thử dùng SQLite tạm hoặc cluster PostgreSQL tạm; không đọc/ghi database Supabase trong `.runtime/local.env`.
- Gói ngoại tuyến lưu nội dung và ảnh; không tải trước ô bản đồ OSM ([chính sách tile](https://operations.osmfoundation.org/policies/tiles/)).
- Hoàn thành điểm dừng là thao tác của du khách, không suy ra từ việc bắt đầu nghe.
- Kết quả tự động, chất lượng do người duyệt và kiểm thử thiết bị được ghi riêng.

## Trạng thái

| Hạng mục | Trạng thái | Bằng chứng |
| --- | --- | --- |
| Tìm kiếm/phân trang Admin bằng SQL, `/api/v1/catalog` không kèm bài | Xong | Test giới hạn ≤9 truy vấn cho 12 POI; tìm không dấu, ký tự `%` được escape |
| Kiểu trả về công khai `PublicPoi` cho chi tiết và catalog | Xong | Test không lộ note/narration_meta/review/counters |
| Giới hạn đăng nhập/đăng ký dùng chung trong DB | Xong | Test 15 lượt đồng thời → đúng 10 qua; hết cửa sổ thì mở lại |
| Đo hành trình: API, hàng đợi ngoại tuyến web/mobile, màn hình Admin | Xong | Test chống ghi trùng, thứ tự, nhân viên không được tính; E2E gửi lại sau khi có mạng |
| Quan sát vận hành: log JSON theo request ID, `/admin/operations`, màn hình Admin | Xong | Test log không chứa query string; chỉ admin truy cập |
| Tách thành phần Admin | Xong | `App.tsx` 1.849 → 703 dòng, `Editor.tsx` 1.900 → 401 dòng (sau Prettier); tệp lớn nhất còn lại `usePlaceEditor.ts` 681 dòng; toàn bộ E2E Admin đạt |
| Tour ngoại tuyến web (service worker + Cache Storage) và mobile (`expo-file-system`) | Xong, chưa thử trên điện thoại | E2E desktop/Pixel 7: tải, mất mạng, mở tab mới, đọc/nghe/ảnh, hoàn thành, đồng bộ; tuyến bị rút thì xóa bản tải |
| Chấm độ trung thực AI (tên riêng, số liệu, tham chiếu đã duyệt) | Công cụ xong, đã chạy model thật | `qwen2.5:3b` VI→EN chưa đạt tiêu chí; xem dưới |
| Diễn tập khôi phục DB | Công cụ xong, đã chạy trên cluster tạm | 22 bảng khớp số dòng + checksum, 4,52 s |
| Phiếu kiểm thử Android/iOS | Đã chuẩn bị | [DEVICE-TEST-SHEET.md](../guides/DEVICE-TEST-SHEET.md); **chưa có kết quả thiết bị thật** |

## Thay đổi chính

**Dữ liệu (migration `0014`).** `pois.search_text`, `content_releases.search_text` (tên/địa chỉ/tiêu đề đã bỏ dấu), bảng `rate_limits` và `journey_events`, bật RLS trên PostgreSQL. Migration tính lại `search_text` cho dữ liệu có sẵn; công cụ import SQLite → PostgreSQL nay bao gồm hai bảng mới và tính lại `search_text` (bản sao bảng thô bỏ qua sự kiện ORM). Không có downgrade phá dữ liệu.

**API.**

| Endpoint | Thay đổi |
| --- | --- |
| `GET /api/v1/admin/pois` | Lọc, đếm, phân trang trong SQL; bản dịch/release/job AI nạp theo trang thay vì từng POI |
| `GET /api/v1/catalog` | Danh sách công khai có tìm kiếm/phân trang, không kèm nội dung bài; dùng cho danh sách nhẹ |
| `GET /api/v1/pois` | Giữ nguyên: vẫn kèm bài mọi ngôn ngữ vì thẻ bản đồ đổi ngôn ngữ từng điểm không cần gọi thêm |
| `POST /api/v1/journeys` | Ẩn danh, theo phiên khách; kiểm tra điểm thuộc release, phải có `tour_started` trước, `tour_completed` chỉ khi đủ điểm; chống ghi trùng theo bước |
| `GET /api/v1/admin/journeys` | 30 ngày, theo thời điểm bắt đầu; tổng và theo tuyến |
| `GET /api/v1/admin/operations` | Revision schema, probe DB, hàng đợi AI, lease quá hạn, worker heartbeat |

**Web.** `public/sw.js` giữ app shell (mạng trước, cache khi mất mạng), file build băm (cache trước, tối đa 80 mục) và ảnh của tuyến đã tải. Service worker không cache API; màn hình Tours tự đọc gói đã lưu khi không kết nối được. Không can thiệp `/admin`. Chỉ đăng ký trong bản build.

**Mobile.** Thêm `expo-file-system ~58.0.11` (đã có trong Expo SDK 58 và Expo Go). Mỗi tuyến một thư mục, ghi vào `.partial` rồi đổi tên khi xong; ảnh đặt tên theo SHA-256 của URL. Hàng đợi sự kiện là file, không dùng SecureStore (giới hạn kích thước giá trị). Gửi lại khi ứng dụng trở lại foreground.

**Chung (`packages/contracts`).** `run_id` trong tiến độ (tùy chọn; tiến độ cũ vẫn dùng được, không được tính), suy sự kiện từ thay đổi tiến độ, hàng đợi có giới hạn 200 sự kiện, phân loại gửi lại/bỏ theo mã HTTP, định dạng và kiểm tra gói ngoại tuyến (tối đa 20 tuyến).

**Admin.** Tách bằng công cụ AST thành `useAdminController`, `AdminPlaces`, `AdminCategories`, `AdminOverview`, `Login`, `usePlaceEditor` và các panel editor; định dạng lại bằng Prettier. Tổng quan admin có thêm **Hiệu quả tuyến tham quan** và **Tình trạng vận hành** (Axe WCAG 2.1 AA đạt, kể cả bảng cuộn trên màn hình hẹp).

**Đã cân nhắc và hoàn lại.** Thử cắt bài của ngôn ngữ khác khỏi `GET /api/v1/pois`; E2E bản đồ cho thấy thẻ bản đồ cần bài mọi ngôn ngữ để đổi ngôn ngữ tại chỗ, nên giữ nguyên và dùng `/catalog` cho danh sách nhẹ.

## Chất lượng AI

Chi tiết: [AI-TRANSLATION-RELIABILITY.md](../guides/AI-TRANSLATION-RELIABILITY.md#chấm-độ-trung-thực-bản-dịch--09112026). VI→EN trên 3 bài tổng hợp, Ollama local:

- `qwen2.5:3b` (model worker đang cấu hình): validator 3/3 qua, nhưng vỡ số thập phân ("2. 5 meters") và sai tên đường ("Lý Tự Trọng" → "Li Tutrong"); giữ 80% tên riêng. **Chưa đạt tiêu chí mở rộng.**
- `qwen3:4b`: 0/3, chép nguồn tiếng Việt (bị validator chặn), đúng như ghi nhận ngày 24/10.

Repo không có tập VI/EN do người duyệt; công cụ `export_reviewed_pairs.py` tạo tập này từ release đã duyệt nhưng **chưa chạy trên dữ liệu thật** (không đọc database cloud trong lượt này). Tiếp tục duyệt thủ công từng bài.

## Kiểm thử đã chạy

| Kiểm tra | Kết quả |
| --- | --- |
| Backend SQLite toàn bộ | 298 passed, 11 skipped (chỉ chạy trên PostgreSQL) |
| Backend PostgreSQL 18 tạm toàn bộ (`scripts/testing/test_postgres.py`) | 309 passed; cluster tạm đã dọn |
| Node unit (logic, edge, release, security, tour, hành trình, ngoại tuyến) | 66 passed |
| Ruff backend/tests/migrations/scripts | Đạt |
| TypeScript Admin/Web/edge/Mobile | Đạt |
| Worker dry-run (`npm run check:worker`) và test Worker | Đạt, không deploy; `sw.js` có trong artifact |
| Expo export Android/iOS (Hermes, offline) | Đạt; `.runtime/mobile-offline-{android,ios}-export` |
| Diễn tập khôi phục (`--disposable`) | Đạt 2 lần (4,52 s và 3,69 s sau chỉnh migration); `.runtime/restore-drill/drill-20261109-094821.json` |
| E2E toàn bộ (desktop + Pixel 7 mô phỏng) | 116 passed, 5,1 phút (112 ca cũ + 4 ca ngoại tuyến mới) trên build cuối |

Kiểm chứng riêng: chế độ ngoại tuyến của Playwright có áp dụng cho fetch của service worker (xóa app shell đã cache rồi mở trang khi mất mạng thì trang lỗi), nên E2E mở tuyến sau khi "khởi động lại" thực sự đi qua cache.

## Chưa làm / cần người phụ trách

- Chạy [phiếu kiểm thử thiết bị](../guides/DEVICE-TEST-SHEET.md) trên Android và iOS thật (GPS, giọng đọc, mất mạng, khởi động lại).
- Áp dụng migration `0014` lên staging rồi production theo [runbook](../operations/DEPLOYMENT-RUNBOOK.md); backend mới yêu cầu revision `0014` khi kiểm tra readiness.
- Diễn tập khôi phục với archive thật vào server rehearsal riêng (`restore_drill.py --archive`), kèm khôi phục media.
- Xuất tập VI/EN đã duyệt từ staging/bản khôi phục và chấm lại; chỉ mở dịch hàng loạt cho ngôn ngữ đạt tiêu chí và được người đọc xác nhận.
- Nếu backend chạy sau proxy, cấu hình proxy headers tin cậy để giới hạn đăng nhập theo địa chỉ thật của khách.
