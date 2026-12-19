# Vận hành quan1tourism

Tài liệu hiện hành: [CI/CD](./CICD.md), [deploy](./DEPLOYMENT-RUNBOOK.md), [rollback/restore](./ROLLBACK-RUNBOOK.md).
Kết quả kiểm thử thực tế và phần chưa xác minh: [CICD-VERIFICATION.md](../reports/CICD-VERIFICATION.md).
Không dùng hướng dẫn cũ để suy ra trạng thái dashboard hoặc migration cloud hiện tại.

## Local và test

Backend đọc `.runtime/local.env` nếu không có `QUAN1_IGNORE_LOCAL_ENV=1`; shell có ưu tiên.
Không tự đọc `.env`. Development có thể dùng PostgreSQL local hoặc SQLite `.runtime/quan1.db`, media `.runtime/media`.
Migration local chạy chủ động trước backend bằng `uv run --frozen alembic upgrade head` trong services/backend.
Demo seed chỉ dành local/test; không seed cloud. Không chạy setup_postgresql/import-sqlite lên production.

CI và browser harness đặt IGNORE_LOCAL_ENV, APP_ENV=test, database/media tạm; không kế thừa file cấu hình local.
PostgreSQL integration chỉ nhận loopback database quan1_ci, schema riêng từng test.
Có thể chạy `services/backend/.venv/Scripts/python.exe scripts/testing/test_postgres.py` trên Windows có PostgreSQL18 binaries,
hoặc dùng TEST_POSTGRES_URL loopback và `uv run --frozen pytest --postgres -q -s` trong backend.
Cluster helper khởi tạo trust auth chỉ loopback trên cổng ngẫu nhiên và tự dừng/xóa đúng cluster tạm, không đụng service có sẵn.
Dùng trong máy/runner QA riêng; không dùng trust cluster này làm DB public.

Frontend development vẫn dùng Vite proxy local; artifact build dùng cùng origin `/`, `/admin/`, `/api/v1/...`.
Worker/Pages proxy đặt API no-store và giữ cookie HttpOnly/SameSite/Secure; tile proxy dùng upstream cố định.
Không cache API hoặc đưa secret vào VITE_*. Các domain/service thật giữ nguyên, owner kiểm tra dashboard theo runbook.

## Migration và sức khỏe

Release workflow là migration owner duy nhất: advisory lock PG, backup inventory và revision trước/sau.
Docker CMD và native start command không migrate. Không dùng đồng thời startup migration, Render predeploy và release job.
Không create_all lúc startup, không downgrade/restore tự động. Expected revision/protocol lấy từ
`services/backend/app/release-metadata.json`; readiness, version, frontend và manifest dùng cùng nguồn.
Rollback ứng dụng chỉ khi binary trước tương thích schema đang có; dữ liệu không tự hạ theo binary.

GPS, TTS, bản dịch AI và phục hồi tên danh mục: [NARRATION-GPS.md](../guides/NARRATION-GPS.md).
Code worker mới dùng protocol 3; worker cũ không nhận job validation contract mới. [Kiểm chứng và hướng dẫn chuyển phiên bản AI](../guides/AI-TRANSLATION-RELIABILITY.md).
Không tự cập nhật PC từ cloud; người phụ trách cập nhật/restart worker tương thích.
Lưu nháp giữ snapshot công khai cũ; muốn gỡ công khai dùng Ẩn. AI lưu nháp sau duyệt, công bố chủ động.
Binary backend 0008 có readiness revision cứng: phải diễn tập bản tương thích trước rollback trên schema 0009.

- `/api/v1/health/live`: process hoạt động.
- `/api/v1/health/ready`: DB truy cập được users và Alembic revision đúng `schema_revision` trong release-metadata.json (hiện 0014); không phụ thuộc Ollama/Internet.
- `/api/v1/version`: release SHA và worker protocol. Render dùng RENDER_GIT_COMMIT; không đặt RELEASE_SHA cố định gây che bản mới.
- `/release.json`: identity frontend đã build; Worker trả no-store.
- `X-Request-ID`: đối chiếu request; không log cookie/password/worker token/DSN/request body.
- Log `quan1.requests`: mỗi request một dòng JSON `http_request` gồm request_id, method, route mẫu (không query string),
  status, duration_ms, số truy vấn DB và tổng thời gian DB. Lỗi 5xx ghi mức ERROR. Không có body, cookie, ID phiên du khách.
- `GET /api/v1/admin/operations` (chỉ admin; Admin hiển thị ở mục Tình trạng vận hành): revision schema có khớp ứng dụng,
  thời gian probe DB, số job AI theo trạng thái, job chờ lâu nhất, lease quá hạn và lần cuối worker heartbeat.
- `GET /api/v1/admin/journeys` (chỉ admin): lượt bắt đầu/hoàn thành tuyến, điểm dừng đã xong, lỗi phát giọng đọc trong 30 ngày,
  theo từng tuyến. Chỉ tính thao tác du khách; tài khoản nhân viên bị bỏ qua.
- Giới hạn đăng nhập/đăng ký (10 lần/5 phút/địa chỉ) và sự kiện hành trình (300/phút) lưu trong bảng `rate_limits`,
  nên áp dụng chung khi chạy nhiều tiến trình API. Địa chỉ lấy từ client ASGI; đứng sau proxy cần cấu hình proxy headers tin cậy.

Smoke mặc định chỉ GET: chi tiết dùng `?track_view=false`, không ghi lượt nghe/xem; normal visitor vẫn đếm theo hành vi hiện có.
Chỉ admin nhận thống kê; public snapshot bỏ counters, nháp/ẩn không public, nhân sự preview không tăng lượt.
Danh sách public vẫn view_count DESC, id ASC; không có display_order hay thao tác lưu thứ tự.

## Backup, media và sự cố

Trước release: ghi backup DB/schema + media đồng bộ, revision, SHA/Worker version và checksum vào inventory hạn chế.
Không upload dump/media/secret vào GitHub artifact. pg_dump phải phù hợp major server; xác minh pg_restore list và restore thử
vào DB/storage khác. Public schema backup không thay Supabase auth/storage/global objects backup nếu có dùng.
Bảo toàn accounts/sessions, bản dịch/nguồn, releases/audit, media, thống kê/dedup và AI queue/lease/worker pairing.
Hướng dẫn cụ thể và cách giữ dữ liệu phát sinh sau backup nằm ở ROLLBACK-RUNBOOK.
Diễn tập khôi phục DB tự động: `scripts/database/restore_drill.py` (`--disposable` cho cluster tạm với dữ liệu tổng hợp,
`--archive` cho archive thật vào DB mới trên server rehearsal). Bằng chứng trong `.runtime/restore-drill/`.

Nếu migration/deploy/poll lỗi: giữ evidence reconcile, kiểm tra deploy ID/revision/lock trước khi retry.
Không bấm Cancel giữa migration; không suy health thành công là commit mới. Khi cần rollback, dừng release mới và theo runbook.
Ảnh mới dùng Supabase private Storage theo [SUPABASE-MEDIA.md](../guides/SUPABASE-MEDIA.md);
file local cũ vẫn cần disk bền vững. Giữ disk hiện có cho đến khi inventory và byte/hash xác minh
không còn media legacy cần giữ; không xóa disk để giảm phí trong nhiệm vụ này.
Giới hạn/cache/rate-limit trong bộ nhớ process chưa thay thành dịch vụ trả phí hay distributed service.

## Ollama worker trên PC

Protocol của code hiện tại **3** (chưa triển khai bản vá dịch): heartbeat/claim/complete qua `/api/v1/worker`, Bearer token riêng; request timeout30s,
heartbeat20s, lease15phút, tối đa3 claim, queue hết hạn24giờ; completion cùng lease có thể retry3lần.
Release API và manifest ghi worker_protocol=3. Client scripts/ai/ollama_worker.py gửi protocol trong heartbeat/claim;
server vẫn nhận client cũ cho job legacy tương thích nhưng không giao validation contract mới cho protocol 1/2.
Trước thay contract phải giữ tương thích hoặc triển khai quy trình nâng worker thủ công với owner PC.
Cloud pipeline không SSH/cập nhật PC, không mở public port11434 và không cấp credential DB cho PC.

PC chỉ kết nối HTTPS ra backend (HTTP loopback chỉ local). Ollama giữ loopback, TTS vẫn Web Speech API hiện có,
không chuyển sang dịch vụ trả phí. Worker offline chỉ làm admin AI chưa sẵn sàng; public readiness/nội dung vẫn chạy.
Test CI mock inference, HTTP transport, auth, lease, retry, timeout và completion; không tải/chạy model thật.
Khóa worker trong environment có ưu tiên so với pairing hash DB; rotate qua kênh hạn chế, không đưa token vào báo cáo.

## Công việc bên ngoài repo

Owner còn phải áp dụng branch/environment protection, cấp tài nguyên staging riêng, nạp secret,
tắt Render/Workers Builds/Pages/webhook deploy độc lập, kiểm tra runtime/commands/major DB/PostGIS,
routes/domain, media isolation, backup/restore drill và chạy staging thật.
Nhiệm vụ hoàn thiện repo không phải bằng chứng production đã sẵn sàng hoặc được deploy.
