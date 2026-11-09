# Kiến trúc và quyết định

Cập nhật theo mã nguồn ngày 09/11/2026: backend vẫn là FastAPI modular monolith, schema head `0013`, worker protocol `3`. Đã có Expo SDK 58, GPS foreground, thống kê theo phiên và tour pilot. [Hướng dẫn tour và phạm vi kiểm chứng](../guides/TOUR-PILOT.md). Thông tin Giai đoạn 0 dưới đây là lịch sử khởi tạo; đợt tour chưa triển khai hoặc migrate database nghiệp vụ.

## Giai đoạn 0

Thư mục ban đầu chỉ có `.git` và `.gitattributes`, commit `95fe889`. Không có AGENTS.md, README, cấu hình hay mã ứng dụng cần giữ lại. Khởi tạo theo công nghệ được yêu cầu. Trọng tâm giao diện: thao tác ngắn, dùng từ quen thuộc, giảm thuật ngữ, hướng dẫn theo bốn bước, thông báo lỗi tại chỗ.

Máy ban đầu không có `node`/`npm` trong PATH; Python alias không chạy được. Đã tải Node 22.22.0 portable vào `.tools/`, Python 3.12 bằng uv, cài dependencies và giữ `package-lock.json`, `services/backend/uv.lock`, `.python-version`. Không tự nâng các dependency sang major mới; các phiên bản cụ thể được khóa trong hai lockfile.

## Cấu trúc

```text
apps/admin/           React + TS + Vite, giao diện quản trị
apps/web/             React + TS + Vite, nội dung công khai và TTS từ văn bản
apps/mobile/          Expo SDK 58, bản đồ native, GPS foreground, Expo Speech
packages/contracts/   Kiểu dữ liệu, geofence và tiến độ tour dùng chung
packages/api-client/  HTTP client, cookie, lỗi thống nhất
services/backend/     FastAPI modular monolith
  app/auth.py         Phiên đăng nhập, mật khẩu, kiểm tra vai trò
  app/content.py      Quy tắc nội dung, phiên bản và xuất bản
  app/tours.py        Nháp tuyến, thứ tự điểm, phát hành snapshot và API công khai
  app/statistics.py   Lượt truy cập và phiên đang hoạt động
  app/ai_jobs.py      Hàng đợi AI bền vững và worker qua HTTPS
  app/main.py         REST routes, upload, media, health
  migrations/         Alembic, schema được quản lý bằng migration
tests/e2e/            Luồng trình duyệt desktop/mobile mô phỏng
```

## Dữ liệu hiện tại

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : authenticates
  CATEGORIES ||--o{ POIS : groups
  POIS ||--o{ MEDIA_ASSETS : owns
  POIS ||--o{ CONTENT_RELEASES : versions
  POIS ||--o{ AUDIT_LOGS : records
  POIS ||--o{ POI_TRANSLATIONS : contains
  LANGUAGES ||--o{ POI_TRANSLATIONS : localizes
  TOURS ||--o{ TOUR_STOPS : orders
  POIS ||--o{ TOUR_STOPS : visits
  TOURS ||--o{ TOUR_RELEASES : versions
```

Migration `0003` thay `pois.translations` JSON bằng `poi_translations`, khóa chính `(poi_id, locale)` và khóa ngoại tới `pois`/`languages`. Tiêu đề và bài thuyết minh là văn bản; không tạo/lưu audio mới. `languages` lưu danh sách mở rộng, tên bản địa, mã giọng đọc, bật/tắt, bắt buộc, thứ tự và hướng chữ. Có sẵn 15 lựa chọn, Việt/Anh bắt buộc mặc định. Revision của POI dùng optimistic concurrency ở cả API và SQLAlchemy, trả 409 khi một phiên cố ghi đè phiên khác. [Chi tiết DB](./DATABASE.md).

`content_releases.snapshot` là bản chụp văn bản/metadata/media bất biến. `is_current` chỉ là con trỏ phát hành có thể thay đổi; snapshot không bị sửa. Lưu Nháp giữ snapshot công khai trước đó; Ẩn/lưu trữ gỡ công khai và giữ lịch sử. API công khai dựa vào release hiện hành và loại POI đã lưu trữ, vì vậy trạng thái draft không đồng nghĩa địa điểm chưa từng công bố. Khi xuất bản lại, con trỏ được chuyển trong cùng transaction. Khôi phục sao chép vào draft mới với revision tăng.

Migration `0013` thêm `tours`, `tour_stops`, `tour_releases`. Một POI có thể thuộc nhiều tuyến; mỗi tuyến có tối đa 30 điểm không lặp, `position` từ 0. Công bố cần ít nhất hai POI đang công khai, tọa độ hợp lệ và đủ nội dung công khai ở các ngôn ngữ đang bật/bắt buộc. Admin xác nhận đã kiểm tra trước khi công bố. Snapshot tuyến gắn `poi_release_id` và nội dung của từng điểm tại thời điểm phát hành, nên sửa nháp hoặc công bố lại POI không tự sửa tour đã phát hành. Nếu một POI bị ẩn, tuyến chứa điểm đó bị loại khỏi danh sách công khai và chi tiết trả 404; ngôn ngữ đã tắt và metadata riêng được lọc khi phục vụ. Lưu nháp tuyến giữ bản công khai cũ; công bố lại tạo release mới, ẩn tuyến gỡ con trỏ hiện hành.

Tiến độ tour là dữ liệu trên thiết bị: Web dùng localStorage, Mobile dùng SecureStore, cùng kiểm tra `tour_id`/`release_id`, vị trí hiện tại và danh sách điểm hoàn tất. Không cần đăng nhập và chưa có bảng tiến độ người dùng hoặc đồng bộ giữa thiết bị. Tiến độ khác release bị từ chối để người dùng bắt đầu phiên bản mới; lưu tiến độ không tải sẵn nội dung hoặc đảm bảo offline.

Role hiện là một cột có constraint trong users; chưa triển khai đa vai trò `roles/user_roles`. Khóa ngoại, unique email, unique danh mục, unique `(poi_id, revision)`, constraint trạng thái/tọa độ và index đã có. Khi máy chủ có PostGIS, migration thêm cột geography sinh từ longitude/latitude và GIST index; PostgreSQL không có PostGIS và SQLite dùng hai số thực hoặc cặp NULL, chưa cung cấp nearby query.

## API

Tiền tố `/api/v1`, schema thực tế tại `/docs`.

| Nhóm | Endpoint chính |
| --- | --- |
| Tài khoản du khách/phiên | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Phiên quản trị | `POST /admin/auth/login`, `GET /admin/auth/me` (chỉ editor/reviewer/admin) |
| Tài khoản Mobile | `POST /native/auth/register`, `POST /native/auth/login`, `GET /native/auth/me`, `POST /native/auth/logout` (visitor) |
| Sức khỏe | `GET /health/live`, `GET /health/ready` |
| Admin | `GET/POST /admin/pois`, `GET/PUT /admin/pois/{id}` |
| Quy trình | `POST /admin/pois/{id}/actions` với action + revision |
| Upload ảnh | `POST /admin/pois/{id}/upload?kind=image&revision=...` |
| Ngôn ngữ công khai/quản trị | `GET /languages`, `GET /admin/languages` |
| Thêm/sửa ngôn ngữ (admin) | `POST /admin/languages`, `PUT /admin/languages/{code}` |
| Lịch sử | `GET /admin/pois/{id}/history` |
| Danh mục | `GET/POST /admin/categories`, `PUT /admin/categories/{id}`, `DELETE /admin/categories/{id}` (chỉ danh mục trống, admin) |
| Tổng quan | `GET /admin/summary` |
| Du khách | `GET /pois`, `GET /pois/{id}?locale=vi` |
| Thống kê du khách | `POST /pois/{id}/events/view`, `POST /pois/{id}/events/listen`; không trả số tổng |
| Thống kê website | `POST /events/visit`, `POST /events/presence`, `GET /admin/statistics` (admin) |
| Quản trị tuyến | `GET/POST /admin/tours`, `GET/PUT /admin/tours/{id}`; staff xem, admin ghi |
| Công bố/ẩn tuyến | `POST /admin/tours/{id}/publish` với revision và confirmed_review, `POST /admin/tours/{id}/archive` với revision; admin |
| Tuyến công khai | `GET /tours`, `GET /tours/{id}`; danh sách/chi tiết chỉ dùng release còn khả dụng |
| Tìm vị trí (admin) | `GET /admin/map-search?q=...` |
| Tệp | `GET /media/{id}`; nháp yêu cầu phiên editor/reviewer/admin, đã phát hành cho phép guest |

Tham số list admin: `q`, `status`, `category`, `sort=views|updated|name (mặc định views)`, `page`, `page_size` (1–100). Tìm không dấu bằng Unicode normalization; hiện tải các POI phù hợp trước khi lọc tên trong Python, phù hợp phạm vi 10–20 mẫu nhưng cần chuyển sang truy vấn index/search khi mở rộng. Màn hình bản dịch lấy tối đa 100 POI, chưa có phân trang riêng.

Màn hình quản lý tour tải lần lượt các trang POI để chọn điểm, không giới hạn lựa chọn ở 100 bản ghi đầu. Tour có tên/giới thiệu chung; ngôn ngữ bài thuyết minh của từng điểm lấy từ các bản dịch đã phát hành. Thay đổi tuyến dùng revision và optimistic concurrency; UI giữ sửa đổi nếu lưu lỗi, có thao tác tải lại bản mới nhất.

Lỗi dạng `{ "detail": "thông báo" }`, header `X-Request-ID`, không echo input nhạy cảm trong lỗi validation. Các thao tác ghi yêu cầu header `X-Requested-With: Quan1Admin`; browser HTTP client dùng same-origin proxy. Không mở CORS tùy ý. Cookie HttpOnly/SameSite Strict, 8 giờ; token ngẫu nhiên chỉ lưu hash phía server. Logout thu hồi phiên. Rate limit login trong bộ nhớ một process; cần kho chia sẻ khi triển khai nhiều worker.

Đăng ký nhận `name`, `email`, `password`, từ chối trường khác và luôn gán `visitor`. Email được trim/chuyển chữ thường và kiểm tra định dạng; mật khẩu 8–200 ký tự được băm Argon2. Email trùng trả 409, dữ liệu sai trả 422, quá 10 lượt đăng ký/IP trong 5 phút trả 429. Đăng ký thành công trả 201 và tạo phiên ngay; đăng nhập thay phiên hiện tại. Mọi endpoint `/admin` đều kiểm tra vai trò; phiên du khách không mở quyền xem bản nháp hoặc media riêng. Migration `0002` mở rộng constraint vai trò, giữ lại tài khoản/phiên cũ; SQLite tạm ngừng FK trên kết nối migration để dựng lại bảng users rồi kiểm tra khóa ngoại.

Mobile dùng bearer token có tiền tố riêng và hash tách miền với phiên cookie; token được lưu bằng SecureStore, chỉ tài khoản visitor đăng nhập native. Native và browser dùng chung bucket rate limit nhưng không nhận thay token của nhau. GPS/geofence xử lý trên thiết bị, chỉ xin quyền foreground sau thao tác chủ động và không lưu/gửi lịch sử tọa độ. Theo dõi nền và âm thanh khóa màn hình chưa thuộc triển khai hiện tại.

Ảnh: JPG/PNG/WebP, tối đa 10 MB/20 triệu pixel, Pillow kiểm tra nội dung và MIME. Endpoint từ chối upload audio. Media cũ giữ nguyên để bảo toàn dữ liệu/URL đã phát hành, nhưng API nội dung mới chỉ trả văn bản và `tts_ready`. `FileResponse` hỗ trợ Range, Content-Type và nosniff; không mount thư mục upload làm static công khai.

Frontend không dùng `dangerouslySetInnerHTML`; bài thuyết minh là plain text được React escape. `SpeechPlayer` dùng chung cho admin và du khách gọi Web Speech API sau thao tác người dùng, chọn giọng cùng ngôn ngữ, chia văn bản dài thành đoạn tối đa 180 ký tự, bỏ sự kiện cũ sau khi dừng, dừng khi đổi địa điểm/ngôn ngữ hoặc đóng preview. Chỉ một player được đọc tại một thời điểm. Không có khóa API, worker hoặc tệp audio cho TTS. Giọng có thể do hệ điều hành hoặc dịch vụ của trình duyệt cung cấp; không cam kết offline.

AI hỗ trợ nhập Wikipedia và bổ sung bản dịch. Local có direct mode gọi Ollama; worker mode dùng `ai_jobs` bền vững và PC chủ động nhận việc qua HTTPS, lease và protocol `3`. Schema phụ thuộc danh mục/ngôn ngữ thực trong DB. Kết quả AI chỉ được xem xét và lưu nháp sau khi người phụ trách kiểm tra; model không được quyền gọi công cụ hoặc ghi DB. Tọa độ/ảnh lấy trực tiếp từ Wikimedia; nguồn và ghi công theo POI tới snapshot. Metadata source/target hash và revision ngăn áp dụng kết quả cũ. Validator phân biệt passed/rejected/uncertain và không thay đánh giá đúng nghĩa. Theo [báo cáo dịch ngày 24/10](../guides/AI-TRANSLATION-RELIABILITY.md), `qwen3:4b` chưa vượt pilot; batch mặc định một ngôn ngữ, chưa có bằng chứng nghiệm thu chất lượng model mới.

## Giai đoạn sau

Chưa triển khai gói offline manifest/checksum/staging/atomic activation, đồng bộ tiến độ giữa thiết bị, sự kiện playback hoàn tất có định danh, GPS/âm thanh nền và bản đồ offline. Đã có tour pilot, Expo, geofence foreground và chống lặp view/listen theo cửa sổ thời gian. Cần kiểm thử giọng/GPS/tour trên điện thoại và dữ liệu thực địa; viewport Pixel 7 chỉ kiểm tra web. Có thể bổ sung TTS máy chủ hoặc audio sinh trước sau khi xác định yêu cầu nghe offline.

## Tham khảo

- [Vite: Getting Started](https://vite.dev/guide/) — yêu cầu Node và cơ chế phát triển/build.
- [FastAPI: Request Files](https://fastapi.tiangolo.com/tutorial/request-files/) — multipart và UploadFile.
- [SQLAlchemy ORM Quick Start](https://docs.sqlalchemy.org/en/20/orm/quickstart.html) — mapped models, sessions, transactions.
- [Appmuseus](https://github.com/humbertblanco/appmuseus) — tham khảo phạm vi audioguide/CMS/đa ngôn ngữ; không sao chép mã hay tài sản. Repo công bố MIT, nhưng không đưa mã từ repo vào dự án này. Các repo gợi ý khác chưa được đánh giá chi tiết.

## Bản đồ và lượt truy cập

`PlaceMap` dùng Leaflet chung cho admin/du khách. `app/engagement.py` ghi nhận lượt qua cookie phiên HttpOnly; upsert có điều kiện và phép tăng SQL nằm cùng transaction. Bộ đếm không sửa revision nội dung và không có trong release snapshot. Chỉ admin nhận số liệu qua API quản trị và thực hiện các thao tác ghi địa điểm. Chi tiết cấu hình, quy tắc và kiểm thử tại [MAPS-STATISTICS.md](../guides/MAPS-STATISTICS.md).

`app/statistics.py` ghi visits theo cửa sổ phiên 30 phút, tổng hợp ngày theo giờ Việt Nam và presence với cửa sổ 90 giây. Web gửi heartbeat khi tab hiển thị và có mạng; heartbeat không tăng visits/view/listen. Mobile giữ định danh phiên ẩn danh qua SecureStore cho engagement. Lượt nghe được ghi khi bắt đầu phát thành công, chưa chứng minh nghe hết; phiên truy cập không tương đương người duy nhất. [Quy tắc website](../guides/SITE-STATISTICS.md).
