# Tài liệu tích hợp API cho Frontend

Nguồn chuẩn: 18 file controller, 20 controller class, 98 HTTP route decorators, DTO/validation, use case và exception filter hiện tại. Code được ưu tiên khi khác docs/Swagger.

## 1. Quy ước chung

- **Base path:** `/api/v1` (cấu hình `API_PREFIX`, mặc định `api/v1`).
- **Auth:** route ghi `Bearer user/admin` dùng header `Authorization: Bearer <accessToken>`. Không dùng cookie auth.
- **Request validation:** field thừa bị từ chối (`whitelist + forbidNonWhitelisted`); query được transform sang number khi DTO khai báo.
- **Validation error:** `400 { statusCode:400, code:'INVALID_INPUT', message:'Request validation failed', errors:[...] }`.
- **Domain error:** `{ statusCode:number, code:string, message:string, path:string }`.
- **Timestamp:** string ISO 8601; input thời điểm meetup/privacy phải có `Z` hoặc UTC offset.
- **Pagination:** response offset có `{items,total,offset,limit}`. Friends mặc định `offset=0,limit=20,max=50`; meetups mặc định `offset=0,limit=20,max=100`; chat cursor mặc định `limit=50,max=100`.
- **No-store:** response account, privacy, friend, meetup, recommendation, chat đều không nên cache lâu dài.
- **TypeScript:** tất cả type/interface được cung cấp tại [`fe-api-types.ts`](./fe-api-types.ts).

## 2. Authentication và profile

| STT | Nhóm | Tên                   | Method + Endpoint                  | Auth                     | Input                                                                                                                                                                                                      | Response                                                      | Error                                                              | Mục đích                               |
| --- | ---- | --------------------- | ---------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------- |
| 1   | Auth | Register              | `POST /api/v1/auth/register`       | Public; throttle 10/phút | **Body:**<br>`email`: string email, bắt buộc, max 255<br>`password`: string, bắt buộc, 8–128<br>`displayName`: string, bắt buộc, 1–100<br>`deviceName`: string, tùy chọn, 1–150<br>Type: `RegisterRequest` | `201`<br>`AuthResponse` gồm access/refresh token, TTL và user | `400 – INVALID_INPUT`<br>`409 – email đã tồn tại`                  | Tạo tài khoản và session đầu tiên      |
| 2   | Auth | Login                 | `POST /api/v1/auth/login`          | Public; throttle 10/phút | **Body:** `email`, `password`, `deviceName?`<br>Type: `LoginRequest`                                                                                                                                       | `200 AuthResponse`                                            | `401 – INVALID_CREDENTIALS`<br>`403 – ACCOUNT_LOCKED`              | Đăng nhập                              |
| 3   | Auth | Google OAuth start    | `GET /api/v1/auth/google`          | Public                   | Không input JSON                                                                                                                                                                                           | OAuth redirect                                                | `401 – Google OAuth thất bại`                                      | Bắt đầu OAuth; FE mở browser/deep link |
| 4   | Auth | Google OAuth callback | `GET /api/v1/auth/google/callback` | Public                   | Query do Google cung cấp                                                                                                                                                                                   | `200 AuthResponse`                                            | `401 – OAuth identity không hợp lệ`                                | Hoàn tất OAuth                         |
| 4a  | Auth | Native Google login | `POST /api/v1/auth/google/id-token` | Public; throttle 10/phút | `{ idToken, deviceName? }`; type `GoogleIdTokenLoginRequest` | `200 AuthResponse` | `401 invalid token/unverified email`; `403 ACCOUNT_LOCKED`; `503 Google client IDs missing` | BE verifies token/audience and issues normal session |
| 5   | Auth | Refresh token         | `POST /api/v1/auth/refresh`        | Public; throttle 30/phút | **Body:** `refreshToken`: string 1–4096<br>Type: `RefreshTokenRequest`                                                                                                                                     | `200 AuthResponse`                                            | `401 – INVALID_TOKEN`                                              | Rotate token; thay cả hai token local  |
| 6   | Auth | Logout                | `POST /api/v1/auth/logout`         | Public                   | **Body:** `refreshToken`<br>Type: `RefreshTokenRequest`                                                                                                                                                    | `204`                                                         | `401 – INVALID_TOKEN`                                              | Thu hồi session                        |
| 7   | Auth | Current user          | `GET /api/v1/auth/me`              | Bearer user              | —                                                                                                                                                                                                          | `200 UserProfileResponse`                                     | `401 – token invalid`<br>`403 – ACCOUNT_LOCKED`                    | Lấy profile caller                     |
| 8   | Auth | Update profile        | `PATCH /api/v1/auth/profile`       | Bearer user              | **Body:** `displayName?` 1–100; `avatarUrl?` max 1000 hoặc null; `preferences?`<br>Type: `UpdateProfileRequest`                                                                                            | `200 UserProfileResponse`                                     | `400 – INVALID_INPUT`<br>`404 – ACTIVITY_TAG_NOT_FOUND`            | Partial update profile                 |
| 9   | Auth | Update me alias       | `PATCH /api/v1/auth/me`            | Bearer user              | Giống STT 8                                                                                                                                                                                                | `200 UserProfileResponse`                                     | Giống STT 8                                                        | Alias; FE chỉ cần dùng một route       |
| 10  | Auth | Get preferences       | `GET /api/v1/auth/preferences`     | Bearer user              | —                                                                                                                                                                                                          | `200 UserPreferenceResponse`                                  | `401/403`                                                          | Prefill preference UI                  |
| 11  | Auth | Save preferences      | `PUT /api/v1/auth/preferences`     | Bearer user              | **Body:** `tags`: `{activityTagId?:number,tagCode?:string,level:'high'\|'normal'\|'avoid'}[]`<br>Type: `SaveUserPreferencesRequest`                                                                        | `200 UserPreferenceResponse`                                  | `400 – INVALID_PREFERENCE_LEVEL`<br>`404 – ACTIVITY_TAG_NOT_FOUND` | Replace profile preference             |
| 12  | Auth | Activity tags         | `GET /api/v1/auth/activity-tags`   | Public                   | —                                                                                                                                                                                                          | `200 ActivityTagResponse[]`                                   | —                                                                  | Danh mục tag, cache tối đa 300 giây    |

## 3. Privacy và location

| STT | Nhóm     | Tên                    | Method + Endpoint                                        | Auth        | Input                                                                                                                                                                                                       | Response                                | Error                                                             | Mục đích                                             |
| --- | -------- | ---------------------- | -------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| 13  | Privacy  | Get settings           | `GET /api/v1/auth/privacy`                               | Bearer user | —                                                                                                                                                                                                           | `200 PrivacySettingsResponse`           | `401/403/404`                                                     | Đọc privacy hiện tại                                 |
| 14  | Privacy  | Replace settings       | `PUT /api/v1/auth/privacy`                               | Bearer user | **Body:** `sharingMode`; `sharingExpiresAt:string\|null`; `useApproximateLocation:boolean`; `nearbyFeatureEnabled:boolean`; `selectedFriendIds:uuid[]` unique max 100<br>Type: `SavePrivacySettingsRequest` | `200 PrivacySettingsResponse`           | `400 – INVALID_INPUT`                                             | Replace toàn bộ configuration                        |
| 15  | Privacy  | Remove selected friend | `DELETE /api/v1/auth/privacy/selected-friends/:friendId` | Bearer user | **Params:** `friendId`: UUID<br>Type: `{friendId:UUID}`                                                                                                                                                     | `204`                                   | `400 – invalid UUID`                                              | Idempotent; có thể downgrade mode khi danh sách rỗng |
| 16  | Location | Publish location       | `POST /api/v1/locations`                                 | Bearer user | **Body:** `latitude` -90..90; `longitude` -180..180; `accuracy>=0`; `recordedAt`: ISO; `meetupId?`: UUID<br>Type: `PublishLocationRequest`                                                                  | `200 PublishLocationResponse`           | `400 – INVALID_LOCATION_SAMPLE`<br>`403 – LOCATION_ACCESS_DENIED` | Lưu latest location TTL 5 phút                       |
| 17  | Location | Get projected location | `GET /api/v1/locations/:ownerId`                         | Bearer user | **Params:** `ownerId`: UUID<br>**Query:** `scope?:friends\|meetup`; `meetupId?:UUID` bắt buộc khi meetup<br>Type: `LocationPermissionParams`                                                                | `200 ProjectedLocationResponse \| null` | `403 – LOCATION_ACCESS_DENIED`                                    | Trả exact/rounded theo privacy, không trả history    |
| 18  | Location | Check permission       | `GET /api/v1/locations/permissions/:ownerId`             | Bearer user | Params/query giống STT 17                                                                                                                                                                                   | `200 LocationPermissionResponse`        | `400 – invalid scope/UUID`<br>`403 – account locked`              | Pre-check UI; không tạo reusable grant               |

## 4. Friends và QR

| STT | Nhóm    | Tên                   | Method + Endpoint                                 | Auth               | Input                                                                                                                   | Response                                            | Error                                                                                                           | Mục đích                                          |
| --- | ------- | --------------------- | ------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 19  | Friends | Search users          | `GET /api/v1/friends/search`                      | Bearer user        | **Query:** `q` string 1–255; `offset?` 0..100000; `limit?` 1..50<br>Type: `SearchFriendsParams`                         | `200 FriendSearchResponse`                          | `400 – INVALID_INPUT`                                                                                           | Search active user + friendship state             |
| 20  | Friends | List friends          | `GET /api/v1/friends`                             | Bearer user        | **Query:** paging<br>Type: `FriendPageParams`                                                                           | `200 FriendshipListResponse`                        | `401/403`                                                                                                       | Accepted friends                                  |
| 21  | Friends | Pending requests      | `GET /api/v1/friends/requests`                    | Bearer user        | **Query:** `direction?:received\|sent`, paging<br>Type: `FriendRequestsParams`                                          | `200 FriendshipListResponse`                        | `400 – INVALID_INPUT`                                                                                           | Inbox/outbox request                              |
| 22  | Friends | Resolve stable QR     | `GET /api/v1/friends/qr-profiles/:publicHandle`   | Bearer user        | **Params:** opaque handle 43 chars                                                                                      | `200 PublicQrProfileResponse`                       | `404 – FRIEND_QR_NOT_FOUND`<br>`429 – FRIEND_QR_RATE_LIMITED`                                                   | Preview stable profile; không tự gửi request      |
| 23  | Friends | Resolve temporary QR  | `GET /api/v1/friends/qr-sessions/:token`          | Bearer user        | **Params:** opaque token 43 chars                                                                                       | `200 TemporaryQrProfileResponse`                    | `404/429`                                                                                                       | Preview session còn hạn                           |
| 24  | Friends | Revoke temporary QR   | `DELETE /api/v1/friends/qr-sessions/:sessionId`   | Bearer user/owner  | **Params:** sessionId UUID                                                                                              | `204`                                               | `404/429`                                                                                                       | Revoke session                                    |
| 25  | Friends | Create temporary QR   | `POST /api/v1/friends/qr-sessions`                | Bearer user        | —                                                                                                                       | `201 CreateFriendQrSessionResponse`                 | `429`                                                                                                           | Trả QR URL/token tạm, không log/lưu dài hạn ở FE  |
| 26  | Friends | Rotate public handle  | `POST /api/v1/friends/public-handle/rotate`       | Bearer user        | —                                                                                                                       | `200 PublicHandleResponse` (non-null)               | `429`                                                                                                           | Handle cũ bị vô hiệu                              |
| 27  | Friends | Get public handle     | `GET /api/v1/friends/public-handle`               | Bearer user        | —                                                                                                                       | `200 PublicHandleResponse`                          | `429`                                                                                                           | null = disabled/chưa tạo                          |
| 28  | Friends | Disable public handle | `DELETE /api/v1/friends/public-handle`            | Bearer user        | —                                                                                                                       | `204`                                               | `429`                                                                                                           | Tắt stable QR                                     |
| 29  | Friends | Send request          | `POST /api/v1/friends/requests` | Bearer user | Exactly one selector: `recipientId`, `recipientPublicHandle`, `qrSessionToken`; `SendFriendRequest` | `201 FriendshipResponse or QrFriendRequestResponse` | `400 SELF_FRIENDSHIP`; `404 FRIEND_USER_NOT_FOUND`; `409 FRIENDSHIP_ALREADY_EXISTS/FRIENDSHIP_RETRY_NOT_ALLOWED`; `429` | Same pending requester is idempotent; after rejection only rejecter may retry; after unfriend either side may retry |
| 30  | Friends | Accept request        | `POST /api/v1/friends/requests/:requestId/accept` | Bearer recipient   | **Params:** requestId UUID                                                                                              | `200 FriendshipResponse`                            | `403 – FRIENDSHIP_RESPONSE_FORBIDDEN`<br>`404 – FRIENDSHIP_NOT_FOUND`<br>`409 – FRIENDSHIP_NOT_PENDING`         | Accept                                            |
| 31  | Friends | Reject request        | `POST /api/v1/friends/requests/:requestId/reject` | Bearer recipient   | UUID path                                                                                                               | `200 FriendshipResponse`                            | Giống STT 30                                                                                                    | Reject                                            |
| 32  | Friends | Unfriend              | `DELETE /api/v1/friends/:friendshipId`            | Bearer participant | UUID path                                                                                                               | `204`                                               | `404 – FRIENDSHIP_NOT_FOUND`<br>`409 – FRIENDSHIP_NOT_ACCEPTED`                                                 | Chặn gửi direct mới; không xóa history            |

## 5. Meetups, preferences, vote và invite links

### Vòng thu thập preference

- Meetup detail và list trả `preferenceCollectionStatus` (`COLLECTING` hoặc `LOCKED`), `preferenceRound` (từ 1) và `activeRecommendationRunId` (nullable). Khi `LOCKED`, dùng GET run theo ID để phân biệt `RUNNING` và `COMPLETED`. Khi reconnect, tải lại meetup, rồi GET run nếu có ID. Event hoàn tất recommendation hiện có vẫn dùng được. Khi vòng khóa, mở lại hoặc phục hồi sau lỗi, outbox gửi `PreferenceCollectionChanged.v1` đến phòng cá nhân của invited/accepted. Event chỉ có metadata và `meetupId`. FE tải lại meetup khi nhận event, khi poll nhận `FAILED`, khi quay lại màn hình hoặc khi reconnect.
- Participant invited/accepted được chỉnh input trong `COLLECTING`. PUT tạo hoặc sửa preference/budget, kể cả xóa tag hay xóa budget, và suggest đều trả `409 PREFERENCE_COLLECTION_CLOSED` nếu vòng đã khóa. Khi mở vòng mới, draft từ vòng cũ còn trong Redis trả `409 PREFERENCE_DRAFT_STALE`; tạo draft mới từ input hiện tại. Chỉ confirmation AI đã commit gần nhất mới replay được. Retry gửi lại nguyên ID, revision và payload đã review. Response replay là kết quả lúc xác nhận, có thể cũ hơn các lần sửa thủ công. Dùng GET preference để lấy dữ liệu hiện tại. Với confirmation đã bị thay, xử lý 409 (`PREFERENCE_DRAFT_STALE`, `PREFERENCE_DRAFT_CONFLICT` hoặc `PREFERENCE_COLLECTION_CLOSED` khi khóa) bằng cách tải lại preference. Chỉ tạo draft khác khi người dùng muốn sửa và vòng đang mở. Organizer chỉ đọc preference/budget của chính mình. Budget omit giữ giá trị, `null` xóa, `0` lưu số 0.
- Organizer gửi POST recommendation kèm `Idempotency-Key` UUID. Lưu key và payload cho mỗi lần nhấn chạy, kể cả khi mất response. Retry cùng key/payload trả run đã tạo, với `200 RUNNING`, `COMPLETED` hoặc `FAILED`; polling bằng GET. Key cũ với payload khác trả `409 IDEMPOTENCY_KEY_REUSED`. Key khác khi vòng khóa bị từ chối. Nếu round hoặc membership đổi trong lúc chuẩn bị run, refresh meetup khi nhận `409 PREFERENCE_ROUND_MISMATCH` hoặc `RECOMMENDATION_STALE_CONTEXT` rồi thử lại. GET trả `FAILED` cùng `failureCode` khi đã recover. Sau 120 giây, GET RUNNING run, lần chạy tiếp theo hoặc reopen có thể recover. Sau khi meetup trở về `COLLECTING`, lần chạy mới dùng key mới.
- Reopen qua `POST /api/v1/meetups/:meetupId/preference-collection/reopen` với JSON `{"expectedRound":1}` lấy từ meetup đang khóa. `200` trả `meetupId`, `preferenceCollectionStatus`, `preferenceRound` và `activeRecommendationRunId`. Retry phải giữ nguyên expected round. Round thấp hơn hiện tại hoặc đang collecting trả trạng thái hiện tại mà không tăng round. Round tương lai trả `409 PREFERENCE_ROUND_MISMATCH`, RUNNING chưa hết hạn trả `409 RECOMMENDATION_RUN_IN_PROGRESS`, meetup đã chốt trả `409 MEETUP_NOT_EDITABLE`, người không có quyền organizer nhận `403 MEETUP_FORBIDDEN`.
- Chỉ hiển thị hành động vote/finalize cho run active `COMPLETED` cùng round và `CURRENT_CONTEXT`; backend kiểm tra lại. Run lịch sử vẫn GET được nhưng bị từ chối quyết định với `409 RECOMMENDATION_STALE_CONTEXT`. Nếu membership accepted hay schedule thay đổi, organizer mở vòng mới rồi chạy lại. Cập nhật profile sau snapshot không làm đổi kết quả của run đã khóa. GET preference cá nhân vẫn có thể hiển thị profile fallback mới, vì endpoint này phục vụ trình nhập liệu. Sau reopen, hiển thị lại input đã lưu và không yêu cầu xác nhận lại.
- Client cũ có thể bỏ qua field mới để đọc response. Cần cập nhật cách xử lý 409 sau khi vòng khóa và xử lý `200 RUNNING` khi retry. Run legacy có `preferenceRound: null`, không còn dùng để vote/finalize.

> **Privacy contract:** meetup detail và preference summary chỉ trả budget và preference của caller, kể cả khi caller là organizer. Trường cá nhân của các participant khác bị bỏ khỏi response; summary không còn `submittedCount`/`fallbackCount` vì có thể suy ra preference ở nhóm nhỏ. Đây là thay đổi response có thể ảnh hưởng client cũ; FE cần xử lý trường vắng mặt.

| STT | Nhóm        | Tên                      | Method + Endpoint                                                    | Auth                 | Input                                                                                                                                                                 | Response                                                              | Error                                                                                             | Mục đích                                                                                                                                                                                                                                                                                           |
| --- | ----------- | ------------------------ | -------------------------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 33 | Meetups | Create meetup | `POST /api/v1/meetups` | Bearer user | `CreateMeetupRequest`, gồm mode địa điểm và một cách chọn giờ | `201 MeetupDetailResponse` | `400 INVALID_INPUT` / `MEETUP_INVITEE_UNAVAILABLE`<br>`404 PLACE_NOT_FOUND`<br>`409 MEETUP_TIME_POLL_UNAVAILABLE`<br>`503 PLACE_LOOKUP_UNAVAILABLE` | Organizer tự accepted. Xem [API 33](#api-33--tạo-meetup). |
| 33a | Places | Search | `POST /api/v1/places/search` | Bearer user | `SearchPlacesRequest` | `200 SearchPlacesResponse` | `400 INVALID_INPUT`<br>`429`<br>`503 PLACE_LOOKUP_UNAVAILABLE` | Tìm trước khi có meetup ID. [Luồng DIRECT](#tự-chọn-địa-điểm-direct). |
| 33b | Places | Details | `GET /api/v1/places/:placeId` | Bearer user | Google place ID | `200 PlaceDetailsResponse` | `400 INVALID_INPUT`<br>`404 PLACE_NOT_FOUND`<br>`429`<br>`503 PLACE_LOOKUP_UNAVAILABLE` | Hiện chi tiết khi mở kết quả. [Luồng DIRECT](#tự-chọn-địa-điểm-direct). |
| 33c | Meetups | Change direct place | `PATCH /api/v1/meetups/:meetupId/selected-place` | Bearer organizer | `ChangeMeetupSelectedPlaceRequest` | `200 MeetupDetailResponse` | `403 MEETUP_FORBIDDEN`<br>`404 PLACE_NOT_FOUND` / `MEETUP_NOT_FOUND`<br>`409 MEETUP_PLACE_SELECTION_MODE_MISMATCH` / `MEETUP_NOT_EDITABLE`<br>`503 PLACE_LOOKUP_UNAVAILABLE` | Đổi nơi trước khi chốt. [Luồng DIRECT](#tự-chọn-địa-điểm-direct). |
| 33d | Meetups | Finalize direct | `POST /api/v1/meetups/:meetupId/finalize` | Bearer organizer | UUID path, body trống | `200 MeetupDetailResponse` | `403 MEETUP_FORBIDDEN`<br>`404 MEETUP_NOT_FOUND`<br>`409 MEETUP_SCHEDULE_REQUIRED` / `MEETUP_PLACE_SELECTION_MODE_MISMATCH` / `MEETUP_NOT_EDITABLE` | Retry trả trạng thái đã lưu. [Luồng DIRECT](#tự-chọn-địa-điểm-direct). |
| 34  | Meetups     | List meetups             | `GET /api/v1/meetups`                                                | Bearer user          | Query `offset?`, `limit?`<br>Type: `MeetupPageParams`                                                                                                                 | `200 MeetupListResponse`                                              | `401/403`                                                                                         | Invited/accepted/closed visible                                                                                                                                                                                                                                                                    |
| 35  | Meetups     | History                  | `GET /api/v1/meetups/history`                                        | Bearer user          | Paging                                                                                                                                                                | `200 MeetupHistoryListResponse`                                       | `401/403`                                                                                         | Finished meetup + selected snapshot                                                                                                                                                                                                                                                                |
| 36  | Meetups     | Detail                   | `GET /api/v1/meetups/:meetupId`                                      | Bearer visible actor | meetupId UUID                                                                                                                                                         | `200 MeetupDetailResponse`                                            | `404 – MEETUP_NOT_FOUND`                                                                          | Canonical state cho UI                                                                                                                                                                                                                                                                             |
| 37  | Meetups     | Update                   | `PATCH /api/v1/meetups/:meetupId`                                    | Bearer organizer     | UUID + partial `UpdateMeetupRequest`                                                                                                                                  | `200 MeetupDetailResponse`                                            | `403 – MEETUP_FORBIDDEN`<br>`409 – state/deadline conflict`                                       | Update trước finalization                                                                                                                                                                                                                                                                          |
| 38  | Meetups     | Invite participants      | `POST /api/v1/meetups/:meetupId/invitations`                         | Bearer organizer     | `{inviteeIds:UUID[]}`<br>Type: `InviteParticipantsRequest`                                                                                                            | `200 MeetupDetailResponse`                                            | `400 – MEETUP_INVITEE_UNAVAILABLE`<br>`403`                                                       | Invite/reinvite accepted friends                                                                                                                                                                                                                                                                   |
| 39  | Meetups     | Accept invitation        | `POST /api/v1/meetups/:meetupId/invitations/accept`                  | Bearer invitee       | UUID path                                                                                                                                                             | `200 MeetupDetailResponse`                                            | `404/409`                                                                                         | Accept                                                                                                                                                                                                                                                                                             |
| 40  | Meetups     | Reject invitation        | `POST /api/v1/meetups/:meetupId/invitations/reject`                  | Bearer invitee       | UUID path                                                                                                                                                             | `200 MeetupDetailResponse`                                            | `404/409`                                                                                         | Reject                                                                                                                                                                                                                                                                                             |
| 41  | Meetups     | Leave meetup             | `POST /api/v1/meetups/:meetupId/leave`                               | Bearer member        | UUID path                                                                                                                                                             | `200 MeetupDetailResponse`                                            | `403/409`                                                                                         | Leave; history chat chỉ tới leftAt                                                                                                                                                                                                                                                                 |
| 42  | Meetups     | Remove participant       | `DELETE /api/v1/meetups/:meetupId/participants/:userId`              | Bearer organizer     | Hai UUID path                                                                                                                                                         | `200 MeetupDetailResponse`                                            | `403 – MEETUP_FORBIDDEN`                                                                          | Remove member                                                                                                                                                                                                                                                                                      |
| 43  | Meetups     | Cancel                   | `POST /api/v1/meetups/:meetupId/cancel`                              | Bearer organizer     | UUID                                                                                                                                                                  | `200 MeetupDetailResponse`                                            | `403/409`                                                                                         | Cancel                                                                                                                                                                                                                                                                                             |
| 44  | Meetups     | Finish                   | `POST /api/v1/meetups/:meetupId/finish`                              | Bearer organizer     | UUID                                                                                                                                                                  | `200 MeetupDetailResponse`                                            | `409 – MEETUP_VOTING_OPEN/invalid state`                                                          | Finish selected meetup sau scheduled start                                                                                                                                                                                                                                                         |
| 45  | Preferences | Get my meetup preference | `GET /api/v1/meetups/:meetupId/preferences`                          | Bearer member        | UUID                                                                                                                                                                  | `200 MeetupMemberPreferenceResponse`                                  | `404/403`                                                                                         | Explicit hoặc profile fallback                                                                                                                                                                                                                                                                     |
| 46  | Preferences | Set meetup preference    | `PUT /api/v1/meetups/:meetupId/preferences`                          | Bearer member        | `{preferences:{activityTagId>=1,level}[],budgetVnd?:integer                                                                                                           | null,maxTravelSeconds?:integer                                        | null,aiSuggestionId?:UUID,aiSuggestionRevision?:integer}`<br>Type: `SetMeetupPreferencesRequest`  | `200 MeetupMemberPreferenceResponse`                                                                                                                                                                                                                                                               | `400/404/409/503` | Replace; empty tags = profile fallback; budget omitted = preserve, null = clear. AI ID/revision must be paired. Retry the same reviewed payload after timeout to replay the original response of the latest AI confirmation. A different payload with the same suggestion returns 409 |
| 47  | Preferences | Preference summary       | `GET /api/v1/meetups/:meetupId/preferences/summary`                  | Bearer member        | UUID                                                                                                                                                                  | `200 MeetupPreferenceSummaryResponse` with caller-only private fields | `403/404`                                                                                         | Pre-check trước recommendation                                                                                                                                                                                                                                                                     |
| 47a | Preferences | AI draft from text/audio | `POST /api/v1/meetups/:meetupId/preferences/suggest`                 | Bearer member        | `{message?,suggestionId?,revision?,skipBudget?,audioBase64?,audioMimeType?}`; body ≤4 MB, audio ≤2 MB/60 s                                                            | `200 SuggestMeetupPreferencesResponse` (schemaVersion 2)              | `400/403/404/409/429/503`                                                                         | Admission rate limit precedes reads; manual PUT remains available. Server session replaces conversation history. Display effectivePreferences; only proposal contains confirmation for explicit review then PUT. Details: [AI draft v2](../22_places_budget_ai_preferences.md#ai-preference-draft) |
| 48  | Vote        | Cast/change vote         | `PUT /api/v1/meetups/:meetupId/recommendation-runs/:runId/vote`      | Bearer accepted      | UUID params + `{recommendationPlaceId:UUID}`<br>Type: `CastMeetupVoteRequest`                                                                                         | `200 CastMeetupVoteResponse`                                          | `409 – RECOMMENDATION_STALE_CONTEXT/MEETUP_VOTING_CLOSED`<br>`400 – candidate ngoài run`          | Một vote mỗi member/run. Retry cùng candidate giữ nguyên vote                                                                                                                                                                                                                                      |
| 49  | Vote        | Finalize                 | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/finalize` | Bearer organizer     | `{recommendationPlaceId?:UUID}`<br>Type: `FinalizeMeetupRequest`                                                                                                      | `200 FinalizeMeetupResponse`                                          | `403 – MEETUP_FORBIDDEN`<br>`409 – stale/state`<br>`400 – không vote và không explicit selection` | Omit ID để dùng vote winner                                                                                                                                                                                                                                                                        |
| 50  | Invite link | Create link              | `POST /api/v1/meetups/:meetupId/invite-links`                        | Bearer organizer     | `{expiresAt:ISO,revokePrevious?:boolean}`<br>Type: `CreateMeetupInviteLinkRequest`                                                                                    | `201 MeetupInviteLinkResponse`                                        | `400 – MEETUP_INVITE_LINK_INVALID_EXPIRY`<br>`403`<br>`409`<br>`429`                              | Raw URL chỉ trả lúc tạo                                                                                                                                                                                                                                                                            |
| 51  | Invite link | Revoke link              | `DELETE /api/v1/meetups/:meetupId/invite-links/:linkId`              | Bearer organizer     | UUID params                                                                                                                                                           | `204`                                                                 | `403/404/429`                                                                                     | Revoke                                                                                                                                                                                                                                                                                             |
| 52  | Invite link | Preview                  | `GET /api/v1/meetup-invites/:token/preview`                          | Public               | opaque token path                                                                                                                                                     | `200 MeetupInvitePreviewResponse`                                     | `404/429`                                                                                         | `scheduledAt` nullable. Với `PENDING`, hiện **Đang chọn giờ**. Xem [BE-33](#be-33--preview-và-tham-gia-bằng-link). |
| 53  | Invite link | Accept                   | `POST /api/v1/meetup-invites/:token/accept`                          | Bearer user          | opaque token                                                                                                                                                          | `200 AcceptMeetupInviteResponse`                                      | `404/429`                                                                                         | Join bằng link                                                                                                                                                                                                                                                                                     |

### API 33 — Tạo meetup

Xem [Tự chọn địa điểm](#tự-chọn-địa-điểm-direct) cho request `DIRECT`. Các payload dưới đây dùng mode mặc định `RECOMMENDATION`.

`POST /api/v1/meetups` yêu cầu Bearer token của người dùng và trả `201 MeetupDetailResponse`. Organizer tự động ở trạng thái `accepted`.

| Cách tạo | Trường lịch gửi trong request | Response khi tạo thành công |
| --- | --- | --- |
| **Hẹn ngay một giờ** | Gửi `scheduledAt`. FE mới gửi thêm `preferenceDeadlineAt`. Client legacy có thể omit `preferenceDeadlineAt`. | `scheduledAt` là datetime. Khi request có hạn phản hồi, response có `preferenceDeadlineAt` và `preferenceDeadlinePassed`. |
| **Bình chọn giờ rảnh** | Gửi `timePoll.options` và `preferenceDeadlineAt`. Omit `scheduledAt`. | `scheduledAt: null`, `scheduleStatus: "PENDING"`, và `timePoll: { id, deadlineAt, options: [{ id, scheduledAt }] }`. Dùng ID do server cấp để tham chiếu lựa chọn. |

Cả hai gửi `title` (1–150 ký tự sau khi trim), `invitationDeadlineAt`, `searchRadiusM` (số nguyên 100–50.000), `placeType` (mã lowercase khớp `^[a-z][a-z0-9_]{0,99}$`) và ít nhất một `inviteeIds` UUID duy nhất. `description` tùy chọn, tối đa 1.000 ký tự. `voteDeadlineAt` là hạn vote **địa điểm**, tùy chọn và có thể gửi `null`.

**Ví dụ hẹn ngay một giờ**

```json
{
  "title": "Ăn tối thứ Bảy",
  "scheduledAt": "2026-12-12T19:30:00+07:00",
  "preferenceDeadlineAt": "2026-12-12T15:00:00+07:00",
  "invitationDeadlineAt": "2026-12-12T14:00:00+07:00",
  "searchRadiusM": 3000,
  "placeType": "restaurant",
  "inviteeIds": ["7a153fbc-dd7c-4a26-99ef-f3a507a71fcb"]
}
```

**Ví dụ bình chọn giờ rảnh**

```json
{
  "title": "Ăn tối thứ Bảy",
  "timePoll": {
    "options": ["2026-12-12T18:00:00+07:00", "2026-12-12T19:30:00+07:00"]
  },
  "preferenceDeadlineAt": "2026-12-11T12:00:00+07:00",
  "invitationDeadlineAt": "2026-12-12T14:00:00+07:00",
  "searchRadiusM": 3000,
  "placeType": "restaurant",
  "inviteeIds": ["7a153fbc-dd7c-4a26-99ef-f3a507a71fcb"]
}
```

- Gửi datetime ISO 8601 có `Z` hoặc UTC offset. Poll cần ít nhất hai lựa chọn tương lai khác nhau theo thời điểm tuyệt đối. `preferenceDeadlineAt` phải ở tương lai và sớm hơn giờ hẹn cố định hoặc lựa chọn sớm nhất. Trong poll, backend dùng một hạn để khởi tạo cả `timePoll.deadlineAt` và hạn preferences vòng đầu. Host có thể chốt và đóng cả hai trước hạn theo Mục 9.2. Cả hai nhánh yêu cầu hạn nhận thành viên còn ở tương lai. Với giờ cố định, hạn nhận thành viên và hạn vote địa điểm nếu có phải ở trước hoặc bằng giờ hẹn.
- `400 INVALID_INPUT` khi trộn hai nhánh, thiếu giờ/poll, thiếu hạn của nhánh poll hoặc dữ liệu sai. `400 MEETUP_INVITEE_UNAVAILABLE` khi invitee không đủ điều kiện. `409 MEETUP_TIME_POLL_UNAVAILABLE` khi nhánh tạo poll đang tắt. FE giữ dữ liệu form, báo poll chưa khả dụng và cho organizer chủ động chuyển sang **Hẹn ngay một giờ**.
- Tạo poll mặc định tắt qua `MEETUP_TIME_POLL_CREATION_ENABLED`. Migration schema riêng lẻ chưa phát hành khả năng tạo poll. FE triển khai đọc meetup pending trước khi bật khả năng gửi nhánh poll. Xem [API vote giờ, chốt giờ và đóng thu thập sớm](#mục-92--bình-chọn-giờ-chốt-giờ-và-đóng-preferences-sớm).

### Tự chọn địa điểm (DIRECT)

Chọn địa điểm và chọn giờ là hai lựa chọn riêng. Form **Tự chọn địa điểm** luôn khả dụng. Request cũ bỏ `placeSelectionMode` tiếp tục dùng `RECOMMENDATION`. Cờ tạo poll cũ vẫn áp dụng cho recommendation. `DIRECT` hỗ trợ cả giờ cố định và poll khi cờ này tắt.

1. **Tìm kiếm.** Gửi `POST /api/v1/places/search`. `query` được trim và dài 1–250 ký tự. `pageSize` mặc định 10, nhận 1–20. Nếu có `nextPageToken`, giữ nguyên `query` và `pageSize` khi gửi token vào `pageToken`. Danh sách rỗng vẫn trả 200. Lỗi 503 giữ nội dung form và cho thử lại.
2. **Xem chi tiết.** Gọi `GET /api/v1/places/:placeId` khi mở một kết quả. Hiện các trường có dữ liệu, gồm rating và số lượt đánh giá. Hiển thị attribution của Google và bên cung cấp theo yêu cầu. Nút **Mở Google Maps** mở `googleMapsUri` khi có.
3. **Chọn địa điểm này.** Giữ `provider` và `placeId` trên form. BE xác minh khi tạo hoặc đổi nơi. Nếu nhận `404 PLACE_NOT_FOUND`, giữ dữ liệu khác trên form để organizer chọn nơi khác.
4. **Mời và chốt giờ.** Sau khi tạo, meetup ở `inviting` và người có quyền xem đã thấy `selectedPlace`. Khách nhận lời, chat và vote giờ nếu có poll. Dùng API vote và chốt giờ hiện tại. Chốt giờ chỉ ghi `scheduledAt`. Với `DIRECT`, bỏ các trường dành cho sở thích, vote địa điểm và bộ lọc recommendation.
5. **Chốt meetup.** Organizer gọi API 33d khi có giờ chính thức. Sau khi chuyển sang `selected`, lời mời đang chờ không thể được nhận theo quy tắc hiện tại. Retry trả trạng thái đã lưu. Chỉ đổi nơi trước khi chốt. `placeType` và `searchRadiusM` là `null` nên các truy vấn lọc theo `placeType` không trả meetup `DIRECT`. Các thao tác preferences, AI, run, vote địa điểm và chốt theo run trả `409 MEETUP_PLACE_SELECTION_MODE_MISMATCH` trên `DIRECT`.
6. **Hoàn tất và lịch sử.** Dùng API 44 sau giờ bắt đầu. Detail và history trả định danh nơi gặp. FE tải Place Details khi cần tên, địa chỉ hoặc rating. Khi tải chi tiết lỗi, vẫn giữ meetup và có thể mở Google Maps theo định danh.

**Tìm kiếm và xem chi tiết**

```json
{"query":"cà phê Hồ Con Rùa","pageSize":10}
```

```json
{"places":[{"placeId":"example-place","displayName":"Cà phê A","formattedAddress":"Quận 3, TP. Hồ Chí Minh"}],"nextPageToken":null}
```

Ví dụ response từ `GET /api/v1/places/example-place` khi có rating và URL.

```json
{"placeId":"example-place","displayName":"Cà phê A","rating":4.4,"userRatingCount":320,"googleMapsUri":"https://www.google.com/maps/search/?api=1&query=Ca%20phe%20A&query_place_id=example-place"}
```

**Tạo với giờ cố định**

```json
{
  "title": "Gặp bạn",
  "placeSelectionMode": "DIRECT",
  "selectedPlace": {"provider": "GOOGLE_PLACES", "placeId": "example-place"},
  "inviteeIds": ["fc327420-7e63-4c9c-a994-12297dd4d749"],
  "invitationDeadlineAt": "2027-03-02T17:00:00+07:00",
  "scheduledAt": "2027-03-02T19:30:00+07:00"
}
```

**Tạo với bình chọn giờ**

```json
{
  "title": "Gặp bạn",
  "placeSelectionMode": "DIRECT",
  "selectedPlace": {"provider": "GOOGLE_PLACES", "placeId": "example-place"},
  "inviteeIds": ["fc327420-7e63-4c9c-a994-12297dd4d749"],
  "invitationDeadlineAt": "2027-03-02T17:00:00+07:00",
  "timePoll": {
    "options": ["2027-03-02T19:30:00+07:00", "2027-03-02T20:00:00+07:00"],
    "deadlineAt": "2027-03-02T18:00:00+07:00"
  }
}
```

Trích response 201 với giờ cố định.

```json
{"status":"inviting","placeSelectionMode":"DIRECT","scheduledAt":"2027-03-02T12:30:00.000Z","selectedPlace":{"provider":"GOOGLE_PLACES","placeId":"example-place"},"chosenRunId":null,"chosenRecommendationPlaceId":null,"searchRadiusM":null,"placeType":null}
```

Với poll, response 201 có `scheduledAt: null`, `scheduleStatus: "PENDING"` và `timePoll` chứa ID các lựa chọn và `deadlineAt`. Response `DIRECT` bỏ trường `preferenceDeadlineAt`.

**Đổi nơi, chốt và lịch sử**

Gửi `PATCH /api/v1/meetups/:meetupId/selected-place` với body bên dưới. Response 200 là detail với `selectedPlace` mới.

```json
{"provider":"GOOGLE_PLACES","placeId":"another-place"}
```

Gửi `POST /api/v1/meetups/:meetupId/finalize` với body trống. Response 200 có `status: "selected"`, `chosenAt`, `chosenById` và `selectedPlace`. Hai ID liên quan đến run là `null`.

Sau khi hoàn tất, `GET /api/v1/meetups/history?offset=0&limit=20` trả trang theo quyền thành viên. Ví dụ một item `DIRECT`.

```json
{"items":[{"meetupId":"5dd7645e-58df-4f46-9517-8fcfcc30b986","title":"Gặp bạn","description":null,"placeType":null,"placeSelectionMode":"DIRECT","scheduledAt":"2027-03-02T12:30:00.000Z","finishedAt":"2027-03-02T14:00:00.000Z","selectedPlace":{"provider":"GOOGLE_PLACES","placeId":"another-place"}}],"total":1,"offset":0,"limit":20}
```


### BE-33 — Preview và tham gia bằng link

Preview công khai `GET /api/v1/meetup-invites/:token/preview` (STT 52) trả `title`, `scheduledAt` và `expiresAt`. Khi có giờ chính thức, FE format datetime. Nếu nhận `scheduledAt: null` và `scheduleStatus: "PENDING"`, hiện **Đang chọn giờ** và giữ nút tham gia theo điều kiện của link. Ví dụ:

```json
{
  "title": "Ăn tối thứ Bảy",
  "scheduledAt": null,
  "scheduleStatus": "PENDING",
  "expiresAt": "2026-12-12T13:00:00+07:00"
}
```

Preview chuyển sang giờ chính thức sau khi host chốt theo hạn hoặc chốt và đóng sớm. Preview chỉ dùng cho thông tin công khai. Sau khi người dùng đăng nhập và `POST /api/v1/meetup-invites/:token/accept` (STT 53) trả `meetupId`, mở chi tiết meetup bằng Bearer token để lấy poll và trạng thái hiện tại. Accept link không gửi phiếu giờ hoặc lưu preferences. Nếu link hết hạn, bị thu hồi hoặc hết hạn nhận thành viên, xử lý `404` theo luồng link hiện có.

### Catalog sở thích

- Tải `GET /api/v1/auth/activity-tags` khi mở form và làm mới sau khi cập nhật backend hoặc hết cache public 300 giây. API trả tag active và chỉ trả tag con nếu cha active. Dựng tối đa hai tầng bằng `parentActivityTagId`, dùng ID cho nhập tay và review AI. Mở nhóm cha chỉ để điều hướng. Người dùng có thể chọn nhiều cha/con, mỗi ID một lần và có level riêng.
- AI và PUT dùng cùng catalog của Auth. Nếu catalog đổi và backend trả `PREFERENCE_DRAFT_STALE`, tải lại catalog/preference rồi tạo draft mới khi còn COLLECTING. Exact replay của lần xác nhận AI gần nhất tiếp tục dùng payload cũ.
- PUT nhận `maxTravelSeconds?: number | null` dạng số nguyên 1–10.800 giây. Omit giữ, null xóa. Khi xóa, PUT trả null, GET sau đó có thể omit. Vòng LOCKED trả `409 PREFERENCE_COLLECTION_CLOSED` cho lần ghi mới. Chỉ actor đọc ngưỡng của mình. Ngưỡng được đo shadow khi bật config E1b, ranking trả về tiếp tục dùng baseline về thời gian di chuyển.

#### Budget cá nhân trong E2

Tiếp tục dùng `budgetVnd` trong form preference và AI review. Omit để giữ, gửi `null` để xóa hoặc số nguyên VNĐ (gồm `0`) để lưu. Chỉ hiển thị budget của người đang đăng nhập từ GET preference hoặc projection actor-only, kể cả khi người xem là organizer. Vòng LOCKED chặn cập nhật mới và retry receipt tiếp tục theo contract hiện có.

Backend tự đánh giá mọi ứng viên trong shadow. Địa điểm thiếu bằng chứng chi phí theo người vẫn đủ điều kiện theo các quy tắc hiện hành. FE tiếp tục dùng recommendation response hiện có cho hiển thị và vote. API không có trường cảnh báo giá trong giai đoạn shadow.

#### Review ngưỡng do AI đề xuất

`POST .../preferences/suggest` vẫn dùng `schemaVersion: 2`. Hai trường additive `maxTravelSeconds` và `travelLimitAction` có thể vắng khi nói chuyện với backend cũ. `maxTravelSeconds` là giá trị hiệu lực đang hiển thị trong draft, kể cả khi action là `keep`. FE dùng `confirmation` khi `readyToConfirm=true` và gửi nguyên mảng preferences, AI ID và revision. Cho participant sửa giây hoặc xóa trước PUT.

| Thao tác khi review   | `confirmation.maxTravelSeconds` |
| --------------------- | ------------------------------- |
| Giữ ngưỡng đã lưu     | Bỏ trường                       |
| Đặt 30 phút một chiều | `1800`                          |
| Xóa ngưỡng            | `null`                          |

`clarification: travel_limit` yêu cầu làm rõ một mức tối đa một chiều. Có thể tiếp tục bằng text/audio hoặc nhập thủ công. Một lượt chỉ sửa category hoặc ngân sách giữ đề xuất ngưỡng đang review. Chỉ hiển thị confirmation khi server trả proposal. Khi vòng khóa, PUT mới trả `409 PREFERENCE_COLLECTION_CLOSED`. Nếu draft stale sau reopen, tạo draft mới. Retry confirmation đã commit dùng đúng payload đã review, bao gồm giá trị, `null` hoặc omit như lần đầu.

#### Phương tiện cá nhân và review AI

Màn hình preference cho chọn **Xe máy** (`TWO_WHEELER`), **Ô tô** (`DRIVE`) hoặc **Chưa chọn**. Dùng cùng PUT `/meetups/:meetupId/preferences`. Omit `travelMode` giữ giá trị đã lưu, gửi `null` để xóa. Khi chưa chọn hoặc xóa, engine dùng xe máy để tính ETA. GET có thể bỏ trường khi chưa khai báo. Phương tiện chỉ hiển thị cho chính người đó, kể cả khi organizer xem meetup. Khi vòng đã khóa, thao tác ghi mới nhận lỗi `PREFERENCE_COLLECTION_CLOSED`.

AI Suggest trả `travelMode` đang review và `travelModeAction`. Giữ lựa chọn qua các lượt chỉ sửa category hoặc budget. Confirm `keep` bằng cách omit, `set` gửi enum, `clear` gửi null. Có thể sửa đề xuất trước PUT. Nếu response bị mất, gửi lại đúng body cùng ID/revision để replay. Ví dụ payload đã review với xe ô tô:

```json
{
  "preferences": [{ "activityTagId": 2, "level": "high" }],
  "travelMode": "DRIVE",
  "aiSuggestionId": "11111111-1111-4111-8111-111111111111",
  "aiSuggestionRevision": 2
}
```

#### Hai cách tạo recommendation run

| Request                                                        | Nhóm lấy từ đâu                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Omit `categoryMode`, gửi `filters.categories`                  | Nhóm organizer yêu cầu. Mã legacy gồm `restaurant`, `cafe`, `movie_theater`, `park`, `bar`.       |
| `categoryMode: "group_preferences"`, omit `filters.categories` | Snapshot preference của các participant accepted. Organizer có trọng số như các participant khác. |

Ví dụ legacy: `{"topK":3,"filters":{"categories":["restaurant"],"openingFilter":"ANY","radiusMeters":1000}}`.

Ví dụ theo nhóm: `{"topK":3,"categoryMode":"group_preferences","filters":{"openingFilter":"ANY","radiusMeters":1000}}`.

Cả hai dùng taxonomy hiện hành sau bước chọn nhóm. Legacy tiếp tục tìm trong các nhóm đã gửi. Ứng viên loại khác hoặc không xác định có thể bị loại dù xuất hiện trong kết quả query, vì vậy kết quả mới có thể khác. Gửi cả mode và categories trả `400 INVALID_RECOMMENDATION_REQUEST`. Group mode luôn khả dụng; FE không cần cờ taxonomy. Gửi lại cùng key và payload khi retry run cũ. Dùng key mới cho request có thay đổi. `providerMappingVersion` cho biết mapping lúc tạo run. Trong môi trường còn gọi backend cũ, giữ xử lý `409 CATEGORY_MODE_UNAVAILABLE` theo contract của backend đó.

#### E3 pilot — Tìm quanh tâm nhóm và tự mở rộng

Shape request giữ nguyên. Deployment mặc định dùng bán kính cố định quanh medoid. Với policy adaptive, organizer vẫn gửi một `filters.radiusMeters`, lúc này là bán kính **bắt đầu** quanh tâm nhóm backend tính. UI pilot ghi rõ có thể tăng 1 km mỗi lần, tối đa hai lần, khi chưa có lựa chọn đi được. FE chỉ POST một lần. Retry cùng key/payload và poll bằng GET như hiện có.

Response run từ policy tâm trung bình có `searchRadius.searchPolicyVersion` và `searchRadius.initialSearchRadiusMeters`. `COMPLETED` thêm `effectiveSearchRadiusMeters` và `radiusExpansionCount` trong cùng object. RUNNING/FAILED bỏ các field của bước thành công. Run cũ và medoid bỏ cả `searchRadius`. Ví dụ trong run adaptive hoàn tất: `{"searchRadius":{"searchPolicyVersion":"average-radius-v1","initialSearchRadiusMeters":2000,"effectiveSearchRadiusMeters":3000,"radiusExpansionCount":1}}`. Khi bán kính tăng, hiển thị “Đã mở rộng vùng tìm từ 2 km lên 3 km”. FE bỏ qua nếu field vắng. Tránh giả định policy được bật từ request.

Dưới `topK` vẫn thành công khi có ứng viên đi được. Dùng `RESULT_COUNT_BELOW_REQUESTED_K` và chính danh sách `results`. Một kết quả vẫn vote được theo trạng thái run và deadline. Chốt cần organizer gọi finalize. Phân biệt `NO_ELIGIBLE_CANDIDATES`, `NO_ROUTABLE_CANDIDATES` (422) với `PLACE_SEARCH_UNAVAILABLE`, `ROUTE_MATRIX_UNAVAILABLE` (503), kể cả khi provider hết tài nguyên hoặc deadline. [Roadmap E3](../13_implementation_plan.md#85-e3--tâm-nhóm-và-tự-mở-rộng-bán-kính)

#### E4 pilot — Thông tin địa điểm

Group fit và daylight ở shadow và chưa có trường FE. Parking theo loại phương tiện chưa có warning public. Cách gửi lựa chọn thời tiết và hiển thị cảnh báo nằm ở [API 55 và 56](#api-55-và-56--chính-sách-thời-tiết).

#### Release 8.8 — Cách đọc ETA trên kết quả

Hiển thị ETA dưới dạng “Thời gian di chuyển ước tính”. Engine tính theo phương tiện hiệu lực tại lúc chạy, chưa dự báo theo giờ participant sẽ khởi hành. Nhãn giờ hẹn vẫn lấy từ `scheduledAt`.

Với bản bàn giao `medoid-fixed`, FE mô tả bán kính là cố định. Nếu API trả metadata mở rộng của một run pilot đã lưu, hiển thị theo chính metadata đó. Weather warning cũng đọc từ từng kết quả. Khi AI Suggest tắt ở môi trường triển khai, tiếp tục dùng trình nhập thủ công. Nếu mất response, retry nguyên key và payload hoặc GET run đã biết. Chỉ cho vote khi run có hiệu lực và trong hạn. Một kết quả vẫn cho vote và cần organizer chốt tường minh.

#### Mục 9.1 — Dữ liệu lịch và hạn preferences theo vòng

Xem [API 33](#api-33--tạo-meetup) cho payload tạo và [BE-33](#be-33--preview-và-tham-gia-bằng-link) cho luồng mở link.

Response pending có `scheduledAt: null`, `scheduleStatus: "PENDING"`. Detail có thêm `timePoll` theo contract Mục 9.2. List và preview dùng trạng thái lịch; preview công khai không trả poll options, participant hay preferences. Khi có hạn, response meetup có `preferenceDeadlineAt` và `preferenceDeadlinePassed`. Ví dụ `preferenceCollectionStatus: "COLLECTING"` cùng `preferenceDeadlinePassed: true` nghĩa là đã hết quyền sửa dù chưa có run.

Khi có poll, FE có thể hiển thị hai phần trên cùng màn hình và giữ trạng thái lưu riêng:

- **Bình chọn giờ**. Người dùng tự chọn hoặc bỏ chọn một hay nhiều lựa chọn từ poll. Dùng luồng vote giờ của Mục 9.2. Phần này không có AI Suggest.
- **Sở thích**. Người dùng nhập tay hoặc chọn **Dùng AI gợi ý** nếu khả dụng. Gọi `POST /api/v1/meetups/:meetupId/preferences/suggest` để tạo bản nháp. Sau khi xem và sửa, xác nhận bằng `PUT /api/v1/meetups/:meetupId/preferences`. Phần này xử lý tag/mức độ, budget cá nhân, ngưỡng di chuyển và phương tiện. Câu như “Mình rảnh 19:30, thích ăn pizza” chỉ có thể tạo đề xuất sở thích. Để vote 19:30, người dùng tự chọn khung giờ đó trong phần **Bình chọn giờ**.

Sau hạn hoặc khi host đã đóng sớm, sở thích chuyển chỉ đọc. Hiển thị riêng trạng thái **Đã khóa sở thích** khi run đã bắt đầu và khôi phục trạng thái từ API khi reconnect.

Ở 9.1, PUT và AI Suggest/confirmation mới sau hạn trả `409 PREFERENCE_DEADLINE_PASSED`. Retry đúng payload đã commit vẫn replay. Run mới bị từ chối với `409 MEETUP_SCHEDULE_REQUIRED` nếu chưa có giờ chính thức, hoặc `409 PREFERENCE_COLLECTION_OPEN` nếu còn hạn preferences. Khi mở vòng mới có hạn qua route reopen hiện có, gửi `expectedRound` cùng `preferenceDeadlineAt` mới. Client legacy chưa có hạn tiếp tục dùng luồng cũ.

#### Mục 9.2 — Bình chọn giờ, chốt giờ và đóng preferences sớm

Meetup [DIRECT](#tự-chọn-địa-điểm-direct) dùng cùng API vote và chốt giờ với deadline từ `timePoll.deadlineAt`. Đóng preferences sớm chỉ áp dụng cho recommendation.

**Tách hai khu vực trên FE**, kể cả khi đặt trên cùng màn hình chi tiết. Mỗi khu vực có nút lưu, validation, loading, lỗi và retry riêng:

1. **Bình chọn giờ** dùng checkbox và gửi mảng ID của poll. Thành viên thao tác trực tiếp. Ẩn khu vực này nếu meetup không có poll.
2. **Chọn preferences** hỗ trợ nhập tay hoặc **Dùng AI gợi ý** khi khả dụng. Người dùng review, sửa và xác nhận bản nháp bằng API preferences hiện có. Nội dung AI nhắc đến giờ vẫn chỉ tạo đề xuất sở thích.

| Hành động | HTTP và body | Response |
| --- | --- | --- |
| Lưu phiếu giờ của tôi | `PUT /api/v1/meetups/:meetupId/time-poll/votes/me` với `{ "optionIds": ["<option-1>", "<option-2>"] }` | `200 { optionIds }`. Gửi `[]` để bỏ toàn bộ. |
| Host chốt giờ sau hạn poll | `POST /api/v1/meetups/:meetupId/time-poll/finalize` với `{ "optionId": "<option-1>" }` | `200 MeetupDetailResponse` có `scheduledAt` chính thức và poll lịch sử, ví dụ `timePoll: { status: "FINALIZED", chosenOptionId, closedAt, ... }`. |
| Host chốt giờ và đóng cả hai phần khi poll còn mở | `POST /api/v1/meetups/:meetupId/preference-collection/close-early` với `{ "expectedRound": 1, "optionId": "<option-1>", "voteDeadlineAt": null }` | `200 ClosePreferenceCollectionEarlyResponse` gồm trạng thái vòng, `preferenceClosedAt`, `scheduledAt`, `chosenOptionId` và `timePollClosedAt`. |
| Host đóng preferences khi đã có giờ chính thức | Cùng route `close-early` với `{ "expectedRound": 1 }` | `200 ClosePreferenceCollectionEarlyResponse` có trạng thái vòng và `preferenceClosedAt` khi đóng sớm. |

Ví dụ response rút gọn khi chốt poll sớm. `COLLECTING` là trạng thái khóa của recommendation. `preferenceClosedAt` cho biết quyền gửi và sửa đã đóng.

```json
{
  "meetupId": "52c57f9c-c01d-4221-982e-01a1e3ad238a",
  "preferenceRound": 1,
  "preferenceCollectionStatus": "COLLECTING",
  "activeRecommendationRunId": null,
  "preferenceDeadlineAt": "2026-12-11T05:00:00.000Z",
  "preferenceClosedAt": "2026-12-11T04:00:00.000Z",
  "scheduledAt": "2026-12-12T12:30:00.000Z",
  "chosenOptionId": "ac849852-9633-4c38-a1ef-810253d6de50",
  "timePollClosedAt": "2026-12-11T04:00:00.000Z"
}
```

- **Vote giờ** yêu cầu caller `accepted`. Deadline dùng giờ server. `409 MEETUP_TIME_POLL_CLOSED` nghĩa là phiếu đã đóng. Nếu mất response, GET chi tiết và dùng `timePoll.myOptionIds` để đối chiếu, kể cả khi đã quá hạn. Host có `voteCount` trên từng option khi GET detail. Số đếm chỉ gồm thành viên đang `accepted`. Hệ thống giữ các phiếu cũ và sẽ tính lại nếu thành viên quay lại với cùng ID participant. Thành viên chỉ xem lựa chọn của chính mình. Response từ mutation meetup khác có thể omit dữ liệu phiếu. Khi đó FE giữ dữ liệu vừa đọc hoặc tải lại GET detail.
- **Poll detail** có `OPEN`, `AWAITING_FINALIZATION`, `FINALIZED`, `EXPIRED` hoặc `CLOSED`. Khi finalized, đọc `chosenOptionId` và `closedAt`. **Chốt giờ** chỉ hiển thị cho host khi đang chờ chốt, với những lựa chọn còn ở tương lai. Preview công khai BE-33 giữ dữ liệu tối thiểu và hiện giờ chính thức sau khi chốt.
- **Chốt giờ** có thể gửi thêm `invitationDeadlineAt` và `voteDeadlineAt` nếu có `409 MEETUP_TIME_DEADLINE_CONFLICT`. Omit giữ giá trị. `voteDeadlineAt: null` xóa hạn vote địa điểm. Hạn mới gửi phải còn ở tương lai và không muộn hơn giờ chọn. Retry cùng body trả quyết định đã lưu. Nếu nhận `MEETUP_TIME_POLL_FINALIZED`, tải lại detail để xem quyết định hiện hành. Với `MEETUP_TIME_POLL_EXPIRED` hay `MEETUP_TIME_OPTION_EXPIRED`, tải lại poll và hiển thị lựa chọn còn hợp lệ nếu có.
- **Đóng sớm khi poll còn mở** yêu cầu host chọn giờ và xác nhận cả hai phần chuyển sang chỉ đọc. `optionId` bắt buộc. Hai hạn còn lại có cùng quy tắc omit/null và kiểm tra xung đột như `finalize`. Tại hoặc sau deadline poll, lần đóng mới trả `409 MEETUP_TIME_POLL_DEADLINE_PASSED`. Tải lại detail và chuyển sang **Chốt giờ** nếu còn lựa chọn hợp lệ. Retry đúng payload đã commit vẫn trả quyết định ngay cả sau deadline, miễn còn đúng vòng. Nếu đổi lựa chọn hoặc các hạn đã gửi, `409 MEETUP_TIME_POLL_FINALIZED` yêu cầu đọc lại detail. Sau thành công, poll detail là `FINALIZED` và `closedAt` giữ mốc thực tế.
- **Đóng sớm khi đã có giờ** chỉ gửi `expectedRound` và xác nhận tác động đến sở thích. Nếu hạn sở thích vừa qua, response có thể trả vòng hiện tại và omit `preferenceClosedAt`. Cả hai nhánh dùng `expectedRound` từ GET. `409 PREFERENCE_ROUND_MISMATCH` yêu cầu tải lại detail để tránh thao tác trên vòng mới. Khi đóng sớm, AI Suggest và ghi mới trả `PREFERENCE_COLLECTION_CLOSED_EARLY` nếu vòng chưa bị run khóa. Exact retry của receipt AI đã commit vẫn đọc lại kết quả đã lưu. Sau khi mất response hoặc reconnect, dùng GET detail để khôi phục giờ chính thức, poll và trạng thái vòng.
- **Tìm địa điểm** là thao tác riêng sau khi đã có giờ chính thức và hết hạn hoặc đã đóng preferences sớm. Client legacy thiếu hạn tiếp tục dùng hành vi cũ. Sau một run lỗi, `COLLECTING` vẫn có thể kèm `preferenceClosedAt` hoặc `preferenceDeadlinePassed: true`. Host có thể retry tạo run hoặc reopen với hạn mới để cho sửa. Khi reconnect, lấy detail mới và dùng API GET run nếu có `activeRecommendationRunId`. Chốt giờ và đóng sớm chỉ lưu trạng thái.

[Prototype và nội dung xác nhận](../24_meetup_scheduling_fe_design.md#lịch-hẹn-và-gợi-ý-địa-điểm) · [Roadmap 9.2](../13_implementation_plan.md#92-bình-chọn-giờ-và-host-chốt-giờ)

#### Mục 9.3 — Đổi giờ, cập nhật gợi ý và Tạo mới

Meetup detail trả `scheduleRevision`, `collectionCycle` và `preferenceRound`. Đọc lại detail khi mở màn hình, sau mất response hoặc trước khi tiếp tục trên màn hình cũ.

| Thao tác host | UI dự kiến |
| --- | --- |
| **Lưu giờ** rồi **Cập nhật gợi ý** | `PATCH …/schedule` với `scheduledAt`, `expectedScheduleRevision` và hạn cần chỉnh nếu có. Hiện giờ mới sau lưu. Gọi `POST …/recommendation-runs` với `refresh: true` và ba trường kỳ vọng khi input đã đóng. |
| **Tạo mới** | Nút dành cho organizer ở phần gợi ý. Form trống nhận 2–10 lựa chọn. Gọi `POST …/start-new` với header `Idempotency-Key` (UUID v4), body `options`, `preferenceDeadlineAt` và `expectedScheduleRevision`. Response 200 trả `meetupId`, `timePollId`, `collectionCycle`, `preferenceDeadlineAt`. Reload detail để hiện **Đang chọn giờ** và hai khu vực lưu riêng. |
| **Tìm địa điểm** sau đợt mới | Bật khi đã chốt giờ và cửa sổ sở thích đóng. Gọi cùng `POST …/recommendation-runs` với các field kỳ vọng của đợt mới. |

`PATCH …/schedule` giữ deadline khi omit, xóa hạn vote địa điểm khi gửi `voteDeadlineAt: null`. Ví dụ `{"scheduledAt":"2027-02-10T21:00:00+07:00","expectedScheduleRevision":1,"voteDeadlineAt":null}`. Khi conflict deadline, giữ form để host chỉnh lại. Khi mở đợt, `MEETUP_TIME_POLL_UNAVAILABLE` báo nhánh tạo poll đang tắt. `RECOMMENDATION_RUN_IN_PROGRESS` yêu cầu chờ run và đọc lại. Retry lưu giờ cùng giờ và deadline đã áp dụng không đổi revision.

Ví dụ **Tạo mới** với header `Idempotency-Key` là UUID v4. Hạn và hai lựa chọn phải là các thời điểm tương lai theo giờ server.

```json
{
  "expectedScheduleRevision": 1,
  "options": ["2027-02-10T20:00:00+07:00", "2027-02-10T21:00:00+07:00"],
  "preferenceDeadlineAt": "2027-02-10T16:00:00+07:00"
}
```

Ví dụ **Cập nhật gợi ý** với giờ đã lưu và sở thích đã đóng. Khi **Tìm địa điểm** sau đợt mới, giữ ba giá trị kỳ vọng theo detail và omit `refresh`.

```json
{
  "refresh": true,
  "expectedScheduleRevision": 2,
  "expectedCollectionCycle": 1,
  "expectedPreferenceRound": 1,
  "topK": 3,
  "filters": { "categories": ["cafe"], "openingFilter": "OPEN_AT_SCHEDULED_TIME", "weatherPolicy": "FILTER_OUTDOOR", "radiusMeters": 3000 }
}
```

Sau **Tạo mới**, vote giờ và `finalize` gửi `expectedCollectionCycle`. `close-early` gửi thêm `expectedCollectionCycle` bên cạnh `expectedRound`. PUT sở thích và AI Suggest/confirm gửi `expectedCollectionCycle` và `expectedPreferenceRound`. Dùng dữ liệu hiện tại từ GET detail. Cả nhánh `refresh: true` và tạo run trên đợt mới cần `expectedScheduleRevision`, `expectedCollectionCycle` và `expectedPreferenceRound`.

Giữ cùng key và body khi retry mở đợt hoặc tạo run. Mở đợt replay trả đúng đợt đã tạo, sau đó FE lấy detail hiện hành để tránh mở nhầm màn hình lịch sử. `IDEMPOTENCY_KEY_REUSED` báo body đã đổi. Với `MEETUP_SCHEDULE_REVISION_MISMATCH`, `MEETUP_COLLECTION_CYCLE_MISMATCH` hay `PREFERENCE_ROUND_MISMATCH`, tải lại detail trước khi xác nhận một thao tác mới. Chỉ bật vote/chốt quán cho run `COMPLETED` và `CURRENT_CONTEXT`. Deep link cũ vẫn đọc run lịch sử. [Kế hoạch 9.3](../13_implementation_plan.md#93-lưu-giờ-mới-cập-nhật-gợi-ý-và-bắt-đầu-lại)

#### Mục 9.4 — Kiểm tra tích hợp Android

Dùng đúng route `POST /api/v1/meetups/:meetupId/start-new`. Đọc meetup detail qua API dù luồng tạo poll đang tắt, vì cờ chỉ chặn thao tác mở poll mới. Meetup đã `PENDING` vẫn có thể vào qua link hợp lệ, vote và chốt theo hạn. Client cũ dùng nhánh giờ cố định và có thể omit hạn sở thích. Kiểm tra UI hai tài khoản theo [ma trận nghiệm thu Android](../24_meetup_scheduling_fe_design.md#ma-trận-nghiệm-thu-android-94).

## 6. Recommendations và favorites

| STT | Nhóm             | Tên                | Method + Endpoint                                                           | Auth                        | Input                                                                                                                                                                                         | Response                                 | Error                                                                                                                                                                              | Mục đích                                                                                                      |
| --- | ---------------- | ------------------ | --------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 54  | Recommendation   | Candidate search   | `POST /api/v1/meetups/:meetupId/recommendations/candidates`                 | Bearer organizer active     | meetupId UUID; không body                                                                                                                                                                     | `200 CandidateSearchResponse`            | `400 – RECOMMENDATION_INSUFFICIENT_LOCATIONS`<br>`403`<br>`503 – PLACE_SEARCH_UNAVAILABLE`                                                                                         | Candidate-only search quanh center server                                                                     |
| 55  | Recommendation | Create run | `POST /api/v1/meetups/:meetupId/recommendation-runs` | Bearer organizer | `Idempotency-Key` hoặc `requestId` trong body<br>`CreateRecommendationRunRequest` gồm `topK` 1–5, opening filter, bán kính 1–10.000 m, legacy categories 1–3 hoặc group mode, và `filters.weatherPolicy?` | `200 RecommendationRunResponse` | `400 INVALID_INPUT` / `INVALID_RECOMMENDATION_REQUEST`<br>`409 IDEMPOTENCY_KEY_REUSED` / `PREFERENCE_COLLECTION_CLOSED`<br>`422 NO_ELIGIBLE_CANDIDATES` / `NO_ROUTABLE_CANDIDATES`<br>`503` khi provider không khả dụng | Tạo hoặc refresh run. Xem [chính sách thời tiết](#api-55-và-56--chính-sách-thời-tiết). |
| 55a | Preference round | Reopen             | `POST /api/v1/meetups/:meetupId/preference-collection/reopen`               | Bearer organizer            | `ReopenPreferenceCollectionRequest`                                                                                                                                                           | `200 ReopenPreferenceCollectionResponse` | `403 – MEETUP_FORBIDDEN`<br>`409 – RECOMMENDATION_RUN_IN_PROGRESS/PREFERENCE_ROUND_MISMATCH/MEETUP_NOT_EDITABLE`                                                                   | Gửi lại cùng expected round khi retry                                                                         |
| 56  | Recommendation   | Get run            | `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId`                  | Bearer accepted             | UUID params                                                                                                                                                                                   | `200 RecommendationRunResponse`          | `403 – RECOMMENDATION_RUN_FORBIDDEN`<br>`404 – RECOMMENDATION_RUN_NOT_FOUND`                                                                                                       | Viewer-aware snapshot; check contextStatus                                                                    |
| 57  | Recommendation   | Record impression  | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/impressions`     | Bearer accepted             | `RecordRecommendationImpressionRequest`                                                                                                                                                       | `200 RecommendationEventReceiptResponse` | `404 – candidate/run`<br>`409 – RECOMMENDATION_EVENT_ID_REUSED`                                                                                                                    | Gửi khi card thực sự render                                                                                   |
| 58  | Recommendation   | Record feedback    | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/feedback-events` | Bearer accepted             | `RecordRecommendationFeedbackRequest`                                                                                                                                                         | `200 RecommendationEventReceiptResponse` | `409 – RECOMMENDATION_NOT_SHOWN/EVENT_ID_REUSED`                                                                                                                                   | Navigation/other post-display event; vote/finalize/favorite đã tự link server-side                            |
| 59  | Recommendation   | Replay audit       | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/replay`          | Bearer accepted             | UUID params                                                                                                                                                                                   | `200 ReplayRecommendationRunResponse`    | `403/404`<br>`409 – version/snapshot mismatch`                                                                                                                                     | Recompute từ snapshot; providerCalls=0                                                                        |
| 60  | Recommendation   | Get AI explanation | `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId/ai-explanations`  | Bearer accepted participant | UUID params                                                                                                                                                                                   | `200 AiExplanationListResponse`          | `403 – RECOMMENDATION_RUN_FORBIDDEN`<br>`404 – RECOMMENDATION_RUN_NOT_FOUND`                                                                                                       | Trả wording từ Gemini khi bật và hợp lệ; mọi lỗi/provider disabled trả deterministic fallback, không đổi rank |
| 61  | Favorite         | List favorites     | `GET /api/v1/favorites/places`                                              | Bearer user                 | —                                                                                                                                                                                             | `200 FavoritePlaceResponse[]`            | `401/403`                                                                                                                                                                          | Favorite của caller                                                                                           |
| 62  | Favorite         | Add favorite       | `POST /api/v1/favorites/places`                                             | Bearer user                 | `{placeId:string 1..300}`<br>Type: `AddFavoritePlaceRequest`                                                                                                                                  | `201 FavoritePlaceResponse`              | `404 – RECOMMENDATION_CANDIDATE_NOT_FOUND`                                                                                                                                         | Duplicate idempotent                                                                                          |
| 63  | Favorite         | Remove favorite    | `DELETE /api/v1/favorites/places/:placeId`                                  | Bearer user                 | URL-encoded placeId 1..300                                                                                                                                                                    | `204`                                    | `400 – invalid length`                                                                                                                                                             | Idempotent remove                                                                                             |

Nếu run active báo `STALE_CONTEXT`, organizer reopen trước rồi tạo run mới với idempotency key mới. Các thay đổi schedule và membership accepted có thể làm stale. Profile sau snapshot chỉ áp dụng cho lần chạy sau. Vote/finalize trên run stale trả 409.

Privacy: `memberEtas` có thể hiển thị cho mọi accepted participant; `viewerFeature` chỉ thuộc caller. Không hiển thị/suy luận preference hoặc utility của người khác.

### API 55 và 56 — Chính sách thời tiết

Organizer có thể gửi `filters.weatherPolicy` khi tạo hoặc refresh run, với cả nhóm địa điểm chọn tay và `group_preferences`. Bỏ trường để dùng `WARN_ONLY` cho run mới. Gửi `null` hoặc giá trị ngoài enum trả `400 INVALID_INPUT`.

| `filters.weatherPolicy` | Hành vi của BE |
| --- | --- |
| `OFF` | Bỏ qua dự báo thời tiết. |
| `WARN_ONLY` (mặc định) | Giữ danh sách và thứ tự gợi ý. Có thể cảnh báo trên thẻ địa điểm ngoài trời khi xác suất mưa từ 60% trở lên. |
| `FILTER_OUTDOOR` | Loại địa điểm ngoài trời trước khi tính ETA nếu dự báo hợp lệ vượt ngưỡng của BE. Khi thiếu dự báo, giữ địa điểm đó. [Quy tắc lọc của BE](../12_meetup_group_recommendation_engine.md#bước-6--weather-enrichment-và-policy) |

Ví dụ body tạo run theo sở thích nhóm với lọc ngoài trời.

```json
{
  "categoryMode": "group_preferences",
  "topK": 3,
  "filters": {
    "openingFilter": "OPEN_AT_SCHEDULED_TIME",
    "weatherPolicy": "FILTER_OUTDOOR",
    "radiusMeters": 3000
  }
}
```

Gửi `Idempotency-Key` cho thao tác tạo run. Khi retry, giữ nguyên key và payload, kể cả việc có gửi `weatherPolicy` hay để mặc định. Nếu organizer đổi lựa chọn, dùng key mới. Dùng cùng key với policy khác trả `409 IDEMPOTENCY_KEY_REUSED`.

Khi đọc response từ POST hoặc GET run:

- Dùng `weatherPolicyRequested` để hiện lựa chọn đã lưu và `weatherPolicyEffective` để hiện chính sách đã áp dụng. Run lịch sử trả policy theo snapshot của chính run đó.
- Nếu có `warnings[]` chứa `WEATHER_FILTER_RELAXED`, requested vẫn là `FILTER_OUTDOOR` và effective là `WARN_ONLY`. BE đã khôi phục danh sách trước lọc. FE hiển thị và cho vote theo `results` của run.
- Nếu `warnings` chứa `WEATHER_DATA_UNAVAILABLE`, có thể hiện thông báo “Chưa có đủ dữ liệu dự báo quanh giờ hẹn”. Trên từng thẻ, chỉ hiện “Có khả năng mưa quanh giờ hẹn” khi `results[].weatherWarning.code` là `POSSIBLE_RAIN`. `forecastWindow.startsAt` và `endsAt` là ISO date-time.

## 7. Chat, notifications, admin và system

### Push lịch và chat (9.5)

| `data.type` | Trường điều hướng | Khi người dùng bấm |
| --- | --- | --- |
| `meetup.time_confirmed`, `meetup.schedule_changed`, `meetup.reminder` | `meetupId`, `notificationId` | Mở chi tiết meetup rồi gọi `GET /api/v1/meetups/:meetupId`. |
| `meetup.cancelled`, `meetup.finalized` | `meetupId`; kiểu chốt có thêm `placeId` theo contract cũ | Mở chi tiết và đọc trạng thái hiện tại. |
| `chat.meetup_message` | `meetupId`, `conversationId`, `messageId`, `notificationId` | Mở chat meetup và tải `GET /api/v1/meetups/:meetupId/chat/messages`. |
| `chat.direct_message` | `peerId`, `conversationId`, `messageId`, `notificationId` | Mở chat với người gửi và tải `GET /api/v1/chats/direct/:peerId/messages`. |

Push chỉ báo có hoạt động mới. Khi mở từ thông báo cũ hoặc sau reconnect, dùng quyền và trạng thái trong response HTTP hiện tại. Nếu session hết hạn, khôi phục đăng nhập trước khi tải. Nếu mất quyền hoặc tài nguyên đã biến mất, hiển thị trạng thái phù hợp và dừng điều hướng sâu.

Foreground đang xem đúng chat có thể để Socket cập nhật hoặc đồng bộ history và bỏ banner lặp. Background/cold start chuyển theo các ID trong bảng. Dùng `messageId` làm khóa hợp nhất tin và tránh hiển thị trùng khi Socket, push và history cùng về. Dùng `notificationId` để chống lặp thông báo mới khi được cung cấp. Socket vẫn có event cho thiết bị khác của người gửi. Push chat meetup gửi cho thành viên đang `accepted` đủ quyền trừ người gửi; push trực tiếp chỉ gửi người nhận đủ quyền. [Contract push và điều kiện phát hành](../outbox_event/notifications_api.md#outbox-và-fcm)

| STT | Nhóm          | Tên             | Method + Endpoint                                     | Auth                           | Input                                                                                                                              | Response                                        | Error                                                                                | Mục đích                                        |
| --- | ------------- | --------------- | ----------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------- |
| 64  | Meetup chat   | List messages   | `GET /api/v1/meetups/:meetupId/chat/messages`         | Bearer member/former           | **Query:** `before?` ISO và `beforeId?` UUID phải đi cùng; `limit?`1..100<br>Type: `ChatMessagePageParams`                         | `200 MeetupChatMessageResponse[]`               | `400 – INVALID_INPUT`<br>`403 – CHAT_FORBIDDEN`                                      | Late member xem full history; former tới leftAt |
| 65  | Meetup chat   | Send message    | `POST /api/v1/meetups/:meetupId/chat/messages`        | Bearer accepted, active meetup | **multipart:** clientMessageId UUID bắt buộc; text? max2000; files? max5, 10MiB/file, 25MiB/tổng<br>Type: `SendChatMessageRequest` | `201 MeetupChatMessageResponse`                 | `400 – INVALID_INPUT/file signature`<br>`403 – CHAT_FORBIDDEN`                       | Retry cùng clientMessageId không duplicate      |
| 66  | Direct chat   | List messages   | `GET /api/v1/chats/direct/:peerId/messages`           | Bearer participant             | Cursor query như STT64                                                                                                             | `200 DirectChatMessageResponse[]`               | `403 – DIRECT_CHAT_FORBIDDEN` nếu chưa từng có conversation và không accepted friend | History cũ vẫn đọc sau unfriend/block           |
| 67  | Direct chat   | Send message    | `POST /api/v1/chats/direct/:peerId/messages`          | Bearer accepted friend         | multipart như STT65                                                                                                                | `201 DirectChatMessageResponse`                 | `400`<br>`403 – DIRECT_CHAT_FORBIDDEN`                                               | Conversation tạo ở tin hợp lệ đầu tiên          |
| 68  | Notifications | Register device | `POST /api/v1/notifications/devices`                  | Bearer user                    | `{token:string 20..4096,platform:'android'\|'ios'}`<br>Type: `RegisterDeviceTokenRequest`                                          | `201 DeviceTokenMutationResponse`               | `400 – INVALID_INPUT`                                                                | Đăng ký FCM/APNs token                          |
| 69  | Notifications | Update device   | `PUT /api/v1/notifications/devices/:deviceTokenId`    | Bearer owner                   | UUID + body như STT68                                                                                                              | `200 DeviceTokenMutationResponse`               | `403/404 – device access error`                                                      | Rotate token/platform                           |
| 70  | Notifications | Revoke device   | `DELETE /api/v1/notifications/devices/:deviceTokenId` | Bearer owner                   | UUID                                                                                                                               | `204`                                           | `403/404`                                                                            | Logout/revoke device                            |
| 71  | Admin | Lock account | `POST /api/v1/admin/accounts/:accountId/lock` | Bearer admin | `{ reason?: string, publicMessage?: string }` | `200 AdminAccountLockResponse` | `403 admin required`; `404 ACCOUNT_NOT_FOUND`; `409 ADMIN_SELF_LOCK` | Private `reason` is never exposed; `publicMessage` may appear as `details.publicReason` on `ACCOUNT_LOCKED` |
| 72  | Admin         | Unlock account  | `DELETE /api/v1/admin/accounts/:accountId/lock`       | Bearer admin                   | accountId UUID                                                                                                                     | `200 AdminAccountLockResponse`                  | `403/404`                                                                            | Mở khóa                                         |
| 73  | System        | Liveness        | `GET /api/v1/health`                                  | Public                         | —                                                                                                                                  | `200 HealthResponse`                            | —                                                                                    | Process đang chạy                               |
| 74  | System        | Readiness       | `GET /api/v1/health/ready`                            | Public                         | —                                                                                                                                  | `200 ReadyResponse` hoặc `503 NotReadyResponse` | `503 – PostgreSQL/Redis/outbox worker unavailable`                                   | Quyết định instance nhận traffic                |

Chat attachment response chứa `downloadUrl` signed có hạn và `expiresAt`; FE không persist URL. Outbox/realtime không chứa text/file metadata, vì vậy phải fetch REST resource sau event.

#### Mục 9.6–9.9 — Rời meetup, Khoảnh khắc, newsfeed và video

Tất cả API dưới đây dùng `Authorization: Bearer <accessToken>` với tài khoản user và trả `Cache-Control: no-store`. TypeScript contracts nằm trong [`fe-api-types.ts`](./fe-api-types.ts). Backend contract chi tiết: [`25_moments_backend_contract.md`](../25_moments_backend_contract.md).

##### 9.6 — Rời meetup sau khi đã chốt địa điểm

`POST /api/v1/meetups/:meetupId/leave` trả `200 MeetupDetailResponse`. Thành viên `accepted` có thể rời ở trạng thái `inviting`, `choosing` hoặc `selected`; organizer không thể tự rời và meetup đã đóng không nhận lệnh rời mới. Gửi lại lệnh sau khi đã rời là an toàn, kể cả meetup đã đóng; response vẫn là detail hiện tại. Địa điểm và snapshot recommendation không đổi.

Sau commit, `MeetupMemberChanged.v1` được gửi vào user room của organizer và người rời, với `membershipStatus: "left"`. FE nên refetch `GET /api/v1/meetups/:meetupId` để cập nhật danh sách và số người; không tự giảm số người lặp lại khi nhận event trùng. App dừng gửi location theo meetup và xóa marker meetup khỏi màn hình. Server từ chối publish mới và lọc người rời khỏi location fanout trên cả kết nối cũ lẫn mới. Chia sẻ vị trí theo quyền bạn bè là luồng độc lập. Reminder worker lấy lại danh sách `accepted` ngay trước khi gửi nên loại người đã rời. Invite link cũ không cho tài khoản `left` tham gia lại. Quyền chat/historic chat tiếp tục theo contract hiện hành của chat.

##### 9.7–9.8 — Album meetup và newsfeed bạn bè

Xem [chỉnh sửa, ẩn và hiện lại bài](#chỉnh-sửa-ẩn-và-hiện-lại-bài) và [bình luận, phản hồi và tim](#bình-luận-phản-hồi-và-tim) để biết quyền, mã lỗi và ví dụ request/response.

| Method | Endpoint | Contract |
| --- | --- | --- |
| `GET` | `/api/v1/meetups/:meetupId/moments?cursor=&limit=20` | Album phân trang; cần membership `accepted`, gồm meetup `selected` hoặc `finished`. Tác giả thấy bài ẩn của mình. |
| `POST` | `/api/v1/meetups/:meetupId/moments` | Multipart `clientRequestId` (UUID, bắt buộc), `content?` (tối đa 2000), `audience?` (`members` mặc định hoặc `friends`), lặp field `files` cho từng tệp (đúng tên `files`, không phải `files[]`). |
| `GET` | `/api/v1/moments/feed?cursor=&limit=20` | Bài `friends` của bạn bè hiện còn accepted. |
| `GET` | `/api/v1/moments/:postId` | Chi tiết link trực tiếp, áp dụng cùng quyền như album/feed. |
| `PUT` | `/api/v1/moments/:postId/audience` | Body `{ "audience": "members" }` hoặc `friends` trong trường `audience`. Chỉ tác giả đang là thành viên accepted đổi được. |
| `PUT` | `/api/v1/moments/:postId/status` | Body `{ "status": "hidden" }` hoặc `published` trong trường `status`. Chỉ tác giả đang accepted đổi được. |
| `PATCH` | `/api/v1/moments/:postId` | Body `{ "content": "..." }`; có thể gửi chuỗi rỗng nếu bài vẫn còn attachment. |
| `POST` | `/api/v1/moments/:postId/attachments` | Multipart lặp field `files`; tác giả thêm ảnh/video vào bài hiện có. |
| `DELETE` | `/api/v1/moments/:postId/attachments/:attachmentId` | Tác giả xóa một attachment; bài cần còn nội dung hoặc media khác. |
| `DELETE` | `/api/v1/moments/:postId` | Tác giả xóa mềm bài; media được đưa vào hàng cleanup có retry. |
| `PUT` / `DELETE` | `/api/v1/moments/:postId/like` | Like/unlike idempotent; response là `MomentPostResponse` đã cập nhật. |
| `GET` / `POST` | `/api/v1/moments/:postId/comments` | Comment phân trang hoặc tạo comment 1–1000 ký tự. |
| `PATCH` | `/api/v1/moments/comments/:commentId` | Tác giả comment sửa nội dung của mình. |
| `POST` | `/api/v1/moments/comments/:commentId/replies` | Tạo reply một cấp; response có `parentCommentId`. |
| `PUT` / `DELETE` | `/api/v1/moments/comments/:commentId/like` | Like/unlike comment idempotent. |
| `DELETE` | `/api/v1/moments/comments/:commentId` | Commenter hoặc tác giả bài được xóa comment. |

Bài mặc định chỉ dành cho thành viên meetup. Feed bạn bè chỉ cấp quyền nếu friendship hiện vẫn accepted; block/unfriend làm mất quyền ở feed, detail, comment, like và media. Bài trong feed không trả `meetupId` hay chi tiết meetup; quyền xem album vẫn kiểm tra riêng. Người ngoài, người chỉ được mời, người đã rời hoặc bị loại không được đọc album hay xin media URL. Backend hiện không có API báo cáo bài/comment.

###### Chỉnh sửa, ẩn và hiện lại bài

Với các thao tác chỉnh sửa, tác giả phải còn là thành viên `accepted`. Tất cả endpoint Moments yêu cầu Bearer access token. Thành công trả `MomentPostResponse`, gồm `status`, `audience` và danh sách `attachments` hiện tại.

| Thao tác | Request | HTTP |
| --- | --- | --- |
| Sửa chữ | `PATCH /api/v1/moments/:postId` với `{"content":"Ảnh buổi gặp"}`. Gửi `{"content":""}` nếu bài còn tệp. | `200` |
| Thêm tệp | `POST /api/v1/moments/:postId/attachments`, multipart với hai phần cùng tên `files`, ví dụ `group.jpg` và `clip.mp4`. Kiểm tra video theo mục 9.9. | `201` |
| Xóa tệp | `DELETE /api/v1/moments/:postId/attachments/:attachmentId`. Dùng `attachments[].id`, giữ lại nội dung chữ hoặc ít nhất một tệp. | `200` |
| Ẩn bài | `PUT /api/v1/moments/:postId/status` với `{"status":"hidden"}`. | `200` |
| Hiện lại | Gọi cùng endpoint với `{"status":"published"}`. | `200` |

Sau khi ẩn, tải lại album bằng `GET /api/v1/meetups/:meetupId/moments`. Bài của chính người dùng vẫn có `status: "hidden"`. Hiện nhãn **Đã ẩn**, cho mở chi tiết và bấm **Hiện lại**. Album của người khác và feed chỉ trả bài đã xuất bản. Detail và media URL của bài ẩn chỉ dành cho tác giả còn đủ quyền. Đổi `status` giữ nguyên `audience`.

Có thể gửi lại cùng trạng thái đích. Nếu mất response khi thêm tệp, tải lại bài để đối chiếu `attachments` trước khi gửi lại vì endpoint thêm tệp không có khóa idempotency.

###### Bình luận, phản hồi và tim

Danh sách và các thao tác tương tác yêu cầu bài đang `published` và người gọi có quyền xem bài. Quan hệ bạn bè được kiểm tra với **tác giả bài viết**. Chỉ tác giả bình luận được sửa. Tác giả bài hoặc tác giả bình luận được xóa bình luận.

| Thao tác | Request | HTTP và response |
| --- | --- | --- |
| Bình luận | `POST /api/v1/moments/:postId/comments` với `{"content":"Ảnh đẹp!"}`. | `201` và `MomentCommentResponse` |
| Phản hồi | `POST /api/v1/moments/comments/:commentId/replies` với `{"content":"Cảm ơn bạn!"}`. ID phải là bình luận cấp đầu còn hoạt động. | `201` và `MomentCommentResponse` có `parentCommentId` |
| Sửa | `PATCH /api/v1/moments/comments/:commentId` với `{"content":"Mình cập nhật nội dung"}`. | `200` và bình luận đã cập nhật |
| Xóa | `DELETE /api/v1/moments/comments/:commentId`, không gửi body. | `200` và `{"deleted":true}` |
| Tim hoặc bỏ tim | `PUT` hoặc `DELETE /api/v1/moments/comments/:commentId/like`, không gửi body. | `200`, ví dụ `{"commentId":"00000000-0000-4000-8000-000000000003","likeCount":1,"likedByMe":true}` khi tim |

Lỗi `403 MOMENT_FORBIDDEN` dùng khi người gọi xem được tài nguyên nhưng thiếu quyền sửa hoặc xóa. `404 MOMENT_NOT_FOUND` dùng cho tài nguyên không tồn tại, không xem được hoặc bình luận đã bị xóa khi gọi thao tác ghi. Dữ liệu sai có thể trả `400 INVALID_INPUT` ở DTO hoặc `400 MOMENT_INPUT_INVALID` ở nghiệp vụ, ví dụ reply vào một reply. Khi bị `404` sau thao tác đồng thời, tải lại bài hoặc danh sách bình luận để đồng bộ. Tim và bỏ tim có thể retry với cùng method khi bình luận còn hoạt động. POST tạo bình luận và reply có thể tạo thêm bản ghi nếu gửi lại sau khi mất response.

Trang ví dụ cho `GET /api/v1/moments/:postId/comments?limit=1` khi bình luận cha đã bị xóa và reply nằm ở trang khác.

```json
{
  "items": [
    {
      "id": "00000000-0000-4000-8000-000000000003",
      "postId": "00000000-0000-4000-8000-000000000001",
      "parentCommentId": "00000000-0000-4000-8000-000000000002",
      "authorId": "00000000-0000-4000-8000-000000000004",
      "author": { "id": "00000000-0000-4000-8000-000000000004", "displayName": "An", "avatarUrl": null },
      "content": "Cảm ơn bạn!",
      "createdAt": "2026-12-17T08:01:00.000Z",
      "isDeleted": false,
      "likeCount": 0,
      "likedByMe": false
    }
  ],
  "parentPlaceholders": [
    {
      "id": "00000000-0000-4000-8000-000000000002",
      "postId": "00000000-0000-4000-8000-000000000001",
      "parentCommentId": null,
      "authorId": null,
      "author": null,
      "content": null,
      "createdAt": "2026-12-17T08:00:00.000Z",
      "isDeleted": true,
      "likeCount": 0,
      "likedByMe": false
    }
  ],
  "nextCursor": null
}
```

Dùng `nextCursor` cho trang kế tiếp nếu còn giá trị. Hợp nhất `items` và `parentPlaceholders` theo `id`, gắn reply bằng `parentCommentId`. Mảng `parentPlaceholders` chỉ bổ sung cha đã xóa còn thiếu trên trang và không chiếm hạn mức trang. Khi `isDeleted: true`, hiển thị **Bình luận đã bị xóa** và ẩn các thao tác. Bình luận con còn hoạt động vẫn sử dụng các quyền bình thường. `commentCount` đếm bình luận và reply đang hoạt động.

Khi nhận realtime `moment:comment-created` hoặc push `moment.comment` / `moment.comment_reply`, dùng `postId` để mở bài, tải bình luận và định vị bằng `commentId`. Bình luận cấp đầu báo cho tác giả bài, reply báo cho tác giả bình luận cha. Người dùng không nhận thông báo cho tương tác của chính mình.

##### 9.9 — Video trong Khoảnh khắc

Đọc `GET /api/v1/moments/capabilities` trước khi hiển thị chọn video. `videoEnabled` mặc định `false`; video chỉ hoạt động khi deployment bật `MOMENTS_VIDEO_ENABLED=true`. Video dùng cùng endpoint tạo Moment ở trên, không upload qua endpoint ảnh dùng chung `/api/v1/media/uploads`.

Giới hạn: tối đa 5 tệp/bài; JPEG/PNG/WebP tối đa 10 MiB mỗi ảnh; MP4/WebM tối đa 20 MiB mỗi video và 60 giây; tổng tối đa 50 MiB. Backend kiểm tra MIME, đuôi và chữ ký file. Tệp được gửi theo thứ tự FE muốn hiển thị. Upload và tạo poster xử lý đồng bộ; bài chỉ xuất hiện khi tất cả tệp sẵn sàng. Không có API polling trạng thái upload/processing. FE hiển thị tiến độ upload local; nếu mất response, retry nguyên body và cùng `clientRequestId`. Retry của bài đã commit trả lại bài cũ; dùng lại ID với nội dung khác nhận `409`.

Attachment chỉ trả metadata và không lộ storage key/provider URL. Dùng `GET /api/v1/moments/attachments/:attachmentId/url` để lấy URL phát/tải có hạn 5 phút (`MomentMediaUrlResponse`); xin URL mới khi hết hạn. Poster video lấy từ `GET /api/v1/moments/attachments/:attachmentId/thumbnail`, response là JPEG bytes. Hai endpoint kiểm tra lại quyền hiện tại mỗi lần gọi. Khi video tắt hoặc upload video lỗi, bài chữ/ảnh vẫn dùng các endpoint Moments bình thường. API throttler giới hạn tạo Moment 5 request/60 giây.

`400` thường là file/type/limit không hợp lệ hoặc video đang tắt; `403` là thiếu quyền album/đăng; `404` dùng cho bài/media không tồn tại hoặc không còn quyền xem; `409` là `clientRequestId` đã dùng cho nội dung khác; `503` là storage/thumbnail tạm thời không khả dụng. Nếu upload lỗi giữa chừng, không có bài dở dang và backend đưa các tệp đã upload vào cleanup retry.

**Giới hạn bàn giao:** backend API và rollback flag đã có; Android demo phát video trong album/feed, retry qua lỗi mạng và kiểm tra UI vẫn là exit gate FE/device, chưa thể xác nhận chỉ từ repo backend. Khi video vẫn tắt, bài chữ và ảnh tiếp tục hoạt động.

## 8. Socket.IO realtime

- Namespace: `/realtime`.
- Handshake auth: `auth: { token: accessToken }` hoặc `Authorization: Bearer ...`.
- Kết nối thành công tự join room cá nhân. `meetup:join` chỉ accepted member.

| STT | Event                                                                                     | Hướng                     | Payload                                                 | Ack/Error                                                                      | Type                                         |
| --- | ----------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------- |
| R1  | `presence:heartbeat`                                                                      | client → server           | Không payload                                           | `{ok:true}`                                                                    | `PresenceHeartbeatAck`                       |
| R2  | `meetup:join`                                                                             | client → server           | `{meetupId:UUID}`                                       | `{meetupId,joined:true}` hoặc WS `{code:'FORBIDDEN'\|'INVALID_EVENT_PAYLOAD'}` | `MeetupJoinMessage`, `MeetupJoinAck`         |
| R3  | `location:update`                                                                         | client → server           | `LocationUpdateMessage`                                 | `{accepted:true}`                                                              | `LocationUpdateMessage`, `LocationUpdateAck` |
| R4  | `location:updated`                                                                        | server → client           | `{ownerId,meetupId,location:ProjectedLocationResponse}` | —                                                                              | `LocationUpdatedPayload`                     |
| R5  | `meetup:chat-message`                                                                     | server → user room        | `MeetupChatMessageCreatedV1` reference-only             | —                                                                              | `MeetupChatMessageCreatedV1`                 |
| R6  | `direct:chat-message`                                                                     | server → user room        | `DirectChatMessageCreatedV1` reference-only             | —                                                                              | `DirectChatMessageCreatedV1`                 |
| R7  | Integration event name (`MeetupCreated.v1`, `VoteUpdated.v1`, `MeetupFinalized.v1`, `MeetupFinalized.v2`, v.v.) | server → user/meetup room | Union `IntegrationEvent`                                | —                                                                              | `IntegrationEvent`                           |

Sau event, FE refetch endpoint canonical; event không phải full UI model.

Meetup `DIRECT` phát realtime `MeetupFinalized.v2`. Khi nhận event hoặc push `meetup.finalized`, FE mở lại detail theo `meetupId` để lấy giờ và `selectedPlace`. Push của `DIRECT` bỏ `placeId`. Recommendation tiếp tục dùng event `MeetupFinalized.v1` và push hiện có.

## 9. Swagger/OpenAPI đối chiếu

Không có `swagger.json`, `openapi.json` hoặc YAML được commit trong repo. `SwaggerModule` chỉ tạo document khi app boot và `SWAGGER_ENABLED=true`; trong phiên tạo tài liệu này không export runtime JSON. Do đó chỉ đối chiếu được decorator Swagger trong controller với code/DTO.

| STT | Endpoint                                  | Điểm khác biệt                                                    | Code                                                                                                      | Swagger decorator                                                          |
| --- | ----------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 1   | Chat GET/POST                             | Response schema chưa khai báo đầy đủ                              | Use case trả `MeetupChatMessageResponse`/`DirectChatMessageResponse`                                      | Controller chủ yếu khai báo request multipart, thiếu response schema       |
| 2   | Recommendation impression/feedback/replay | Response schema chưa khai báo                                     | Use case trả receipt/replay result                                                                        | Không có `@ApiOkResponse` schema chi tiết                                  |
| 3   | Favorites                                 | Request/response schema chưa khai báo đầy đủ                      | DTO/use case/entity xác định contract                                                                     | Controller chỉ có tag/not-found decorator                                  |
| 4   | AI explanation                            | Route mới có response schema đầy đủ; lỗi domain dùng filter chung | Use case trả `AiExplanationListResponse`                                                                  | `@ApiOkResponse` mô tả text/factKeys/source                                |
| 5   | Candidate search                          | Opening contract mô tả `openNow` trong decorator cũ               | Engine hiện dùng scheduled opening evidence cho run; candidate-only adapter vẫn có provider opening shape | Cần kiểm tra runtime JSON/client generator trước khi dùng field này cho UI |

Tài liệu và `fe-api-types.ts` theo code/DTO/use case, không theo phần Swagger thiếu.

## 10. Cần xác nhận

1. `AdminAccountLockResponse`: controller/use case không khai báo schema response chính xác ngoài `id/locked`; type giữ index signature `unknown` cho field bổ sung.
2. Không có Swagger JSON runtime để so sánh tự động đủ 74 endpoint; cần boot app với dependency thật và export document nếu FE dùng code generation.
3. `GET /locations/permissions/:ownerId` có mô tả controller rằng meetup-scope membership verification cần kết nối đầy đủ; không dùng endpoint này thay authorization của GET location.
4. Candidate-only endpoint là API kỹ thuật trước run; UI production nên ưu tiên create/get `recommendation-runs` trừ khi luồng sản phẩm thật sự cần màn hình debug candidate.

## 11. Đối chiếu số lượng

- Source có **18** file controller, **20** controller class và **97** HTTP route decorators. Mục 9.6–9.9 bên trên bổ sung contract Moments; bảng endpoint chính và phần mở rộng được đối chiếu riêng theo controller hiện tại.
- Bảng chính giữ các STT hiện có. Ba endpoint lịch 9.2 được liệt kê trong [mục riêng](#mục-92--bình-chọn-giờ-chốt-giờ-và-đóng-preferences-sớm).
- Socket client events: **3**; server event channels/contracts được liệt kê riêng.

## Friend Live Location extension

| Nhóm                 | Method + Endpoint                    | Auth             | Input          | Response                                                                                                                                               | Mục đích                                                           |
| -------------------- | ------------------------------------ | ---------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Friend live location | `GET /api/v1/friends/live-locations` | Bearer JWT, user | Không có body. | `200 { items: FriendLiveLocationItemResponse[] }` — chỉ sample Redis chưa hết TTL và đã project cho chính viewer. Type: `FriendLiveLocationsResponse`. | Khôi phục marker sau reconnect; FE tự hết hạn marker sau 300 giây. |

Socket server events: `friend:location:updated` gửi vào `user:{viewerId}` sau khi owner publish hợp lệ; `friend:location:unavailable` yêu cầu FE xóa marker khi quyền bị thu hồi. Types: `FriendLocationUpdatedPayload`, `FriendLocationUnavailablePayload`. Không event nào có address, token, history, outbox reference hoặc FCM payload.
