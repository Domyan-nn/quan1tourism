# CI/CD cho Quận 1 Tourism

## Đường phát hành

1. Mỗi push hoặc pull request chạy [Quality checks](../../.github/workflows/checks.yml). Bản chạy thủ công dùng để chẩn đoán. Chỉ push vào nhánh mặc định của repo gốc mới được chuyển tiếp.
2. GitHub Actions kiểm tra Windows, Ruff, pytest SQLite, PostgreSQL 17 và 18, Docker, TypeScript gồm Expo, toàn bộ Node unit, Wrangler dry-run, Playwright trên gói đã build và bảo mật. Quality gate chặn khi thiếu, lỗi hoặc hủy một job. Release bundle chỉ tạo sau khi gate đạt.
3. Sau CI của main, [Deploy staging](../../.github/workflows/staging.yml) tải đúng artifact từ run đã xác minh, kiểm tra SHA và checksum, chạy Alembic hai lần trên PostgreSQL 17 mới của runner, khởi động FastAPI với Web/Admin đã build, thử HTTP rồi xuất staging-receipt. DB này rỗng, bị huỷ cùng runner, không có khóa cloud. Không có máy staging chạy thường trực. Worker được kiểm ở CI và kiểm lại trên domain thật khi phát hành.
4. Chủ dự án duyệt sao lưu và chạy [Release production](../../.github/workflows/production.yml) trên main. Workflow kiểm nguồn CI, staging, bản sao đã diễn tập, phiên bản, cấu hình provider và HEAD trước khi ghi. Chỉ một job production chạy tại một thời điểm. Xem [runbook](DEPLOYMENT-RUNBOOK.md).
5. Migration PostgreSQL dùng advisory lock. Render build lại đúng SHA, Cloudflare nhận Worker và site đã kiểm bằng Wrangler --no-bundle. Kiểm tra HTTP cả hai phía rồi xuất production-receipt. SHA và lockfile của backend giống CI, runtime Render hiện hữu chạy Python, không dùng image Docker của CI.

## Quyền và bằng chứng

- Actions của bên thứ ba ghim commit. Job CI chỉ đọc, không nhận khóa deploy. Khuyến nghị bắt buộc Quality gate và Release bundle trong bảo vệ nhánh main.
- Environment production chỉ cho phép nhánh main. Workflow yêu cầu thao tác dispatch có chủ đích. Tài khoản được phép sửa environment có trách nhiệm phê duyệt backup. Muốn thêm phê duyệt độc lập trên GitHub, cấu hình Required reviewers và phân quyền theo nhóm.
- Secrets production gồm DATABASE_URL phiên PostgreSQL TLS cổng 5432, RENDER_API_KEY và CLOUDFLARE_API_TOKEN. Không đưa mật khẩu vào lệnh, log, artifact hay VITE_*. Không lưu bản dump và ảnh lên GitHub.
- Các biến production được liệt kê trong [release_preflight.py](../../scripts/release/release_preflight.py). DATABASE_IDENTITY là fingerprint của host, port, database và user. Chạy script với --database-identity trong shell có DATABASE_URL để tính. Các biến PRODUCTION_* đối chiếu lại đích. Đối chiếu routes, workers.dev và bindings trước khi xác nhận CLOUDFLARE_CONFIG_REVIEWED. Không lưu RELEASE_SHA cố định trong cấu hình Render.
- npm audit chặn high/critical trên toàn bộ cây bao gồm dev. pip-audit kiểm tra production từ uv.lock, Gitleaks quét lịch sử. Xem [chính sách](../../security/README.md).
- Candidate giữ 3 ngày, release và staging-receipt 30 ngày, production-receipt 90 ngày. Reconcile giữ 30 ngày khi lỗi. GitHub có thể giới hạn thời gian lưu. Tải receipt về nơi riêng trước khi hết hạn.
- Expo kiểm tra kiểu, logic và QR. Cần nghiệm thu GPS, giọng đọc và thiết bị riêng. CI không xuất bản ứng dụng lên cửa hàng.

## Chi phí và khả dụng

[GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) dùng runner tiêu chuẩn với repo công khai.
[Render Free](https://render.com/docs/free) có 750 giờ mỗi workspace mỗi tháng, ngủ sau 15 phút không có lưu lượng. Khởi động lại có thể mất khoảng một phút. Chỉ dùng một API, không gắn disk và không chạy tác vụ giữ máy thức. Xem mức dùng build và băng thông, giữ giới hạn chi tiêu bằng 0 khi có thể. Nếu tài khoản có phương thức thanh toán, rà soát phí vượt hạn mức.
[Supabase Free](https://supabase.com/pricing) giới hạn 500 MB database và 1 GB lưu trữ tệp, dự án có thể tạm dừng sau một tuần không hoạt động. Nếu bị tạm dừng, kiểm tra mốc khôi phục và chọn Resume trên Free khi được chủ dữ liệu duyệt. Kiểm tra lại readiness, phiên bản và ảnh sau đó.
[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) giới hạn 100.000 yêu cầu Worker/ngày. Kiểm tra gói tài khoản và mức dùng thực tế trên dashboard. Không có cam kết sẵn sàng 24/7. Tác vụ AI cần máy chạy Ollama khi có việc.

[Production health](../../.github/workflows/health.yml) chạy mỗi ngày lúc 08 giờ 23 giờ Việt Nam theo lịch UTC và có thể chạy thủ công. Job không có secret, chỉ đọc readiness và phiên bản. Nếu lỗi sau ba lần kiểm tra, xem Actions và đối chiếu receipt. Lịch chạy có thể trễ, không phải giám sát liên tục.
