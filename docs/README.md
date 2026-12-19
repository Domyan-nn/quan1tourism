# Tài liệu Saigon Stories

Bắt đầu với [cấu trúc thư mục](architecture/PROJECT-STRUCTURE.md), [kiến trúc và API](architecture/ARCHITECTURE.md) và [hướng dẫn chạy local](../README.md).

Kết quả sắp xếp và kiểm tra: [báo cáo ngày 09/11/2026](reports/DIRECTORY-RESTRUCTURE-2026-11-09.md).

| Nhóm | Nội dung |
| --- | --- |
| [architecture/](architecture/) | Kiến trúc, database, nguồn dữ liệu và quy ước tổ chức mã |
| [guides/](guides/) | Hướng dẫn các chức năng Admin, Web, Mobile, tour, bản đồ và thuyết minh |
| [operations/](operations/) | CI/CD, triển khai, vận hành và khôi phục |
| [reports/](reports/) | Báo cáo kiểm thử, audit, bàn giao và đề xuất có ngày; bằng chứng nằm cạnh báo cáo |
| [fixtures/](fixtures/) | Dữ liệu mẫu phục vụ kiểm tra staging |

## Hướng dẫn theo chức năng

- [Tour pilot](guides/TOUR-PILOT.md), [phiếu kiểm thử thiết bị Android/iOS](guides/DEVICE-TEST-SHEET.md)
- [Mobile và Expo](guides/MOBILE-EXPO.md), [SDK 58](guides/MOBILE-SDK58.md), [QR](guides/EXPO-QR.md)
- [GPS và thuyết minh](guides/NARRATION-GPS.md), [duyệt thuyết minh](guides/ADMIN-NARRATION-REVIEW.md)
- [Dịch AI](guides/AI-TRANSLATION-RELIABILITY.md), [danh mục song ngữ](guides/BILINGUAL-CATEGORIES.md)
- [Bản đồ và thống kê](guides/MAPS-STATISTICS.md), [thống kê website](guides/SITE-STATISTICS.md)
- [Lưu media trên Supabase](guides/SUPABASE-MEDIA.md)

## Kiến trúc và vận hành

- [Database](architecture/DATABASE.md), [nguồn dữ liệu](architecture/DATA-SOURCES.md)
- [CI/CD](operations/CICD.md), [triển khai cloud](operations/CLOUD-DEPLOYMENT.md)
- [Deployment runbook](operations/DEPLOYMENT-RUNBOOK.md), [rollback runbook](operations/ROLLBACK-RUNBOOK.md)
- [Vận hành](operations/OPERATIONS.md), [chẩn đoán staging](operations/STAGING-DEPLOYMENT-DIAGNOSIS.md)

Các báo cáo trong `reports/` mô tả thời điểm ghi nhận. Bằng chứng JSON và checksum giữ nguyên nội dung, kể cả đường dẫn mã nguồn tại thời điểm kiểm tra. Khi cần biết hành vi hiện tại, đối chiếu mã nguồn và chạy lại các kiểm tra liên quan.
