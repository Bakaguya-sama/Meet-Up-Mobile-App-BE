# Tài liệu tích hợp API cho Frontend

Nguồn chuẩn: 14 file controller, 16 controller class, 73 HTTP route decorator, DTO/validation, use case và exception filter hiện tại. Code được ưu tiên khi khác docs/Swagger.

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

| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 1 | Auth | Register | `POST /api/v1/auth/register` | Public; throttle 10/phút | **Body:**<br>`email`: string email, bắt buộc, max 255<br>`password`: string, bắt buộc, 8–128<br>`displayName`: string, bắt buộc, 1–100<br>`deviceName`: string, tùy chọn, 1–150<br>Type: `RegisterRequest` | `201`<br>`AuthResponse` gồm access/refresh token, TTL và user | `400 – INVALID_INPUT`<br>`409 – email đã tồn tại` | Tạo tài khoản và session đầu tiên |
| 2 | Auth | Login | `POST /api/v1/auth/login` | Public; throttle 10/phút | **Body:** `email`, `password`, `deviceName?`<br>Type: `LoginRequest` | `200 AuthResponse` | `401 – INVALID_CREDENTIALS`<br>`403 – ACCOUNT_LOCKED` | Đăng nhập |
| 3 | Auth | Google OAuth start | `GET /api/v1/auth/google` | Public | Không input JSON | OAuth redirect | `401 – Google OAuth thất bại` | Bắt đầu OAuth; FE mở browser/deep link |
| 4 | Auth | Google OAuth callback | `GET /api/v1/auth/google/callback` | Public | Query do Google cung cấp | `200 AuthResponse` | `401 – OAuth identity không hợp lệ` | Hoàn tất OAuth |
| 5 | Auth | Refresh token | `POST /api/v1/auth/refresh` | Public; throttle 30/phút | **Body:** `refreshToken`: string 1–4096<br>Type: `RefreshTokenRequest` | `200 AuthResponse` | `401 – INVALID_TOKEN` | Rotate token; thay cả hai token local |
| 6 | Auth | Logout | `POST /api/v1/auth/logout` | Public | **Body:** `refreshToken`<br>Type: `RefreshTokenRequest` | `204` | `401 – INVALID_TOKEN` | Thu hồi session |
| 7 | Auth | Current user | `GET /api/v1/auth/me` | Bearer user | — | `200 UserProfileResponse` | `401 – token invalid`<br>`403 – ACCOUNT_LOCKED` | Lấy profile caller |
| 8 | Auth | Update profile | `PATCH /api/v1/auth/profile` | Bearer user | **Body:** `displayName?` 1–100; `avatarUrl?` max 1000 hoặc null; `preferences?`<br>Type: `UpdateProfileRequest` | `200 UserProfileResponse` | `400 – INVALID_INPUT`<br>`404 – ACTIVITY_TAG_NOT_FOUND` | Partial update profile |
| 9 | Auth | Update me alias | `PATCH /api/v1/auth/me` | Bearer user | Giống STT 8 | `200 UserProfileResponse` | Giống STT 8 | Alias; FE chỉ cần dùng một route |
| 10 | Auth | Get preferences | `GET /api/v1/auth/preferences` | Bearer user | — | `200 UserPreferenceResponse` | `401/403` | Prefill preference UI |
| 11 | Auth | Save preferences | `PUT /api/v1/auth/preferences` | Bearer user | **Body:** `tags`: `{activityTagId?:number,tagCode?:string,level:'high'\|'normal'\|'avoid'}[]`<br>Type: `SaveUserPreferencesRequest` | `200 UserPreferenceResponse` | `400 – INVALID_PREFERENCE_LEVEL`<br>`404 – ACTIVITY_TAG_NOT_FOUND` | Replace profile preference |
| 12 | Auth | Activity tags | `GET /api/v1/auth/activity-tags` | Public | — | `200 ActivityTagResponse[]` | — | Danh mục tag, cache tối đa 300 giây |

## 3. Privacy và location

| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 13 | Privacy | Get settings | `GET /api/v1/auth/privacy` | Bearer user | — | `200 PrivacySettingsResponse` | `401/403/404` | Đọc privacy hiện tại |
| 14 | Privacy | Replace settings | `PUT /api/v1/auth/privacy` | Bearer user | **Body:** `sharingMode`; `sharingExpiresAt:string\|null`; `useApproximateLocation:boolean`; `nearbyFeatureEnabled:boolean`; `selectedFriendIds:uuid[]` unique max 100<br>Type: `SavePrivacySettingsRequest` | `200 PrivacySettingsResponse` | `400 – INVALID_INPUT` | Replace toàn bộ configuration |
| 15 | Privacy | Remove selected friend | `DELETE /api/v1/auth/privacy/selected-friends/:friendId` | Bearer user | **Params:** `friendId`: UUID<br>Type: `{friendId:UUID}` | `204` | `400 – invalid UUID` | Idempotent; có thể downgrade mode khi danh sách rỗng |
| 16 | Location | Publish location | `POST /api/v1/locations` | Bearer user | **Body:** `latitude` -90..90; `longitude` -180..180; `accuracy>=0`; `recordedAt`: ISO; `meetupId?`: UUID<br>Type: `PublishLocationRequest` | `200 PublishLocationResponse` | `400 – INVALID_LOCATION_SAMPLE`<br>`403 – LOCATION_ACCESS_DENIED` | Lưu latest location TTL 5 phút |
| 17 | Location | Get projected location | `GET /api/v1/locations/:ownerId` | Bearer user | **Params:** `ownerId`: UUID<br>**Query:** `scope?:friends\|meetup`; `meetupId?:UUID` bắt buộc khi meetup<br>Type: `LocationPermissionParams` | `200 ProjectedLocationResponse \| null` | `403 – LOCATION_ACCESS_DENIED` | Trả exact/rounded theo privacy, không trả history |
| 18 | Location | Check permission | `GET /api/v1/locations/permissions/:ownerId` | Bearer user | Params/query giống STT 17 | `200 LocationPermissionResponse` | `400 – invalid scope/UUID`<br>`403 – account locked` | Pre-check UI; không tạo reusable grant |

## 4. Friends và QR

| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 19 | Friends | Search users | `GET /api/v1/friends/search` | Bearer user | **Query:** `q` string 1–255; `offset?` 0..100000; `limit?` 1..50<br>Type: `SearchFriendsParams` | `200 FriendSearchResponse` | `400 – INVALID_INPUT` | Search active user + friendship state |
| 20 | Friends | List friends | `GET /api/v1/friends` | Bearer user | **Query:** paging<br>Type: `FriendPageParams` | `200 FriendshipListResponse` | `401/403` | Accepted friends |
| 21 | Friends | Pending requests | `GET /api/v1/friends/requests` | Bearer user | **Query:** `direction?:received\|sent`, paging<br>Type: `FriendRequestsParams` | `200 FriendshipListResponse` | `400 – INVALID_INPUT` | Inbox/outbox request |
| 22 | Friends | Resolve stable QR | `GET /api/v1/friends/qr-profiles/:publicHandle` | Bearer user | **Params:** opaque handle 43 chars | `200 PublicQrProfileResponse` | `404 – FRIEND_QR_NOT_FOUND`<br>`429 – FRIEND_QR_RATE_LIMITED` | Preview stable profile; không tự gửi request |
| 23 | Friends | Resolve temporary QR | `GET /api/v1/friends/qr-sessions/:token` | Bearer user | **Params:** opaque token 43 chars | `200 TemporaryQrProfileResponse` | `404/429` | Preview session còn hạn |
| 24 | Friends | Revoke temporary QR | `DELETE /api/v1/friends/qr-sessions/:sessionId` | Bearer user/owner | **Params:** sessionId UUID | `204` | `404/429` | Revoke session |
| 25 | Friends | Create temporary QR | `POST /api/v1/friends/qr-sessions` | Bearer user | — | `201 CreateFriendQrSessionResponse` | `429` | Trả QR URL/token tạm, không log/lưu dài hạn ở FE |
| 26 | Friends | Rotate public handle | `POST /api/v1/friends/public-handle/rotate` | Bearer user | — | `200 PublicHandleResponse` (non-null) | `429` | Handle cũ bị vô hiệu |
| 27 | Friends | Get public handle | `GET /api/v1/friends/public-handle` | Bearer user | — | `200 PublicHandleResponse` | `429` | null = disabled/chưa tạo |
| 28 | Friends | Disable public handle | `DELETE /api/v1/friends/public-handle` | Bearer user | — | `204` | `429` | Tắt stable QR |
| 29 | Friends | Send request | `POST /api/v1/friends/requests` | Bearer user | **Body:** đúng một selector trong `recipientId`, `recipientPublicHandle`, `qrSessionToken`<br>Type: `SendFriendRequest` | `201 FriendshipResponse \| QrFriendRequestResponse` | `400 – SELF_FRIENDSHIP/selector`<br>`404 – FRIEND_USER_NOT_FOUND`<br>`409 – FRIENDSHIP_ALREADY_EXISTS`<br>`429` | Gửi request; QR resolve và send là hai bước riêng |
| 30 | Friends | Accept request | `POST /api/v1/friends/requests/:requestId/accept` | Bearer recipient | **Params:** requestId UUID | `200 FriendshipResponse` | `403 – FRIENDSHIP_RESPONSE_FORBIDDEN`<br>`404 – FRIENDSHIP_NOT_FOUND`<br>`409 – FRIENDSHIP_NOT_PENDING` | Accept |
| 31 | Friends | Reject request | `POST /api/v1/friends/requests/:requestId/reject` | Bearer recipient | UUID path | `200 FriendshipResponse` | Giống STT 30 | Reject |
| 32 | Friends | Unfriend | `DELETE /api/v1/friends/:friendshipId` | Bearer participant | UUID path | `204` | `404 – FRIENDSHIP_NOT_FOUND`<br>`409 – FRIENDSHIP_NOT_ACCEPTED` | Chặn gửi direct mới; không xóa history |

## 5. Meetups, preferences, vote và invite links

### Vòng thu thập preference

- Meetup detail và list trả `preferenceCollectionStatus` (`COLLECTING` hoặc `LOCKED`), `preferenceRound` (từ 1) và `activeRecommendationRunId` (nullable). Khi `LOCKED`, dùng GET run theo ID để phân biệt `RUNNING` và `COMPLETED`. Khi reconnect, tải lại meetup, rồi GET run nếu có ID. Event hoàn tất recommendation hiện có vẫn dùng được. Khi vòng khóa, mở lại hoặc phục hồi sau lỗi, outbox gửi `PreferenceCollectionChanged.v1` đến phòng cá nhân của invited/accepted. Event chỉ có metadata và `meetupId`. FE tải lại meetup khi nhận event, khi poll nhận `FAILED`, khi quay lại màn hình hoặc khi reconnect.
- Participant invited/accepted được chỉnh input trong `COLLECTING`. PUT tạo hoặc sửa preference/budget, kể cả xóa tag hay xóa budget, và suggest đều trả `409 PREFERENCE_COLLECTION_CLOSED` nếu vòng đã khóa. Khi mở vòng mới, draft từ vòng cũ còn trong Redis trả `409 PREFERENCE_DRAFT_STALE`; tạo draft mới từ input hiện tại. Chỉ confirmation AI đã commit gần nhất mới replay được. Retry gửi lại nguyên ID, revision và payload đã review. Response replay là kết quả lúc xác nhận, có thể cũ hơn các lần sửa thủ công. Dùng GET preference để lấy dữ liệu hiện tại. Với confirmation đã bị thay, xử lý 409 (`PREFERENCE_DRAFT_STALE`, `PREFERENCE_DRAFT_CONFLICT` hoặc `PREFERENCE_COLLECTION_CLOSED` khi khóa) bằng cách tải lại preference. Chỉ tạo draft khác khi người dùng muốn sửa và vòng đang mở. Organizer chỉ đọc preference/budget của chính mình. Budget omit giữ giá trị, `null` xóa, `0` lưu số 0.
- Organizer gửi POST recommendation kèm `Idempotency-Key` UUID. Lưu key và payload cho mỗi lần nhấn chạy, kể cả khi mất response. Retry cùng key/payload trả run đã tạo, với `200 RUNNING`, `COMPLETED` hoặc `FAILED`; polling bằng GET. Key cũ với payload khác trả `409 IDEMPOTENCY_KEY_REUSED`. Key khác khi vòng khóa bị từ chối. Nếu round hoặc membership đổi trong lúc chuẩn bị run, refresh meetup khi nhận `409 PREFERENCE_ROUND_MISMATCH` hoặc `RECOMMENDATION_STALE_CONTEXT` rồi thử lại. GET trả `FAILED` cùng `failureCode` khi đã recover. Sau 120 giây, GET RUNNING run, lần chạy tiếp theo hoặc reopen có thể recover. Sau khi meetup trở về `COLLECTING`, lần chạy mới dùng key mới.
- Reopen qua `POST /api/v1/meetups/:meetupId/preference-collection/reopen` với JSON `{"expectedRound":1}` lấy từ meetup đang khóa. `200` trả `meetupId`, `preferenceCollectionStatus`, `preferenceRound` và `activeRecommendationRunId`. Retry phải giữ nguyên expected round. Round thấp hơn hiện tại hoặc đang collecting trả trạng thái hiện tại mà không tăng round. Round tương lai trả `409 PREFERENCE_ROUND_MISMATCH`, RUNNING chưa hết hạn trả `409 RECOMMENDATION_RUN_IN_PROGRESS`, meetup đã chốt trả `409 MEETUP_NOT_EDITABLE`, người không có quyền organizer nhận `403 MEETUP_FORBIDDEN`.
- Chỉ hiển thị hành động vote/finalize cho run active `COMPLETED` cùng round và `CURRENT_CONTEXT`; backend kiểm tra lại. Run lịch sử vẫn GET được nhưng bị từ chối quyết định với `409 RECOMMENDATION_STALE_CONTEXT`. Nếu membership accepted hay schedule thay đổi, organizer mở vòng mới rồi chạy lại. Cập nhật profile sau snapshot không làm đổi kết quả của run đã khóa. GET preference cá nhân vẫn có thể hiển thị profile fallback mới, vì endpoint này phục vụ trình nhập liệu. Sau reopen, hiển thị lại input đã lưu và không yêu cầu xác nhận lại.
- Client cũ có thể bỏ qua field mới để đọc response. Cần cập nhật cách xử lý 409 sau khi vòng khóa và xử lý `200 RUNNING` khi retry. Run legacy có `preferenceRound: null`, không còn dùng để vote/finalize.

> **Privacy contract:** meetup detail và preference summary chỉ trả budget và preference của caller, kể cả khi caller là organizer. Trường cá nhân của các participant khác bị bỏ khỏi response; summary không còn `submittedCount`/`fallbackCount` vì có thể suy ra preference ở nhóm nhỏ. Đây là thay đổi response có thể ảnh hưởng client cũ; FE cần xử lý trường vắng mặt.


| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 33 | Meetups | Create meetup | `POST /api/v1/meetups` | Bearer user | **Body:** `CreateMeetupRequest`: title 1–150; description? max1000; scheduled/deadlines ISO+offset; radius 100..50000; placeType regex; inviteeIds UUID[] unique min1 | `201 MeetupDetailResponse` | `400 – MEETUP_INVITEE_UNAVAILABLE/INVALID_INPUT` | Organizer tự accepted |
| 34 | Meetups | List meetups | `GET /api/v1/meetups` | Bearer user | Query `offset?`, `limit?`<br>Type: `MeetupPageParams` | `200 MeetupListResponse` | `401/403` | Invited/accepted/closed visible |
| 35 | Meetups | History | `GET /api/v1/meetups/history` | Bearer user | Paging | `200 MeetupHistoryListResponse` | `401/403` | Finished meetup + selected snapshot |
| 36 | Meetups | Detail | `GET /api/v1/meetups/:meetupId` | Bearer visible actor | meetupId UUID | `200 MeetupDetailResponse` | `404 – MEETUP_NOT_FOUND` | Canonical state cho UI |
| 37 | Meetups | Update | `PATCH /api/v1/meetups/:meetupId` | Bearer organizer | UUID + partial `UpdateMeetupRequest` | `200 MeetupDetailResponse` | `403 – MEETUP_FORBIDDEN`<br>`409 – state/deadline conflict` | Update trước finalization |
| 38 | Meetups | Invite participants | `POST /api/v1/meetups/:meetupId/invitations` | Bearer organizer | `{inviteeIds:UUID[]}`<br>Type: `InviteParticipantsRequest` | `200 MeetupDetailResponse` | `400 – MEETUP_INVITEE_UNAVAILABLE`<br>`403` | Invite/reinvite accepted friends |
| 39 | Meetups | Accept invitation | `POST /api/v1/meetups/:meetupId/invitations/accept` | Bearer invitee | UUID path | `200 MeetupDetailResponse` | `404/409` | Accept |
| 40 | Meetups | Reject invitation | `POST /api/v1/meetups/:meetupId/invitations/reject` | Bearer invitee | UUID path | `200 MeetupDetailResponse` | `404/409` | Reject |
| 41 | Meetups | Leave meetup | `POST /api/v1/meetups/:meetupId/leave` | Bearer member | UUID path | `200 MeetupDetailResponse` | `403/409` | Leave; history chat chỉ tới leftAt |
| 42 | Meetups | Remove participant | `DELETE /api/v1/meetups/:meetupId/participants/:userId` | Bearer organizer | Hai UUID path | `200 MeetupDetailResponse` | `403 – MEETUP_FORBIDDEN` | Remove member |
| 43 | Meetups | Cancel | `POST /api/v1/meetups/:meetupId/cancel` | Bearer organizer | UUID | `200 MeetupDetailResponse` | `403/409` | Cancel |
| 44 | Meetups | Finish | `POST /api/v1/meetups/:meetupId/finish` | Bearer organizer | UUID | `200 MeetupDetailResponse` | `409 – MEETUP_VOTING_OPEN/invalid state` | Finish selected meetup sau scheduled start |
| 45 | Preferences | Get my meetup preference | `GET /api/v1/meetups/:meetupId/preferences` | Bearer member | UUID | `200 MeetupMemberPreferenceResponse` | `404/403` | Explicit hoặc profile fallback |
| 46 | Preferences | Set meetup preference | `PUT /api/v1/meetups/:meetupId/preferences` | Bearer member | `{preferences:{activityTagId>=1,level}[],budgetVnd?:integer|null,maxTravelSeconds?:integer|null,aiSuggestionId?:UUID,aiSuggestionRevision?:integer}`<br>Type: `SetMeetupPreferencesRequest` | `200 MeetupMemberPreferenceResponse` | `400/404/409/503` | Replace; empty tags = profile fallback; budget omitted = preserve, null = clear. AI ID/revision must be paired. Retry the same reviewed payload after timeout to replay the original response of the latest AI confirmation. A different payload with the same suggestion returns 409 |
| 47 | Preferences | Preference summary | `GET /api/v1/meetups/:meetupId/preferences/summary` | Bearer member | UUID | `200 MeetupPreferenceSummaryResponse` with caller-only private fields | `403/404` | Pre-check trước recommendation |
| 47a | Preferences | AI draft from text/audio | `POST /api/v1/meetups/:meetupId/preferences/suggest` | Bearer member | `{message?,suggestionId?,revision?,skipBudget?,audioBase64?,audioMimeType?}`; body ≤4 MB, audio ≤2 MB/60 s | `200 SuggestMeetupPreferencesResponse` (schemaVersion 2) | `400/403/404/409/429/503` | Admission rate limit precedes reads; manual PUT remains available. Server session replaces conversation history. Display effectivePreferences; only proposal contains confirmation for explicit review then PUT. Details: [AI draft v2](../22_places_budget_ai_preferences.md#ai-preference-draft) |
| 48 | Vote | Cast/change vote | `PUT /api/v1/meetups/:meetupId/recommendation-runs/:runId/vote` | Bearer accepted | UUID params + `{recommendationPlaceId:UUID}`<br>Type: `CastMeetupVoteRequest` | `200 CastMeetupVoteResponse` | `409 – RECOMMENDATION_STALE_CONTEXT/MEETUP_VOTING_CLOSED`<br>`400 – candidate ngoài run` | Một vote mỗi member/run. Retry cùng candidate giữ nguyên vote |
| 49 | Vote | Finalize | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/finalize` | Bearer organizer | `{recommendationPlaceId?:UUID}`<br>Type: `FinalizeMeetupRequest` | `200 FinalizeMeetupResponse` | `403 – MEETUP_FORBIDDEN`<br>`409 – stale/state`<br>`400 – không vote và không explicit selection` | Omit ID để dùng vote winner |
| 50 | Invite link | Create link | `POST /api/v1/meetups/:meetupId/invite-links` | Bearer organizer | `{expiresAt:ISO,revokePrevious?:boolean}`<br>Type: `CreateMeetupInviteLinkRequest` | `201 MeetupInviteLinkResponse` | `400 – MEETUP_INVITE_LINK_INVALID_EXPIRY`<br>`403`<br>`409`<br>`429` | Raw URL chỉ trả lúc tạo |
| 51 | Invite link | Revoke link | `DELETE /api/v1/meetups/:meetupId/invite-links/:linkId` | Bearer organizer | UUID params | `204` | `403/404/429` | Revoke |
| 52 | Invite link | Preview | `GET /api/v1/meetup-invites/:token/preview` | Public | opaque token path | `200 MeetupInvitePreviewResponse` | `404/429` | Không trả participant/location |
| 53 | Invite link | Accept | `POST /api/v1/meetup-invites/:token/accept` | Bearer user | opaque token | `200 AcceptMeetupInviteResponse` | `404/429` | Join bằng link |

### Catalog sở thích

- Tải `GET /api/v1/auth/activity-tags` khi mở form và làm mới sau khi cập nhật backend hoặc hết cache public 300 giây. API trả tag active và chỉ trả tag con nếu cha active. Dựng tối đa hai tầng bằng `parentActivityTagId`, dùng ID cho nhập tay và review AI. Mở nhóm cha chỉ để điều hướng. Người dùng có thể chọn nhiều cha/con, mỗi ID một lần và có level riêng.
- AI và PUT dùng cùng catalog của Auth. Nếu catalog đổi và backend trả `PREFERENCE_DRAFT_STALE`, tải lại catalog/preference rồi tạo draft mới khi còn COLLECTING. Exact replay của lần xác nhận AI gần nhất tiếp tục dùng payload cũ.
- PUT nhận `maxTravelSeconds?: number | null` dạng số nguyên 1–10.800 giây. Omit giữ, null xóa. Khi xóa, PUT trả null, GET sau đó có thể omit. Vòng LOCKED trả `409 PREFERENCE_COLLECTION_CLOSED` cho lần ghi mới. Chỉ actor đọc ngưỡng của mình. Ngưỡng được đo shadow khi bật config E1b, ranking trả về tiếp tục dùng baseline về thời gian di chuyển.

#### Budget cá nhân trong E2

Tiếp tục dùng `budgetVnd` trong form preference và AI review. Omit để giữ, gửi `null` để xóa hoặc số nguyên VNĐ (gồm `0`) để lưu. Chỉ hiển thị budget của người đang đăng nhập từ GET preference hoặc projection actor-only, kể cả khi người xem là organizer. Vòng LOCKED chặn cập nhật mới và retry receipt tiếp tục theo contract hiện có.

Backend tự đánh giá mọi ứng viên trong shadow. Địa điểm thiếu bằng chứng chi phí theo người vẫn đủ điều kiện theo các quy tắc hiện hành. FE tiếp tục dùng recommendation response hiện có cho hiển thị và vote. API không có trường cảnh báo giá trong giai đoạn shadow.

#### Review ngưỡng do AI đề xuất

`POST .../preferences/suggest` vẫn dùng `schemaVersion: 2`. Hai trường additive `maxTravelSeconds` và `travelLimitAction` có thể vắng khi nói chuyện với backend cũ. `maxTravelSeconds` là giá trị hiệu lực đang hiển thị trong draft, kể cả khi action là `keep`. FE dùng `confirmation` khi `readyToConfirm=true` và gửi nguyên mảng preferences, AI ID và revision. Cho participant sửa giây hoặc xóa trước PUT.

| Thao tác khi review | `confirmation.maxTravelSeconds` |
|---|---|
| Giữ ngưỡng đã lưu | Bỏ trường |
| Đặt 30 phút một chiều | `1800` |
| Xóa ngưỡng | `null` |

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

| Request | Nhóm lấy từ đâu |
|---|---|
| Omit `categoryMode`, gửi `filters.categories` | Nhóm organizer yêu cầu. Mã legacy gồm `restaurant`, `cafe`, `movie_theater`, `park`, `bar`. |
| `categoryMode: "group_preferences"`, omit `filters.categories` | Snapshot preference của các participant accepted. Organizer có trọng số như các participant khác. |

Ví dụ legacy: `{"topK":3,"filters":{"categories":["restaurant"],"openingFilter":"ANY","radiusMeters":1000}}`.

Ví dụ theo nhóm: `{"topK":3,"categoryMode":"group_preferences","filters":{"openingFilter":"ANY","radiusMeters":1000}}`.

Cả hai dùng taxonomy hiện hành sau bước chọn nhóm. Legacy tiếp tục tìm trong các nhóm đã gửi. Ứng viên loại khác hoặc không xác định có thể bị loại dù xuất hiện trong kết quả query, vì vậy kết quả mới có thể khác. Gửi cả mode và categories trả `400 INVALID_RECOMMENDATION_REQUEST`. Group mode luôn khả dụng; FE không cần cờ taxonomy. Gửi lại cùng key và payload khi retry run cũ. Dùng key mới cho request có thay đổi. `providerMappingVersion` cho biết mapping lúc tạo run. Trong môi trường còn gọi backend cũ, giữ xử lý `409 CATEGORY_MODE_UNAVAILABLE` theo contract của backend đó.

#### E3 pilot — Tìm quanh tâm nhóm và tự mở rộng

Shape request giữ nguyên. Deployment mặc định dùng bán kính cố định quanh medoid. Với policy adaptive, organizer vẫn gửi một `filters.radiusMeters`, lúc này là bán kính **bắt đầu** quanh tâm nhóm backend tính. UI pilot ghi rõ có thể tăng 1 km mỗi lần, tối đa hai lần, khi chưa có lựa chọn đi được. FE chỉ POST một lần. Retry cùng key/payload và poll bằng GET như hiện có.

Response run từ policy tâm trung bình có `searchRadius.searchPolicyVersion` và `searchRadius.initialSearchRadiusMeters`. `COMPLETED` thêm `effectiveSearchRadiusMeters` và `radiusExpansionCount` trong cùng object. RUNNING/FAILED bỏ các field của bước thành công. Run cũ và medoid bỏ cả `searchRadius`. Ví dụ trong run adaptive hoàn tất: `{"searchRadius":{"searchPolicyVersion":"average-radius-v1","initialSearchRadiusMeters":2000,"effectiveSearchRadiusMeters":3000,"radiusExpansionCount":1}}`. Khi bán kính tăng, hiển thị “Đã mở rộng vùng tìm từ 2 km lên 3 km”. FE bỏ qua nếu field vắng. Tránh giả định policy được bật từ request.

Dưới `topK` vẫn thành công khi có ứng viên đi được. Dùng `RESULT_COUNT_BELOW_REQUESTED_K` và chính danh sách `results`. Một kết quả vẫn vote được theo trạng thái run và deadline. Chốt cần organizer gọi finalize. Phân biệt `NO_ELIGIBLE_CANDIDATES`, `NO_ROUTABLE_CANDIDATES` (422) với `PLACE_SEARCH_UNAVAILABLE`, `ROUTE_MATRIX_UNAVAILABLE` (503), kể cả khi provider hết tài nguyên hoặc deadline. [Roadmap E3](../13_implementation_plan.md#85-e3--tâm-nhóm-và-tự-mở-rộng-bán-kính)

#### E4 pilot — Thông tin thời tiết trên kết quả

Khi weather pilot có dữ liệu, một card outdoor có thể có `weatherWarning: { code: 'POSSIBLE_RAIN', forecastWindow: { startsAt, endsAt } }`. Hai timestamp là ISO date-time. Hiển thị “Có khả năng mưa quanh giờ hẹn”. Khi field vắng, giữ card hiện hành; run có thể dùng warning chung `WEATHER_DATA_UNAVAILABLE`. Cảnh báo giữ nguyên danh sách vote. Group fit và daylight ở shadow và chưa có trường FE. Parking theo loại phương tiện chưa có warning public.

## 6. Recommendations và favorites

| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 54 | Recommendation | Candidate search | `POST /api/v1/meetups/:meetupId/recommendations/candidates` | Bearer organizer active | meetupId UUID; không body | `200 CandidateSearchResponse` | `400 – RECOMMENDATION_INSUFFICIENT_LOCATIONS`<br>`403`<br>`503 – PLACE_SEARCH_UNAVAILABLE` | Candidate-only search quanh center server |
| 55 | Recommendation | Create run | `POST /api/v1/meetups/:meetupId/recommendation-runs` | Bearer organizer | **Header:** `Idempotency-Key?:UUID`<br>**Body:** `topK`1..5; filters opening enum, radius 1..10000; legacy categories 1..3 hoặc group mode như trên<br>Type: `CreateRecommendationRunRequest` | `200 RecommendationRunResponse` | `400 – INVALID_RECOMMENDATION_REQUEST`<br>`409 – IDEMPOTENCY_KEY_REUSED/PREFERENCE_COLLECTION_CLOSED`<br>`422 – NO_ELIGIBLE_CANDIDATES/NO_ROUTABLE_CANDIDATES`<br>`503 – provider` | Tạo run đồng bộ, retry đọc trạng thái cùng run |
| 55a | Preference round | Reopen | `POST /api/v1/meetups/:meetupId/preference-collection/reopen` | Bearer organizer | `ReopenPreferenceCollectionRequest` | `200 ReopenPreferenceCollectionResponse` | `403 – MEETUP_FORBIDDEN`<br>`409 – RECOMMENDATION_RUN_IN_PROGRESS/PREFERENCE_ROUND_MISMATCH/MEETUP_NOT_EDITABLE` | Gửi lại cùng expected round khi retry |
| 56 | Recommendation | Get run | `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId` | Bearer accepted | UUID params | `200 RecommendationRunResponse` | `403 – RECOMMENDATION_RUN_FORBIDDEN`<br>`404 – RECOMMENDATION_RUN_NOT_FOUND` | Viewer-aware snapshot; check contextStatus |
| 57 | Recommendation | Record impression | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/impressions` | Bearer accepted | `RecordRecommendationImpressionRequest` | `200 RecommendationEventReceiptResponse` | `404 – candidate/run`<br>`409 – RECOMMENDATION_EVENT_ID_REUSED` | Gửi khi card thực sự render |
| 58 | Recommendation | Record feedback | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/feedback-events` | Bearer accepted | `RecordRecommendationFeedbackRequest` | `200 RecommendationEventReceiptResponse` | `409 – RECOMMENDATION_NOT_SHOWN/EVENT_ID_REUSED` | Navigation/other post-display event; vote/finalize/favorite đã tự link server-side |
| 59 | Recommendation | Replay audit | `POST /api/v1/meetups/:meetupId/recommendation-runs/:runId/replay` | Bearer accepted | UUID params | `200 ReplayRecommendationRunResponse` | `403/404`<br>`409 – version/snapshot mismatch` | Recompute từ snapshot; providerCalls=0 |
| 60 | Recommendation | Get AI explanation | `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId/ai-explanations` | Bearer accepted participant | UUID params | `200 AiExplanationListResponse` | `403 – RECOMMENDATION_RUN_FORBIDDEN`<br>`404 – RECOMMENDATION_RUN_NOT_FOUND` | Trả wording từ Gemini khi bật và hợp lệ; mọi lỗi/provider disabled trả deterministic fallback, không đổi rank |
| 61 | Favorite | List favorites | `GET /api/v1/favorites/places` | Bearer user | — | `200 FavoritePlaceResponse[]` | `401/403` | Favorite của caller |
| 62 | Favorite | Add favorite | `POST /api/v1/favorites/places` | Bearer user | `{placeId:string 1..300}`<br>Type: `AddFavoritePlaceRequest` | `201 FavoritePlaceResponse` | `404 – RECOMMENDATION_CANDIDATE_NOT_FOUND` | Duplicate idempotent |
| 63 | Favorite | Remove favorite | `DELETE /api/v1/favorites/places/:placeId` | Bearer user | URL-encoded placeId 1..300 | `204` | `400 – invalid length` | Idempotent remove |

Nếu run active báo `STALE_CONTEXT`, organizer reopen trước rồi tạo run mới với idempotency key mới. Các thay đổi schedule và membership accepted có thể làm stale. Profile sau snapshot chỉ áp dụng cho lần chạy sau. Vote/finalize trên run stale trả 409.

Privacy: `memberEtas` có thể hiển thị cho mọi accepted participant; `viewerFeature` chỉ thuộc caller. Không hiển thị/suy luận preference hoặc utility của người khác.

## 7. Chat, notifications, admin và system

| STT | Nhóm | Tên | Method + Endpoint | Auth | Input | Response | Error | Mục đích |
|---|---|---|---|---|---|---|---|---|
| 64 | Meetup chat | List messages | `GET /api/v1/meetups/:meetupId/chat/messages` | Bearer member/former | **Query:** `before?` ISO và `beforeId?` UUID phải đi cùng; `limit?`1..100<br>Type: `ChatMessagePageParams` | `200 MeetupChatMessageResponse[]` | `400 – INVALID_INPUT`<br>`403 – CHAT_FORBIDDEN` | Late member xem full history; former tới leftAt |
| 65 | Meetup chat | Send message | `POST /api/v1/meetups/:meetupId/chat/messages` | Bearer accepted, active meetup | **multipart:** clientMessageId UUID bắt buộc; text? max2000; files? max5, 10MiB/file, 25MiB/tổng<br>Type: `SendChatMessageRequest` | `201 MeetupChatMessageResponse` | `400 – INVALID_INPUT/file signature`<br>`403 – CHAT_FORBIDDEN` | Retry cùng clientMessageId không duplicate |
| 66 | Direct chat | List messages | `GET /api/v1/chats/direct/:peerId/messages` | Bearer participant | Cursor query như STT64 | `200 DirectChatMessageResponse[]` | `403 – DIRECT_CHAT_FORBIDDEN` nếu chưa từng có conversation và không accepted friend | History cũ vẫn đọc sau unfriend/block |
| 67 | Direct chat | Send message | `POST /api/v1/chats/direct/:peerId/messages` | Bearer accepted friend | multipart như STT65 | `201 DirectChatMessageResponse` | `400`<br>`403 – DIRECT_CHAT_FORBIDDEN` | Conversation tạo ở tin hợp lệ đầu tiên |
| 68 | Notifications | Register device | `POST /api/v1/notifications/devices` | Bearer user | `{token:string 20..4096,platform:'android'\|'ios'}`<br>Type: `RegisterDeviceTokenRequest` | `201 DeviceTokenMutationResponse` | `400 – INVALID_INPUT` | Đăng ký FCM/APNs token |
| 69 | Notifications | Update device | `PUT /api/v1/notifications/devices/:deviceTokenId` | Bearer owner | UUID + body như STT68 | `200 DeviceTokenMutationResponse` | `403/404 – device access error` | Rotate token/platform |
| 70 | Notifications | Revoke device | `DELETE /api/v1/notifications/devices/:deviceTokenId` | Bearer owner | UUID | `204` | `403/404` | Logout/revoke device |
| 71 | Admin | Lock account | `POST /api/v1/admin/accounts/:accountId/lock` | Bearer admin | accountId UUID + `{reason:string}`<br>Type: `AdminAccountLockRequest` | `200 AdminAccountLockResponse` | `403 – admin required`<br>`404 – ACCOUNT_NOT_FOUND`<br>`409 – ADMIN_SELF_LOCK` | Khóa và revoke session |
| 72 | Admin | Unlock account | `DELETE /api/v1/admin/accounts/:accountId/lock` | Bearer admin | accountId UUID | `200 AdminAccountLockResponse` | `403/404` | Mở khóa |
| 73 | System | Liveness | `GET /api/v1/health` | Public | — | `200 HealthResponse` | — | Process đang chạy |
| 74 | System | Readiness | `GET /api/v1/health/ready` | Public | — | `200 ReadyResponse` hoặc `503 NotReadyResponse` | `503 – PostgreSQL/Redis/outbox worker unavailable` | Quyết định instance nhận traffic |

Chat attachment response chứa `downloadUrl` signed có hạn và `expiresAt`; FE không persist URL. Outbox/realtime không chứa text/file metadata, vì vậy phải fetch REST resource sau event.

## 8. Socket.IO realtime

- Namespace: `/realtime`.
- Handshake auth: `auth: { token: accessToken }` hoặc `Authorization: Bearer ...`.
- Kết nối thành công tự join room cá nhân. `meetup:join` chỉ accepted member.

| STT | Event | Hướng | Payload | Ack/Error | Type |
|---|---|---|---|---|---|
| R1 | `presence:heartbeat` | client → server | Không payload | `{ok:true}` | `PresenceHeartbeatAck` |
| R2 | `meetup:join` | client → server | `{meetupId:UUID}` | `{meetupId,joined:true}` hoặc WS `{code:'FORBIDDEN'\|'INVALID_EVENT_PAYLOAD'}` | `MeetupJoinMessage`, `MeetupJoinAck` |
| R3 | `location:update` | client → server | `LocationUpdateMessage` | `{accepted:true}` | `LocationUpdateMessage`, `LocationUpdateAck` |
| R4 | `location:updated` | server → client | `{ownerId,meetupId,location:ProjectedLocationResponse}` | — | `LocationUpdatedPayload` |
| R5 | `meetup:chat-message` | server → user room | `MeetupChatMessageCreatedV1` reference-only | — | `MeetupChatMessageCreatedV1` |
| R6 | `direct:chat-message` | server → user room | `DirectChatMessageCreatedV1` reference-only | — | `DirectChatMessageCreatedV1` |
| R7 | Integration event name (`MeetupCreated.v1`, `VoteUpdated.v1`, `MeetupFinalized.v1`, v.v.) | server → user/meetup room | Union `IntegrationEvent` | — | `IntegrationEvent` |

Sau event, FE refetch endpoint canonical; event không phải full UI model.

## 9. Swagger/OpenAPI đối chiếu

Không có `swagger.json`, `openapi.json` hoặc YAML được commit trong repo. `SwaggerModule` chỉ tạo document khi app boot và `SWAGGER_ENABLED=true`; trong phiên tạo tài liệu này không export runtime JSON. Do đó chỉ đối chiếu được decorator Swagger trong controller với code/DTO.

| STT | Endpoint | Điểm khác biệt | Code | Swagger decorator |
|---|---|---|---|---|
| 1 | Chat GET/POST | Response schema chưa khai báo đầy đủ | Use case trả `MeetupChatMessageResponse`/`DirectChatMessageResponse` | Controller chủ yếu khai báo request multipart, thiếu response schema |
| 2 | Recommendation impression/feedback/replay | Response schema chưa khai báo | Use case trả receipt/replay result | Không có `@ApiOkResponse` schema chi tiết |
| 3 | Favorites | Request/response schema chưa khai báo đầy đủ | DTO/use case/entity xác định contract | Controller chỉ có tag/not-found decorator |
| 4 | AI explanation | Route mới có response schema đầy đủ; lỗi domain dùng filter chung | Use case trả `AiExplanationListResponse` | `@ApiOkResponse` mô tả text/factKeys/source |
| 5 | Candidate search | Opening contract mô tả `openNow` trong decorator cũ | Engine hiện dùng scheduled opening evidence cho run; candidate-only adapter vẫn có provider opening shape | Cần kiểm tra runtime JSON/client generator trước khi dùng field này cho UI |

Tài liệu và `fe-api-types.ts` theo code/DTO/use case, không theo phần Swagger thiếu.

## 10. Cần xác nhận

1. `AdminAccountLockResponse`: controller/use case không khai báo schema response chính xác ngoài `id/locked`; type giữ index signature `unknown` cho field bổ sung.
2. Không có Swagger JSON runtime để so sánh tự động đủ 74 endpoint; cần boot app với dependency thật và export document nếu FE dùng code generation.
3. `GET /locations/permissions/:ownerId` có mô tả controller rằng meetup-scope membership verification cần kết nối đầy đủ; không dùng endpoint này thay authorization của GET location.
4. Candidate-only endpoint là API kỹ thuật trước run; UI production nên ưu tiên create/get `recommendation-runs` trừ khi luồng sản phẩm thật sự cần màn hình debug candidate.

## 11. Đối chiếu số lượng

- Controller files: **14**.
- Controller classes: **16**.
- HTTP route decorators trong source: **74**.
- HTTP endpoint rows trong tài liệu: **74** (STT 1–74).
- Socket client events: **3**; server event channels/contracts được liệt kê riêng.

## Friend Live Location extension

| Nhóm | Method + Endpoint | Auth | Input | Response | Mục đích |
|---|---|---|---|---|---|
| Friend live location | `GET /api/v1/friends/live-locations` | Bearer JWT, user | Không có body. | `200 { items: FriendLiveLocationItemResponse[] }` — chỉ sample Redis chưa hết TTL và đã project cho chính viewer. Type: `FriendLiveLocationsResponse`. | Khôi phục marker sau reconnect; FE tự hết hạn marker sau 300 giây. |

Socket server events: `friend:location:updated` gửi vào `user:{viewerId}` sau khi owner publish hợp lệ; `friend:location:unavailable` yêu cầu FE xóa marker khi quyền bị thu hồi. Types: `FriendLocationUpdatedPayload`, `FriendLocationUnavailablePayload`. Không event nào có address, token, history, outbox reference hoặc FCM payload.
