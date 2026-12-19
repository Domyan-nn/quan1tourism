# Kiểm tra thư viện

Chạy `npm ci`, sau đó `npm run audit:security`. Kiểm tra toàn bộ cây dependency, kể cả dev. Thiếu báo cáo hợp lệ, registry lỗi hoặc có high/critical đều chặn phát hành. Kiểm tra lại moderate sau mỗi lần cập nhật lockfile.

Dự án chuyển sang node-forge 1.4.5 từ npm. Đã gỡ bản vá postinstall cũ và ngoại lệ cho advisory. Bộ test xác nhận Expo dùng chung phiên bản đã khóa, kiểm tra tính tương thích ký và từ chối báo cáo thiếu dữ liệu.

Backend dùng `uv sync --locked`. CI xuất dependency production có hash từ uv.lock rồi chạy pip-audit. Gitleaks quét lịch sử với dữ liệu đã che. Không gửi log riêng, dump và khóa vào repository hay artifact.
