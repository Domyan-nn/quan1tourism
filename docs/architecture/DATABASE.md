# Cơ sở dữ liệu thuyết minh đa ngôn ngữ

Schema trong mã nguồn được quản lý bằng Alembic (`0001` → `0014`), worker protocol `3` theo `app/release-metadata.json`. Migration `0013` thêm tour pilot; `0014` thêm cột tìm kiếm, bộ đếm giới hạn dùng chung và sự kiện hành trình. Migration `0014` mới chạy trên SQLite tạm và PostgreSQL 18 tạm (kiểm thử, diễn tập khôi phục), chưa chạy vào database nghiệp vụ hoặc cloud. Báo cáo trước ghi nhận database `quan1tourism` trên PostgreSQL 18 local và chuyển dữ liệu từ SQLite; không dùng thông tin đó để suy ra schema cloud hiện tại. Backend đọc `DATABASE_URL` trong `.runtime/local.env`; biến shell được ưu tiên. Nếu không có cấu hình, vẫn hỗ trợ SQLite ở `.runtime/quan1.db`. PostGIS là tùy chọn và chỉ tạo khi extension có sẵn trên máy chủ. [Tour pilot và kết quả kiểm chứng](../guides/TOUR-PILOT.md).

| Bảng | Nội dung và ràng buộc |
| --- | --- |
| `users` | Email duy nhất, tên, mật khẩu Argon2; vai trò visitor/editor/reviewer/admin |
| `sessions` | Hash token, khóa ngoại tài khoản, hạn phiên; web dùng cookie HttpOnly, native dùng bearer với hash tách miền |
| `categories` | Tên tiếng Anh duy nhất, tên tiếng Việt `name_vi`, màu hiển thị |
| `pois` | Tên/địa chỉ, danh mục, tọa độ hợp lệ hoặc cặp NULL, trạng thái, revision, ảnh, ghi chú; mô tả ngắn và bộ đếm `view_count`/`listen_count` mặc định 0, không âm; `source` JSON lưu nguồn Wikipedia, revision, model, cảnh báo, nguồn tọa độ và ghi công ảnh Commons |
| `poi_engagements` | Khóa chính `(session_hash, poi_id, kind)`, thời điểm ghi nhận gần nhất, cửa sổ 30 phút độc lập cho view/listen |
| `languages` | Mã ngôn ngữ duy nhất (tối đa 35 ký tự), tên quốc tế/bản địa, mã giọng BCP 47, bật/tắt, bắt buộc, thứ tự, hướng chữ |
| `poi_translations` | Khóa chính `(poi_id, locale)`, khóa ngoại địa điểm/ngôn ngữ; tiêu đề tối đa 180 ký tự, văn bản tối đa 30.000 ký tự |
| `media_assets` | Ảnh được kiểm tra nội dung/MIME, checksum, quyền công khai; giữ các cột/tệp audio lịch sử để tương thích dữ liệu cũ |
| `content_releases` | Snapshot đã duyệt bất biến, revision duy nhất trong mỗi địa điểm, con trỏ phiên bản hiện hành |
| `audit_logs` | Người thực hiện, thao tác, thời gian, địa điểm hoặc thay đổi cấu hình; thao tác tour lưu tour_id/revision/release_id trong detail JSON |
| `poi_identities` | Khóa nhận diện duy nhất liên kết POI để chống trùng nguồn/tên/Wikidata |
| `ai_jobs` | Người yêu cầu, payload/result, trạng thái queued/running/completed/failed, attempts, lease_hash/lease_until và thời điểm; nguồn/đích/revision/hash/validation trong JSON |
| `ai_workers` | Worker, thời điểm heartbeat, model/ready, protocol và hash khóa ghép nối |
| `site_visit_sessions` | Hash phiên và thời điểm visits gần nhất; cửa sổ chống lặp 30 phút |
| `site_visit_daily` | Ngày theo giờ Việt Nam và tổng visits không âm |
| `site_presence_sessions` | Hash phiên và last_seen_at có index; dùng cửa sổ 90 giây cho số phiên đang hoạt động |
| `tours` | Tên, giới thiệu, thời lượng 5–1440 phút, status draft/published/archived, revision từ 1, updated_at; optimistic concurrency |
| `tour_stops` | Khóa chính `(tour_id, position)`, position 0–29, khóa ngoại POI và unique `(tour_id, poi_id)`; POI không lặp trong cùng tuyến |
| `tour_releases` | Snapshot bất biến của tuyến và các bài theo phiên bản POI; unique `(tour_id, revision)`, con trỏ is_current và created_at |
| `rate_limits` | Khóa là SHA-256 của hành động + địa chỉ client; cửa sổ và số lần thử. Một câu lệnh upsert nguyên tử dùng chung cho mọi tiến trình API (đăng nhập/đăng ký web và native, sự kiện hành trình); dòng quá 24 giờ được dọn |
| `journey_events` | ID là hash của bước logic; run_id ngẫu nhiên của thiết bị, hash phiên ẩn danh, tour/release, loại `tour_started`/`stop_completed`/`tour_completed`/`playback_error`, POI. Unique theo bước nên gửi lại hoặc phát lại khi có mạng không tạo bản ghi trùng |

## Khởi tạo hoặc nâng cấp

Trong `services/backend`, chạy:

```powershell
uv sync --frozen
uv run alembic upgrade head
# Tùy chọn: tài khoản và 12 địa điểm mẫu chỉ cho local
uv run python -m app.seed --demo
```

`pois.search_text` và `content_releases.search_text` lưu tên/địa chỉ (và tiêu đề bản dịch công khai) đã bỏ dấu, chữ thường; tìm kiếm Admin và `/api/v1/catalog` lọc, đếm, phân trang bằng SQL thay vì nạp toàn bộ rồi lọc trong Python. Giá trị được tính lại khi lưu POI/tạo release; migration `0014` và công cụ import SQLite tính lại cho dữ liệu cũ.

Migration tự thêm 15 lựa chọn ngôn ngữ, kể cả khi không chạy demo seed. Migration `0003` chuẩn hóa bản dịch; `0004` thêm nguồn Wikipedia và cho phép tọa độ chưa biết. Hai tọa độ phải cùng có giá trị hoặc cùng NULL. `0005`–`0007` bổ sung AI/identity và bảo vệ dữ liệu riêng; `0008` thêm engagement; `0009` thêm cấu hình GPS/narration; `0010` thêm tên danh mục Việt; `0011`/`0012` thêm visits/presence; `0013` thêm ba bảng tour và bật RLS trên PostgreSQL cho các bảng này; `0014` thêm `search_text`, `rate_limits`, `journey_events` (bật RLS trên PostgreSQL). Với DB cũ, sao lưu và dừng backend trước khi nâng cấp. Startup không tự chạy migration; lệnh nâng cấp ở trên là thao tác chủ động của người vận hành. Không hỗ trợ downgrade phá hủy dữ liệu; giữ schema mở rộng khi rollback ứng dụng, khôi phục dữ liệu theo runbook nếu cần.

Để tạo PostgreSQL và chuyển toàn bộ dữ liệu SQLite, đặt URL kết nối trong `.runtime/local.env` rồi chạy từ thư mục gốc:

```powershell
services/backend/.venv/Scripts/python.exe scripts/database/setup_postgresql.py --database quan1tourism --import-sqlite
```

Script sao lưu SQLite bằng backup API, sao chép các bảng ứng dụng theo thứ tự khóa ngoại trong một transaction, giữ ID, mật khẩu đã băm, phiên, ảnh, bản dịch, snapshot, audit, AI/identity, thống kê và tour nếu có trong DB nguồn; xử lý liên kết vòng ảnh/POI và reset sequence audit. Nếu PostgreSQL đã có dữ liệu ứng dụng, script không ghi đè. Không chuyển hoặc xóa các tệp media; chúng tiếp tục dùng kho hiện tại. Tiến độ tour localStorage/SecureStore không thuộc dữ liệu chuyển qua SQL. Chỉ chạy với đích PostgreSQL đã kiểm tra; kết quả kiểm chứng importer/migration của đợt tour ghi tại [TOUR-PILOT](../guides/TOUR-PILOT.md).

## Thêm ngôn ngữ

Đăng nhập admin → **Ngôn ngữ & thuyết minh** → **Thêm ngôn ngữ**. Ví dụ mã `ms`, tên `Malay`, tên bản địa `Bahasa Melayu`, mã giọng `ms-MY`. Có thể dùng mã vùng/script như `zh-TW` hoặc `sr-Latn`. Thêm lựa chọn là thao tác DB, không cần thay code, thêm cột hay migration.

Tiếng Việt luôn bật và bắt buộc. Tiếng Anh bắt buộc mặc định; admin có thể đổi. Các ngôn ngữ mới mặc định tùy chọn. Khi một bản dịch tùy chọn đã có tiêu đề hoặc văn bản, cần hoàn thiện cả hai trước khi gửi duyệt. Bản dịch chưa nhập không chặn xuất bản. Đánh dấu bắt buộc chỉ áp dụng lần gửi duyệt/duyệt/xuất bản tiếp theo, không sửa snapshot đang công khai. Tắt ngôn ngữ ẩn lựa chọn du khách, giữ bản dịch để bật lại.

`GET /api/v1/languages` trả các lựa chọn đang bật. API quản trị trả cả lựa chọn đã tắt. `POST /api/v1/admin/languages` và `PUT /api/v1/admin/languages/{code}` chỉ dành cho admin. Mã không tồn tại, đổi mã của bản ghi đã tạo, cấu hình bắt buộc nhưng tắt hoặc mã giọng sai định dạng đều bị từ chối. Không có endpoint xóa ngôn ngữ để tránh mất liên kết bản dịch.

## Văn bản và giọng đọc

Văn bản là dữ liệu gốc. API nội dung trả `title`, `text`, `tts_ready`; công khai dựa vào snapshot hiện hành và POI chưa lưu trữ. Lưu nháp sau khi đã công bố giữ bản công khai cũ; ẩn/lưu trữ gỡ con trỏ công khai. Thẻ cho chọn các ngôn ngữ có đủ văn bản; API công khai không trả bộ đếm, note và metadata duyệt riêng. Gửi một số ngôn ngữ khi cập nhật giữ nguyên các bản dịch khác; gửi cặp chuỗi rỗng để xóa nội dung một bản dịch trong nháp.

Trình duyệt dùng `SpeechSynthesis` đọc văn bản, chọn giọng theo `speech_locale`, điều chỉnh tốc độ và vị trí đọc. Không có tệp giọng đọc mới lưu vào DB, ổ đĩa hay object storage. `tts_ready` chỉ xác nhận đủ văn bản, không chứng nhận thiết bị có giọng phù hợp. Giọng có sẵn và khả năng cần mạng phụ thuộc thiết bị/trình duyệt. AI local có thể soạn bản nháp cho các ngôn ngữ được chọn khi nhập Wikipedia; bản dịch vẫn cần người biên tập kiểm tra.

Migration `0008` thêm mô tả ngắn, hai bộ đếm và bảng chống đếm lặp, không sửa snapshot lịch sử hay thêm `display_order`. Bảng `poi_engagements` bật RLS khi dùng PostgreSQL/Supabase, tương tự các bảng riêng hiện có. [Quy tắc thống kê và bản đồ](../guides/MAPS-STATISTICS.md).

## Phiên bản tuyến tham quan và tiến độ

Nháp tuyến lưu thứ tự bằng `tour_stops`; một POI có thể thuộc nhiều tuyến. Admin xem/chỉnh toàn bộ nháp và công bố; editor/reviewer chỉ xem. Khi công bố, backend kiểm tra ít nhất hai điểm đang công khai, tọa độ hợp lệ và đủ bài ở ngôn ngữ bật/bắt buộc; bắt buộc xác nhận đã kiểm tra. `tour_releases.snapshot.stops` lưu position, `poi_release_id` và bản nội dung công khai tại thời điểm đó. Tên/giới thiệu tuyến là văn bản chung; ngôn ngữ thuyết minh lấy từ bản dịch của từng điểm.

Lưu nháp tuyến giữ release hiện hành; công bố lại tạo release mới, chuyển con trỏ trong cùng transaction. POI được sửa nháp hoặc công bố phiên bản mới không tự thay snapshot của tour cũ. Khi trả tour công khai, backend kiểm tra từng POI vẫn còn release công khai và chưa lưu trữ; điểm bị ẩn làm toàn tuyến không còn khả dụng. Ngôn ngữ tắt và các trường riêng tiếp tục được lọc từ snapshot; snapshot lịch sử không bị sửa.

Chưa có bảng tiến độ theo tài khoản. Web lưu tiến độ trong localStorage, Mobile trong SecureStore, gồm format version, tour_id, release_id, current_index, completed_stop_ids, status và updated_at. Logic dùng chung từ chối dữ liệu hỏng, ID lạ, điểm lặp, trạng thái hoàn tất không nhất quán và tiến độ khác release. Người chưa đăng nhập vẫn bắt đầu/tiếp tục/hoàn tất; khi lưu thiết bị lỗi, UI giữ tiến độ trong phiên và báo rõ giới hạn. Dữ liệu này chưa đồng bộ giữa thiết bị. Tiến độ mới có thêm `run_id` ngẫu nhiên để đo hành trình; tiến độ lưu trước đó vẫn dùng được nhưng không được tính. Gói tuyến ngoại tuyến (Cache Storage trên web, `expo-file-system` trên mobile) lưu snapshot release, ngôn ngữ và ảnh; khi có mạng mà tuyến trả 404, gói bị xóa để nội dung đã rút không còn đọc được.
