**Phân tích mô hình và hướng phát triển Saigon Stories**

Ngày đánh giá: 09/11/2026. Checkout: `D:\cnpm\quan1tourism`, nhánh `main`, commit nền `508db87`. Phạm vi là mô hình sản phẩm, kiến trúc, dữ liệu, AI và thứ tự phát triển. Đây là đề xuất dựa trên mã nguồn và kiểm tra local, chưa phải kết luận nghiệm thu hoặc khảo sát thị trường.

**Định hướng chính:** phát triển thành nền tảng thuyết minh du lịch tự hướng dẫn đa ngôn ngữ theo vị trí. Bước tiếp theo nên nối các địa điểm đã có thành một hành trình tham quan hoàn chỉnh, với nội dung được duyệt và khả năng tiếp tục sử dụng khi mạng yếu.

**1. Mô hình hiện tại và mức độ hoàn thiện**

| Thành phần | Bằng chứng hiện tại | Đánh giá |
| --- | --- | --- |
| Admin | React/TypeScript; quản lý POI, danh mục, ngôn ngữ, bản dịch, ảnh, lịch sử, công bố và thống kê | Có nền tảng quản trị nội dung tương đối đầy đủ |
| Web du khách | Danh sách/bản đồ, tìm kiếm, chi tiết, chọn ngôn ngữ, Web Speech, đăng ký/đăng nhập | Phù hợp làm cửa vào trải nghiệm qua liên kết và QR |
| Mobile | Expo SDK 58, bản đồ native, Expo Speech, GPS foreground, bearer token lưu bằng SecureStore | Có triển khai thực; kiểm thử logic chưa thay cho nghiệm thu điện thoại |
| Backend | FastAPI, SQLAlchemy, Alembic; các module nội dung, AI, phiên, media, thống kê | Mô hình một backend chia module phù hợp để tiếp tục phát triển |
| Dữ liệu | POI, bản dịch, ngôn ngữ, media, snapshot phát hành, audit, AI jobs và phiên thống kê; metadata schema `0012`/worker protocol `3` | Có quản lý phiên bản và nguồn dữ liệu; chưa có thực thể tour |
| AI | Nhập Wikipedia và bổ sung bản dịch; hàng đợi DB bền vững, lease, kiểm tra đầu ra, duyệt thủ công | Có cơ chế hỗ trợ biên tập; chất lượng model dịch cần kiểm chứng riêng |
| Vận hành | Cấu hình Cloudflare, Render, Supabase; workflow quality/staging/production và runbook | Có nền tảng phát hành trong repo; trạng thái cloud thực tế chưa được kiểm tra trong lượt đánh giá này |

Các nguồn đối chiếu chính: [models.py](../../services/backend/app/models.py), [main.py](../../services/backend/app/main.py), [content.py](../../services/backend/app/content.py), [mobile](../../apps/mobile/src/app/App.tsx), [GPS dùng chung](../../packages/contracts/src/geofencing.ts), [workflow kiểm tra](../../.github/workflows/checks.yml), [release metadata](../../services/backend/app/release-metadata.json).

Điểm mạnh đáng giữ là tách ứng dụng quản trị và du khách, dùng chung hợp đồng dữ liệu và logic GPS/TTS, giữ bản công khai bằng snapshot, lưu nguồn Wikimedia, kiểm tra revision khi ghi và yêu cầu con người duyệt kết quả AI. Những nền tảng này giúp bổ sung tour và offline mà vẫn giữ được quy tắc nội dung hiện hữu.

Tài liệu có độ lệch so với mã: `CHECKLIST.md` còn ghi Expo/GPS/thống kê chưa làm, trong khi mã và kiểm thử đã có; `ARCHITECTURE.md` còn ghi Expo/GPS chưa triển khai và mô tả lưu nháp gỡ công khai, trái với `save_visibility()` và kiểm thử giữ snapshot. `DATABASE.md` mở đầu bằng phạm vi migration đến `0008`, trong khi metadata hiện tại là `0012`. Nên cập nhật một bảng trạng thái có ngày và bằng chứng, giữ các báo cáo cũ dưới dạng lịch sử.

**2. Những khoảng trống ảnh hưởng trực tiếp đến hướng phát triển**

| Khoảng trống | Bằng chứng và tác động | Hướng xử lý |
| --- | --- | --- |
| Chưa có hành trình tham quan | Models/API hiện chưa có tour hoặc điểm dừng theo thứ tự; người dùng tự chọn từng POI | Thêm tour do biên tập viên thiết kế, thời lượng dự kiến, thứ tự điểm và tiến độ |
| Phụ thuộc kết nối và giọng trên thiết bị | Web báo cần mạng để tải nội dung; mobile tải qua API; TTS phụ thuộc engine/voice | Tải trước văn bản, ảnh, tuyến và tiến độ; kiểm chứng riêng khả năng nghe offline |
| AI dịch chưa có bằng chứng đạt chất lượng | Báo cáo ngày 24/10 ghi `qwen3:4b` sao chép nguồn và chưa locale nào vượt pilot | Giữ dịch thủ công và human review; benchmark trước khi mở batch hoặc đổi model |
| Khó mở rộng số POI | `list_pois()` nạp tập kết quả rồi lọc/cắt trang trong Python; public list trả toàn bộ snapshot hiện hành | Lọc/phân trang tại SQL, trả danh sách rút gọn và tải bài chi tiết khi cần |
| Khó bảo trì giao diện quản trị | `Editor.tsx` khoảng 1.900 dòng, `App.tsx` khoảng 1.826 dòng tại commit đánh giá | Tách theo chức năng trong từng bước sửa; giữ các kiểm thử hồi quy |
| Vai trò nghiệp vụ chưa thành quy trình cộng tác đầy đủ | API tạo/sửa POI và actions hiện yêu cầu admin, dù có role editor/reviewer | Công bố đúng ma trận quyền hiện tại; mở quyền theo hành động khi có nhu cầu cộng tác |
| Số liệu chưa đo được hoàn tất trải nghiệm | Có visits, presence, views và listen bắt đầu; chưa có playback session hoặc tour completion | Định nghĩa sự kiện bắt đầu/hoàn tất và chống gửi lặp trước khi tính tỷ lệ hoàn thành |

Các nhận xét hiệu năng trên là rủi ro suy ra từ cách truy vấn, chưa phải kết quả đo tải. Trạng thái model dựa trên [báo cáo kiểm chứng trong repo](../guides/AI-TRANSLATION-RELIABILITY.md), chưa chạy suy luận model thật lại trong lượt này.

**3. Kiến trúc nên phát triển tiếp**

Giữ React/Expo, FastAPI và PostgreSQL; chia backend theo nghiệp vụ và tiếp tục sử dụng một database với transaction rõ ràng. Với bằng chứng hiện có, chưa có nhu cầu được đo để biện minh cho việc chuyển sang microservices.

```mermaid
flowchart LR
    Admin[Admin biên tập] --> API[FastAPI]
    Web[Web du khách] --> API
    Mobile[Mobile du khách] --> API
    API --> Content[Nội dung và xuất bản]
    API --> Tours[Tour và tiến độ]
    API --> Events[Sự kiện sử dụng]
    API --> Identity[Tài khoản và quyền]
    Content --> DB[(PostgreSQL)]
    Tours --> DB
    Events --> DB
    Identity --> DB
    Content --> Storage[Kho media]
    API --> Jobs[Hàng đợi AI hiện có]
    Worker[Worker Ollama] --> Jobs
    Jobs --> DB
```

Sơ đồ là kiến trúc mục tiêu; module tour/tiến độ chưa được triển khai. Web có thể tiếp tục qua Cloudflare proxy, mobile dùng API HTTPS như cấu hình hiện tại.

- Tách route còn tập trung trong `main.py` thành các router `auth`, `admin_content`, `public_content`, `media`; giữ các router AI/thống kê/native auth đã có. FastAPI hỗ trợ chia `APIRouter` trong cùng ứng dụng: [tài liệu chính thức](https://fastapi.tiangolo.com/tutorial/bigger-applications/).
- Đặt quy tắc xuất bản tại một tầng nghiệp vụ dùng chung, để thao tác lưu trực tiếp và action không phát triển thành hai bộ quy tắc khác nhau.
- Bổ sung schema trả về công khai riêng như `PublicPoiSummary`/`PublicPoiDetail`. Hiện mobile dùng kiểu `Poi` chung, còn API công khai chủ động bỏ các trường riêng như `note`, `narration_meta` và `narration_review`; kiểu dữ liệu nên phản ánh đúng hợp đồng đó.
- Chuyển phân trang/tìm kiếm vào SQL; dùng trường tìm kiếm chuẩn hóa để giữ hành vi không dấu. Có thể đánh giá `pg_trgm` với index phù hợp sau khi kiểm tra extension và đo truy vấn; extension cung cấp phép so khớp và index tìm chuỗi tương tự: [PostgreSQL](https://www.postgresql.org/docs/current/pgtrgm.html).
- Giữ hàng đợi AI hiện có cho quy mô pilot. Theo dõi độ dài hàng đợi, thời gian chờ và tỷ lệ lỗi; chỉ đổi hạ tầng hàng đợi khi có nút thắt được đo. Worker trên PC cần vận hành liên tục nếu yêu cầu AI phải luôn sẵn sàng; việc phục vụ nội dung đã công bố nên độc lập với worker.
- Khi chạy nhiều process/backend instance, đưa rate limit đăng nhập/đăng ký sang cơ chế dùng chung; hiện các bucket nằm trong bộ nhớ process.

**4. Mô hình dữ liệu cần bổ sung cho tour và offline**

| Thực thể đề xuất | Trường/trách nhiệm chính |
| --- | --- |
| `tours` | Tên, mô tả, chủ đề, thời lượng dự kiến, trạng thái, revision |
| `tour_stops` | Tour, POI, thứ tự duy nhất trong tour, hướng dẫn di chuyển; một POI có thể thuộc nhiều tour |
| `tour_releases` | Snapshot bất biến của tuyến, thứ tự điểm và phiên bản POI được sử dụng |
| Tiến độ trên thiết bị | Tour release, điểm đang xem, điểm hoàn thành, vị trí đọc; khách chưa đăng nhập vẫn dùng được |
| `user_tour_progress` | Chỉ bổ sung khi cần đồng bộ giữa thiết bị; có revision và quy tắc xử lý xung đột |
| Manifest offline | Release, locale, danh sách tệp, kích thước, checksum, phiên bản định dạng và thời điểm kiểm tra cập nhật |
| Sự kiện sử dụng | `event_id`, playback/tour session, release, loại sự kiện, thời gian; hỗ trợ gửi lại mà không đếm lặp |

Tour đầu tiên nên là tuyến cố định do người phụ trách kiểm tra. Hướng dẫn điểm tiếp theo và liên kết mở ứng dụng bản đồ là phạm vi vừa sức; tính đường đi động/tối ưu nhiều ràng buộc có thể phát triển sau khi tour cơ bản hữu ích.

Khi phát hành tour, cần gắn rõ phiên bản nội dung của từng điểm để người dùng không tải một tuyến gồm các phiên bản thay đổi giữa chừng. Thiết kế quy tắc xử lý khi điểm bị ẩn/lưu trữ và khi gói đã tải quá cũ; nội dung đã tải trên thiết bị mất mạng không thể bị thu hồi ngay lập tức.

Offline nên triển khai theo thứ tự: văn bản và ảnh → tuyến và tiến độ → âm thanh đã kiểm chứng → nền bản đồ. Tải về một gói qua vùng staging, kiểm checksum rồi chuyển phiên bản đang dùng; nếu tải lỗi, giữ gói trước đó. Chỉ gói các nội dung đã phát hành, duy trì thông tin nguồn và ghi công ảnh.

`tts_ready` hiện chỉ thể hiện đủ văn bản. Nếu yêu cầu nghe offline có giọng ổn định, cần đánh giá giọng cài trên thiết bị hoặc thiết kế tài sản audio sinh trước theo release/locale/voice/text hash. Đây là mở rộng mới vì hệ thống hiện không tạo audio mới. Bản đồ raster `tile.openstreetmap.org` cấm bulk download/prefetch; gói bản đồ offline cần nguồn cho phép hoặc hạ tầng riêng: [OSM Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/).

GPS hiện là foreground và dừng watcher/audio khi app chuyển trạng thái tương ứng. Nếu sản phẩm yêu cầu GPS nền, phải thiết kế quyền, vòng đời và kiểm thử bằng native build phù hợp; Expo Go có giới hạn về dịch vụ nền: [Expo Location](https://docs.expo.dev/versions/latest/sdk/location/). Phát âm thanh khi khóa màn hình là một yêu cầu riêng, cần kiểm thử độc lập với GPS nền.

**5. Hướng phát triển AI**

AI nên phục vụ quy trình biên tập: nguồn đã xác minh → tạo nháp/tóm tắt/dịch → kiểm tra tự động → người có năng lực ngôn ngữ duyệt → xuất bản snapshot. Chất lượng nguồn, bản dịch và giọng đọc là ba vấn đề cần đánh giá riêng.

1. Chuẩn bị tập đánh giá VI/EN nhỏ nhưng đại diện: tên riêng, mốc lịch sử, số liệu, địa chỉ và bài dài. Lưu nguồn đúng phiên bản và bản tham chiếu đã được người phụ trách kiểm tra.
2. So sánh cấu hình hiện tại với một số phương án đủ khả năng chạy trên phần cứng/ngân sách thực tế. Chấm độ trung thành, đủ ý, đúng ngôn ngữ, giữ tên riêng, tỷ lệ bị từ chối, thời gian và tài nguyên. Detector ngôn ngữ chỉ là một lớp kiểm tra.
3. Chốt ngưỡng nghiệm thu trước khi xem kết quả; người duyệt đủ năng lực kiểm tra ý nghĩa. Chỉ bật locale/batch đã đạt theo policy backend hiện có.
4. Giữ model/prompt/validator version và source hash trong bằng chứng sinh nội dung. Đổi nguồn làm bản dịch liên quan cần duyệt lại.
5. Khi có yêu cầu hỏi đáp, thử truy xuất từ snapshot đã công bố, chỉ rõ nguồn và xử lý câu hỏi ngoài phạm vi. Chưa có bằng chứng cần fine-tune; trước hết phải có tập đánh giá và lỗi lặp có thể đo.

Thêm thuật toán gợi ý tour có thể bắt đầu bằng quy tắc theo thời gian rảnh, chủ đề và khoảng cách. Chỉ cân nhắc mô hình học từ hành vi sau khi có dữ liệu phù hợp và cách đánh giá tốt hơn phương án quy tắc.

**6. Lộ trình đề xuất và điều kiện hoàn thành**

Đây là thứ tự phụ thuộc, chưa phải cam kết thời gian; cần biết số thành viên, thời hạn và ưu tiên đồ án/sản phẩm để ước lượng.

| Ưu tiên | Gói công việc | Điều kiện chuyển bước |
| --- | --- | --- |
| P0 | Đồng bộ tài liệu trạng thái; duyệt tập nội dung VI/EN pilot; kiểm thử GPS/TTS/auth trên điện thoại; đối chiếu bản phát hành staging | Có checklist thực địa, kết quả từng thiết bị, nội dung có người chịu trách nhiệm và thao tác rollback đã kiểm tra |
| P1 | Tour cố định, sắp xếp điểm dừng, phát hành tour, bắt đầu/tiếp tục/hoàn tất; lưu tiến độ local | Một người mới có thể hoàn thành tour pilot qua Web hoặc Mobile; sửa nháp không làm đổi tour đã phát hành |
| P2 | Tải gói văn bản/ảnh/tuyến, phục hồi tải lỗi, cập nhật theo phiên bản; kiểm chứng nhu cầu audio offline | Tour đã tải dùng được khi tắt mạng/khởi động lại; gói tải dở không thay gói tốt; giới hạn nghe offline được thể hiện đúng |
| P3 | Tìm kiếm/phân trang SQL, schema public rõ ràng, tách các màn hình lớn; bổ sung sự kiện bắt đầu/hoàn tất | Giữ hành vi hiện có qua hồi quy; đo được truy vấn/payload và funnel tour với sự kiện chống lặp |
| P4 | Mở rộng ngôn ngữ và địa bàn; gợi ý tour, cộng tác nhiều vai trò hoặc đối tác | Pilot chứng minh nhu cầu; nội dung/AI đạt ngưỡng; có người vận hành và nguồn lực duy trì |

Refactor nên đi cùng phạm vi tính năng liên quan. Nếu đo được danh sách hiện tại đã gây chậm hoặc lỗi, đẩy phần truy vấn của P3 lên P0/P1. Benchmark AI có thể làm trong giai đoạn P0–P2, nhưng không trở thành điều kiện bắt buộc cho tour dùng nội dung đã duyệt thủ công.

Kịch bản pilot đề xuất: khoảng 10–15 POI có nội dung VI/EN được kiểm tra, hai tuyến đi bộ với thời lượng khác nhau, một nhóm nhỏ du khách/người dùng mới. Đây là phạm vi thử nghiệm đề xuất, không phải quy mô dữ liệu thực tế đã xác minh.

Số liệu nên theo dõi gồm: người bắt đầu tour, tỷ lệ tour hoàn tất theo phiên bản, tỷ lệ playback bắt đầu thành công, tỷ lệ nghe hoàn tất, lỗi tải gói và phản hồi về độ chính xác nội dung. Cần định nghĩa mẫu số, phiên và điều kiện hoàn thành trước khi đưa lên dashboard. Visits/presence hiện tại đếm phiên, không chứng minh số người duy nhất; listen hiện tại ghi khi bắt đầu đọc, không chứng minh nghe hết. Giữ xử lý GPS trên thiết bị cho các chức năng hiện có; các sự kiện trên không cần lịch sử tọa độ.

**7. Hướng sử dụng và mô hình kinh doanh cần kiểm chứng**

Trong phạm vi đồ án, nên chọn câu chuyện demo xuyên suốt: admin chuẩn bị và công bố tuyến → du khách chọn ngôn ngữ → bắt đầu tour → xem/nghe từng điểm → tiếp tục sau gián đoạn → hoàn tất. Giá trị được thể hiện bằng một hành trình dùng được và bằng chứng kiểm thử.

Nếu phát triển thương mại, có thể thử hợp tác với bảo tàng, điểm tham quan hoặc đơn vị tổ chức tour để cung cấp nội dung/tuyến mang nhận diện đối tác. Mô hình thu phí quản trị/nội dung hoặc gói tour chuyên đề chỉ là giả thuyết. Cần phỏng vấn đối tác và pilot trước khi đầu tư thanh toán, đa tenant hoặc chốt giá; lượt truy cập đơn thuần chưa chứng minh nhu cầu trả tiền.

**8. Kiểm chứng thực hiện trong lượt đánh giá**

Working tree sạch trước khi phân tích. Đọc mã, migration, cấu hình release, workflow và tài liệu; không kết nối DB nghiệp vụ hoặc kiểm tra cloud đang chạy.

| Lệnh đã chạy | Kết quả |
| --- | --- |
| Từ gốc: `.\.tools\node-v22.22.0-win-x64\node.exe --experimental-strip-types --test tests/unit/narration-logic.test.mjs tests/unit/narration-review.test.mjs tests/unit/mobile-logic.test.mjs tests/unit/category-label.test.mjs` | 33 passed, 0 failed, exit 0 |
| Từ `services/backend`: `.\.venv\Scripts\python.exe -m pytest -q tests/test_workflow.py tests/test_narration_review.py tests/test_native_auth.py tests/test_site_statistics.py` | 37 passed, 1 cảnh báo deprecation Starlette/httpx, exit 0 |

Backend fixture dùng SQLite tạm và chặn HTTP ngoài loopback. Các kiểm tra trên xác nhận một phần hành vi xuất bản/giữ nháp, revision, duyệt nội dung, native auth, thống kê và logic narration/GPS. Chưa chạy toàn bộ test, PostgreSQL, build, E2E, model thật, đo tải hoặc thiết bị thật trong lượt này. Các báo cáo kiểm thử cũ được xem là bằng chứng lịch sử theo ngày của chúng.

Đề xuất chọn cho vòng phát triển kế tiếp là **P0 và tour pilot của P1**: tận dụng nền tảng nội dung đã có để kiểm chứng một chuyến tham quan hoàn chỉnh, rồi quyết định đầu tư offline, AI và mở rộng từ kết quả sử dụng thực tế.
