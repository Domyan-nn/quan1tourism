# Cấu trúc thư mục hệ thống

Cập nhật ngày 09/11/2026. Dự án dùng npm workspaces cho frontend và package dùng chung; backend quản lý dependency riêng bằng uv.

```text
quan1tourism/
├── apps/
│   ├── admin/                 # React: quản trị và biên tập
│   ├── web/                   # React: trải nghiệm du khách
│   └── mobile/                # Expo: ứng dụng du khách
├── services/
│   ├── backend/
│   │   ├── app/               # FastAPI và các module nghiệp vụ
│   │   ├── migrations/        # Alembic, giữ nguyên lịch sử migration
│   │   └── tests/             # Kiểm thử backend và script Python
│   └── edge/src/              # Cloudflare Worker và proxy bản đồ
├── packages/
│   ├── contracts/src/         # Kiểu dữ liệu, geofencing và tiến độ tour
│   └── api-client/src/        # HTTP client, bản đồ, TTS và UI dùng chung trên web
├── functions/api/             # Cloudflare Pages Functions theo quy ước nền tảng
├── scripts/                   # Công cụ theo nhiệm vụ, xem scripts/README.md
├── tests/
│   ├── unit/                  # Kiểm thử Node cho logic, edge và công cụ
│   ├── e2e/                   # Playwright kiểm thử artifact đã build
│   ├── qr/                    # Playwright kiểm thử thẻ QR
│   └── fixtures/              # Dữ liệu kiểm thử dùng chung
├── docs/
│   ├── architecture/          # Kiến trúc, database và quy ước
│   ├── guides/                # Hướng dẫn chức năng
│   ├── operations/            # Triển khai, CI/CD và vận hành
│   ├── reports/               # Báo cáo và bằng chứng theo thời điểm
│   └── fixtures/              # Mẫu kiểm tra staging
├── security/                  # Chính sách và bản vá dependency có kiểm soát
└── .github/workflows/         # Các bước kiểm tra và phát hành
```

## Bên trong ứng dụng

Admin và Web giữ `src/main.tsx` làm điểm khởi động. Mobile giữ `index.ts` và `App.tsx` tại thư mục ứng dụng để tương thích Expo; `App.tsx` xuất lại component từ `src/app/App.tsx`.

| Thư mục | Trách nhiệm |
| --- | --- |
| `src/app/` | Component gốc, ghép màn hình và điều hướng |
| `src/features/<chức-năng>/` | Component, hook, logic và CSS của một chức năng |
| `src/shared/` | Component và bản dịch giao diện dùng chung trong Admin |
| `src/services/` | HTTP, phiên và cấu hình kết nối của Mobile |
| `src/styles/` | CSS toàn ứng dụng Admin/Web |

Các feature hiện có gồm địa điểm, bản đồ, tài khoản, ngôn ngữ, thuyết minh, thống kê và tour, tùy ứng dụng. Chỉ tạo thư mục khi có mã thực tế. CSS chỉ phục vụ một feature nằm cạnh component của feature đó.

## Quy ước phụ thuộc

- Ứng dụng dùng hợp đồng dữ liệu từ `packages/contracts`; phần React DOM dùng chung nằm trong `packages/api-client`.
- Mã dành riêng cho một ứng dụng nằm trong ứng dụng đó. Mobile không nhập component React DOM.
- Component trong `app/` ghép các feature. Thành phần dùng chung trong `shared/` không phụ thuộc ngược vào màn hình gốc.
- Backend tiếp tục chia module trong `services/backend/app/`; đợt sắp xếp này giữ nguyên route, schema và migration nghiệp vụ.
- Worker dùng proxy API tại `functions/api/`; thư mục `functions/` giữ ở gốc để Cloudflare Pages nhận diện.

## Cấu hình, dữ liệu và lệnh chạy

`package.json`, lockfile, TypeScript, Playwright, `wrangler.jsonc`, `Dockerfile` và `render.yaml` ở gốc để các công cụ và CI tiếp tục tìm thấy cấu hình mặc định. Vite và Expo giữ cấu hình riêng trong mỗi ứng dụng.

`.runtime/` chứa dữ liệu, media, cấu hình local, log và artifact tạm; `.tools/` chứa công cụ local. `node_modules/`, `.venv/`, `dist/` và các cache đều được bỏ qua trong Git. Đợt sắp xếp không di chuyển database, `.env.local` hoặc `.runtime/local.env`.

Các lệnh npm công khai giữ nguyên: `npm run start:local`, `npm run dev`, `npm run dev:web`, `npm run mobile:lan`, `npm run build:site`, `npm run typecheck`, `npm run test:e2e`. Chạy `npm run test:unit` để chạy toàn bộ kiểm thử Node sau khi đã tạo bundle bằng `npm run check:worker`.

Script gọi trực tiếp đã chuyển sang thư mục con; ví dụ `scripts/setup_postgresql.py` thành `scripts/database/setup_postgresql.py`. Xem [danh mục script](../../scripts/README.md), [chỉ mục tài liệu](../README.md) và [README dự án](../../README.md).
