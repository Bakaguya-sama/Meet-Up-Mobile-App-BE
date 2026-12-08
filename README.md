# MeetUp Backend

NestJS 11 modular monolith for the MeetUp mobile application. Business code is organized by bounded context and follows the dependency direction `presentation -> application -> domain` described in `docs/08_huong_dan_cau_truc_ddd.md`.

## Prerequisites

- Node.js 22 or newer LTS
- Docker with Compose (for local Redis)
- A PostgreSQL database with PostGIS support (Neon or the optional local Docker profile below)

## Local setup

```powershell
npm install
Copy-Item .env.example .env
docker compose up -d redis
npm run migration:run
npm run start:dev
```

Configure `DATABASE_URL` and `DATABASE_DIRECT_URL` in your own `.env` before running migrations. For Neon, use the pooled connection for the API and the direct connection for migrations. For local Docker, follow the optional setup below. Copy `.env.example` only when `.env` does not exist. Secrets and `.env` files must not be committed.

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different random values of at least 32 characters; example placeholders are rejected.
Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALLBACK_URL` to the OAuth client values before starting a non-test environment; startup validates these values before Passport is initialized.

The REST API is served below `/api/v1`; Swagger is available at `/docs` by default. Set `SWAGGER_ENABLED=false` to disable it.

## Authentication

| Method | Path | Request |
|---|---|---|
| POST | `/api/v1/auth/register` | `email`, `password`, `displayName`, optional `deviceName` |
| POST | `/api/v1/auth/login` | `email`, `password`, optional `deviceName` |
| GET | `/api/v1/auth/me` | `Authorization: Bearer <accessToken>` |
| PATCH | `/api/v1/auth/profile` | Optional `displayName`, `avatarUrl`, `preferences` (`Bearer`) |
| GET | `/api/v1/auth/preferences` | `Authorization: Bearer <accessToken>` |
| PUT | `/api/v1/auth/preferences` | `tags: [{ activityTagId/tagCode, level }]` (`Bearer`) |
| GET | `/api/v1/auth/activity-tags` | Public list of available activity tags |
| GET | `/api/v1/auth/privacy` | Current location privacy settings (`Bearer`) |
| PUT | `/api/v1/auth/privacy` | Sharing mode, expiry, approximate location and selected users (`Bearer`) |
| DELETE | `/api/v1/auth/privacy/selected-friends/:friendId` | Remove one user from your selected audience (`Bearer`) |
| POST | `/api/v1/auth/refresh` | `refreshToken` |
| POST | `/api/v1/auth/logout` | `refreshToken` |

Register/login return the user profile and an access/refresh token pair. Passwords require 8–128 characters and are hashed with Argon2id. Locked accounts cannot sign in or access protected endpoints.

On refresh, replace both stored tokens and serialize refresh requests on the client. Reusing an old refresh token revokes that session family; the user must sign in again. Logout revokes the current device's session family.

## Friends (BE-03)

Authenticated APIs support user search, sending/accepting/rejecting friend requests, pending request lists and accepted friends. Apply the new migration with `npm run migration:run` before starting the API. See [BE-03 API and test guide](docs/friends/friends_api.md) and the **Friends** group in Swagger for the full contract.

## Location privacy

Location privacy APIs and the per-request access service are documented in [Location privacy](docs/11_location_privacy_api.md). Apply the privacy migration before using them. Meetup-scoped access is denied until a server-side membership provider is connected.

## Push notifications (BE-07)

Register a mobile FCM token using `POST /api/v1/notifications/devices` with `{ token, platform }`; the response contains the opaque device-token id. Rotate it through `PUT /api/v1/notifications/devices/:id` and revoke it through `DELETE /api/v1/notifications/devices/:id`. Tokens are AES-256-GCM encrypted in PostgreSQL and never appear in API responses or logs.

Set `DEVICE_TOKEN_ENCRYPTION_KEY` to a base64-encoded 32-byte secret in every non-test environment. Set `FIREBASE_ENABLED=true` and configure the Firebase service-account variables to make actual sends; with it disabled, the adapter safely accepts outbox delivery without calling Firebase. Notification deep-link data is limited to `type`, `meetupId`, and optional `placeId`.

## Optional local PostgreSQL

To use Docker PostgreSQL/PostGIS instead of Neon, start the existing offline profile:

```bash
docker compose --profile offline up -d --wait postgres redis
```

Set both database URLs in your own `.env` to `postgresql://meetup:meetup@localhost:5432/meetup`. This is a local choice; the shared Compose configuration does not need to change. Data persists in the `postgres_data` volume.

## Useful commands

```bash
npm run build
npm run lint
npm test
npm run test:e2e
npm run migration:generate -- --name descriptive-name
npm run migration:run
npm run migration:revert
```

Schema changes are append-only TypeORM migrations. Runtime connections use `DATABASE_URL`; migration commands prefer `DATABASE_DIRECT_URL`.

Recommendation release checks and migration order are in [Doc 13 section 8.8](docs/13_implementation_plan.md#88-bàn-giao-và-release). Confirm the target database before migration. Azure Compose uses its own PostgreSQL service; migration history checked on Neon is specific to Neon.

## Kiểm thử meetup ngẫu nhiên

Chạy từ thư mục backend với Node.js 22+, các dependency đã cài và Docker đang chạy. Script tự tạo PostgreSQL/PostGIS và Redis trên cổng loopback riêng, chạy migrations, rồi dọn project Docker kiểm thử khi kết thúc. Tài khoản, phiên đăng nhập và quan hệ bạn bè là dữ liệu thử. Các bước tạo meetup, chấp nhận lời mời, chia sẻ vị trí, lưu sở thích, đề xuất, bình chọn, chốt và kết thúc đều đi qua HTTP backend. Script mô phỏng giờ hẹn đã qua trên database test để kiểm tra bước kết thúc. Dùng `--mode mock --production-config` để thử đúng config recommendation production trên fixture local, xem [lệnh smoke 8.8](docs/recommendation_offline_evaluation.md#release-smoke-doc-13-mục-88).

```bash
npm run test:meetup:random -- --runs 6 --seed 42 --min-members 2 --max-members 6
npm run test:meetup:random -- --mode google --runs 4 --seed 42
npm run test:meetup:random -- --mode mock-places --runs 4 --seed 42
npm run test:meetup:random -- --help
```

- `mock` là mặc định. Cả Places và Routes trả dữ liệu giả lập để kiểm tra luồng ứng dụng.
- `google` gọi cả hai API thật. `mock-places` chỉ gọi Routes thật để có thể kiểm tra độc lập khi Places lỗi. Hai chế độ này dùng `GOOGLE_MAPS_API_KEY` từ môi trường shell hoặc file `.env` của backend và có thể phát sinh phí Google.
- Giữ cùng seed, số lượt và khoảng số thành viên để tạo lại kịch bản đầu vào. ID, thời điểm chạy và dữ liệu từ Google có thể khác nhau.
- Xem `.tmp/meetup-smoke/seed-<seed>-<id>/index.json` để biết kết quả từng lượt. `scenarios.json` chứa đầu vào đã sinh. Trong từng thư mục meetup, `stages.json` ghi endpoint, HTTP status và trạng thái provider. Các file đánh số chứa nguyên body HTTP. Có thể chỉ định thư mục cha với `--output`.
- Script lưu lỗi và tiếp tục chạy các kịch bản còn lại. Exit code khác 0 nghĩa là có lượt chưa tới trạng thái `finished` hoặc môi trường test lỗi. Nếu tiến trình bị buộc tắt, dùng `docker compose -p <tên-project-đã-in> --profile test down --volumes` từ thư mục backend để dọn project test.

## Current structure

```text
src/
├── bounded-contexts/       # Added one vertical slice at a time
├── infrastructure/
│   ├── config/
│   ├── database/
│   └── redis/
├── presentation/http/
└── shared-kernel/domain/
```

Do not create empty bounded contexts in advance. Each context should arrive with a real use case, its ports/adapters, and tests.
