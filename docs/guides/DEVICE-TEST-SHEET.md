# Phiếu kiểm thử thiết bị thật — Android và iOS

Dùng cùng một kịch bản cho cả hai nền tảng. Mỗi ô kết quả ghi **Đạt / Không đạt / Không áp dụng** kèm bằng chứng (ảnh, video ngắn, ghi chú). Đến ngày 09/11/2026 **chưa có dòng nào được chạy trên điện thoại thật**; kiểm thử tự động trên trình duyệt mô phỏng không thay thế phiếu này.

## Thông tin lượt kiểm thử

| Mục | Android | iOS |
| --- | --- | --- |
| Người kiểm tra, ngày giờ | | |
| Thiết bị, phiên bản hệ điều hành | | |
| Expo Go (phiên bản) / bản build | | |
| Release backend (`/api/v1/version`) và commit | | |
| Tuyến dùng để thử (ID, release) | | |
| Ngôn ngữ giao diện / thuyết minh | | |
| Giọng TTS đã cài (VI, EN) | | |

Chuẩn bị: một tuyến đã công bố có ít nhất 2 điểm dừng, mỗi điểm có bài VI và EN, ít nhất một điểm có ảnh tải lên. Mở ứng dụng bằng QR theo [EXPO-QR.md](./EXPO-QR.md). Ghi lại số liệu trong mục **Hiệu quả tuyến tham quan** ở trang tổng quan Admin trước khi bắt đầu (dùng cho T3).

## Kịch bản

| ID | Thao tác | Kết quả mong đợi | Android | iOS |
| --- | --- | --- | --- | --- |
| T1 | Mở tuyến, **Bắt đầu**, hoàn tất điểm 1. Vuốt tắt hẳn ứng dụng rồi mở lại, vào lại tuyến | Hiện "1/N" đã hoàn tất, nút **Tiếp tục tuyến tham quan**; điểm hiện tại đúng | | |
| T2 | Có mạng: bấm **Tải để dùng ngoại tuyến**. Ghi dung lượng hiển thị | Hiện "Đã tải · … KB/MB · thời điểm"; nếu có ảnh lỗi thì báo số ảnh thiếu | | |
| T3 | Bật chế độ máy bay. Tắt hẳn ứng dụng, mở lại, vào **Tuyến tham quan** | Danh sách hiện thông báo không có mạng và tuyến đã tải; mở được tuyến, đọc được bài VI/EN, ảnh hiển thị từ bản tải | | |
| T4 | Vẫn ngoại tuyến: bắt đầu lại hoặc hoàn tất thêm điểm, nghe thuyết minh | Thao tác và giọng đọc hoạt động; nút bản đồ báo lỗi hợp lý khi không mở được | | |
| T5 | Tắt chế độ máy bay, đưa ứng dụng về nền rồi mở lại | Trong vài giây, số liệu Admin tăng đúng: lượt bắt đầu, điểm dừng đã xong (mỗi thao tác một lần, không nhân đôi) | | |
| T6 | Admin công bố bản mới của tuyến. Trên điện thoại (có mạng) mở lại tuyến | Báo "Bản đã tải là phiên bản cũ", **Cập nhật bản tải** thành công; tiến độ cũ không bị gán sang phiên bản mới | | |
| T7 | Admin ẩn một điểm dừng của tuyến. Trên điện thoại (có mạng) mở tuyến | Báo tuyến không còn công khai; bản tải bị xóa, không còn trong danh sách khi ngoại tuyến | | |
| T8 | **Xóa bản tải** | Tuyến không còn nhãn "Đã tải"; ngoại tuyến không mở được tuyến này | | |
| T9 | Giọng VI và EN: nghe bài dài, dừng, đổi ngôn ngữ, đổi điểm | Giọng đúng ngôn ngữ, dừng khi đổi điểm/ngôn ngữ, không đọc chồng | | |
| T10 | Gỡ/tắt giọng EN rồi bấm nghe bài EN | Báo thiếu giọng phù hợp, vẫn đọc được bài | | |
| T11 | GPS: từ chối quyền, rồi cho phép; đi vào bán kính một điểm ở mục Địa điểm; mở Tours | Từ chối có hướng dẫn; cho phép thì tự thuyết minh ở mục Địa điểm; tự thuyết minh tạm dừng trong Tours | | |
| T12 | Đang nghe: nhận cuộc gọi / chuyển ứng dụng / khóa màn hình | Giọng dừng hoặc tiếp tục theo hệ điều hành, không treo; mở lại vẫn điều khiển được | | |
| T13 | Mạng yếu (Android: giới hạn mạng trong tùy chọn nhà phát triển; iOS: Network Link Conditioner) khi tải tuyến | Không treo vô hạn; lỗi có thông báo và **Thử lại**; không tạo bản tải dở dang | | |
| T14 | Bộ nhớ gần đầy (nếu có thể) khi tải tuyến | Báo không tải được; bản tải cũ (nếu có) vẫn dùng được | | |

## Ghi chú

- T5 kiểm tra hàng đợi sự kiện ngoại tuyến: sự kiện được lưu trên thiết bị và gửi khi ứng dụng trở lại foreground; máy chủ chống ghi trùng theo từng bước.
- Bản tải chứa tuyến, bài thuyết minh của mọi ngôn ngữ đang bật và ảnh điểm dừng. Bản đồ và chỉ đường không có trong bản tải theo [chính sách tile của OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/).
- Không dùng tài khoản quản trị trên điện thoại khi kiểm tra T5: thao tác của tài khoản nhân viên không được tính.
- Lưu ảnh/video trong `.runtime/device-tests/` (không đưa lên Git) và tóm tắt kết quả vào [báo cáo cải thiện hệ thống](../reports/system-improvements.md).
