# Handoff tích hợp giữa Backend 1 và Backend 2

> Cập nhật chung bởi cả hai developer backend.

Tài liệu này là điểm đồng bộ kỹ thuật cho hai developer backend. Mục tiêu là cho phép làm song song mà không truy cập trực tiếp repository/bảng của bounded context còn lại.

## 1. Phân ranh giới hiện tại

**Lịch hẹn sau cải tiến engine.** Phía Meetup sở hữu poll, link preview khi chưa có giờ và thao tác sửa lịch. Phía Recommendations kiểm tra giờ đã chốt, ghi snapshot/revision, trả trạng thái hết hiệu lực và chỉ chạy provider khi host yêu cầu tạo lượt mới. Rà soát chung các race giữa lưu giờ, bắt đầu run và vote/chốt, cùng luồng mở lại vòng sở thích khi cập nhật gợi ý. Các payload dưới đây mô tả tích hợp hiện hành. Bàn giao contract mới theo [Doc 13 Mục 9](13_implementation_plan.md#9-gói-mở-rộng-meetup-sau-cải-tiến-engine).

**Các mốc tiếp theo.** Push 9.5 được ghi cùng thay đổi lịch và tin nhắn. Worker kiểm tra trạng thái và membership khi gửi nhắc hoặc push chat. Locations kiểm tra quyền khi fanout vị trí. Khi làm Khoảnh khắc, dùng contract membership và friendship/block để kiểm quyền, dùng storage riêng tư cho tệp. Mốc bàn giao thực hiện lần lượt theo [Doc 13 Mục 9.5–9.9](13_implementation_plan.md#95-thông-báo-lịch-và-nhắc-trước-buổi-gặp).

| Khu vực                                 | Chủ sở hữu | Thành phần chính               | Quy tắc tích hợp                                                                           |
| --------------------------------------- | ---------- | ------------------------------ | ------------------------------------------------------------------------------------------ |
| Auth, profile, privacy                  | Backend 1  | `auth`                         | Export public application service/port; không để context khác đọc TypeORM repository Auth. |
| Friends                                 | Backend 1  | `friends`                      | Cung cấp friendship đã accepted qua public port.                                           |
| Meetup, membership, vote                | Backend 1  | `meetups` khi được tạo         | Cung cấp membership accepted, meetup active và event versioned.                            |
| Latest location, Socket, presence       | Backend 2  | `locations`, `realtime`, Redis | Dùng contract Meetup; không tự suy luận membership từ mobile.                              |
| Device token, FCM, outbox delivery      | Backend 2  | `notifications`, `outbox`      | Cung cấp hàm gửi chung; nghiệp vụ Meetup/Vote quyết định khi nào ghi outbox push.          |
| Recommendation, Google Maps, AI, nearby | Backend 2  | các context tương lai          | Chỉ lấy Meetup/Preference/Location qua public port hoặc event.                             |

## 2. Thành phần đang có và owner

| Thành phần              | File/đường dẫn                                               | Owner                | Consumer dự kiến                                         |
| ----------------------- | ------------------------------------------------------------ | -------------------- | -------------------------------------------------------- |
| Access-token validation | `shared-kernel/application/access-token-validator.port.ts`   | Backend 1            | Socket gateway, protected API                            |
| Location privacy reader | `auth/application/public/location-privacy-reader.ts`         | Backend 1            | Backend 2 location access service                        |
| Friendship reader       | `friends/application/public/*`                               | Backend 1            | Backend 2 location/nearby                                |
| Location store          | `locations/application/ports/location.port.ts`               | Backend 2            | Recommendation, nearby qua public port tương lai         |
| Socket rooms            | `shared-kernel/application/realtime-publisher.port.ts`       | Backend 2            | Meetup/Vote events                                       |
| Presence                | `shared-kernel/application/presence.port.ts`                 | Backend 2            | Các feature cần online/offline aggregate                 |
| Push notification       | `notifications/application/ports/push-notification.port.ts`  | Backend 2            | Outbox dispatcher                                        |
| Device-token store      | `notifications/application/ports/device-token-store.port.ts` | Backend 2            | Chỉ notification infrastructure                          |
| Transactional outbox    | `shared-kernel/application/outbox.port.ts`                   | Backend 2 foundation | Bounded context ghi event trong transaction của chính nó |

## 3. Database ownership

| Bảng                                              | Owner                                  | Ghi chú                                                                                                   |
| ------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `user_accounts`, `user_sessions`, privacy/profile | Backend 1                              | Backend 2 không query trực tiếp.                                                                          |
| `friendships`                                     | Backend 1                              | Chỉ dùng dữ liệu friendship qua port public.                                                              |
| `device_tokens`                                   | Backend 2                              | Chỉ lưu AES-256-GCM ciphertext và HMAC fingerprint; không lưu plaintext FCM token.                        |
| `outbox_events`                                   | Foundation / Backend 2 vận hành worker | Bất kỳ context nào cũng có thể ghi row bằng `OutboxPort` trong transaction của mình; không tự gọi worker. |

Migration là append-only. Người tạo migration cần:

1. Dùng timestamp lớn hơn migration mới nhất.
2. Chạy migration vào shared database trước khi branch khác phụ thuộc schema.
3. Cập nhật `docs/06_database_schema.dbml` cùng pull request.
4. Không sửa migration đã chạy trên shared database.

## 4. Contract liên backend cần chốt

### Meetup membership cho Socket/location

Backend 1 cần cung cấp implementation cho `MeetupLocationAccessPort` ở Location context:

```ts
canJoin(userId, meetupId): Promise<boolean>
canPublish(userId, meetupId): Promise<boolean>
canRead(ownerId, viewerId, meetupId): Promise<boolean>
```

Ba hàm đều phải chỉ trả `true` khi participant được accepted và meetup còn active. Hiện adapter mặc định deny toàn bộ để không có user nào tự join/publish vào meetup trước khi contract này được nối.

### Integration events

Event phải có `eventId`, `eventName` versioned và `occurredAt`. Không đưa token, GPS chính xác, refresh token hoặc dữ liệu nhạy cảm vào payload.

| Event                    | Producer          | Consumer                           | Payload tối thiểu                                                                                                         |
| ------------------------ | ----------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `MeetupMemberChanged.v1` | Backend 1 / BE-08 | Backend 2 Socket/location          | `eventId`, `meetupId`, `userId`, `membershipStatus`, `occurredAt`                                                         |
| `PreferenceUpdated.v1`   | Backend 1 / BE-09 | Backend 2 recommendation           | `eventId`, `meetupId`, `participantId`, `occurredAt`                                                                      |
| `RecommendationReady.v1` | Backend 2 / BE-23 | Mobile/Socket, Backend 1 vote flow | `eventId`, `meetupId`, `runId`, ordered top-K `placeIds`, route execution `strategy` (`exact` or `batched`), `occurredAt` |
| `VoteUpdated.v1`         | Backend 1 / BE-10 | Backend 2 Socket                   | `eventId`, `meetupId`, `runId`, `placeId`, `voteCount`, `occurredAt`                                                      |
| `MeetupFinalized.v1`     | Backend 1 / BE-10 | Backend 2 Socket + FCM             | `eventId`, `meetupId`, `runId`, `placeId`, `canonicalCandidateKey`, `scheduledAt`, `occurredAt`                          |

Backend 1 ghi event vào `outbox_events` bằng `OutboxPort` trong cùng transaction persist Meetup/Vote. Worker chỉ dispatch sau commit; consumer phải xử lý idempotent theo `eventId`.

Backend 2 áp dụng cùng transaction boundary cho `RecommendationReady.v1`: row outbox chỉ commit cùng `recommendation_places` và trạng thái `COMPLETED`. `placeIds` là provider place id theo rank top-K, không phải raw provider order và payload không chứa tọa độ member. Consumer dùng `eventId` để bỏ qua delivery lặp.

## 5. Luồng FCM chung

1. Mobile gọi `POST /api/v1/notifications/devices` để đăng ký token và lưu opaque `id` trả về.
2. Khi token xoay vòng, mobile gọi `PUT /api/v1/notifications/devices/:id`; khi logout, gọi `DELETE` cùng `id`.
3. Backend 1 chốt Meetup/Vote, persist thay đổi và ghi `MeetupFinalized.v1` destination `push` cùng transaction.
4. Outbox worker lấy recipient IDs, gọi `PushNotificationPort`.
5. FCM adapter đọc token active của từng user, giải mã ngay trước khi gửi. Token Firebase báo invalid sẽ bị revoke; lỗi khác retry tối đa 5 lần qua BullMQ.

Deep-link payload duy nhất được gửi xuống mobile:

```json
{
  "type": "meetup.finalized",
  "meetupId": "uuid",
  "placeId": "uuid-optional"
}
```

Không gửi title/body/token/GPS qua integration event; title/body hiện được xây dựng trong outbox dispatcher.

## 6. Checklist trước khi merge thay đổi liên backend

- [ ] Owner đã cập nhật public port/event schema và test contract.
- [ ] Không có import TypeORM repository/entity của context khác.
- [ ] Migration mới đã được review, chạy thành công và DBML đã cập nhật.
- [ ] Event có version, UUID `eventId`, timestamp và không chứa dữ liệu nhạy cảm.
- [ ] Outbox destination (`realtime` hoặc `push`) cùng recipient IDs đã rõ.
- [ ] Mobile deep-link vẫn chỉ dùng `type`, `meetupId`, `placeId?`.
- [ ] Test bao phủ authorization, duplicate event và failure/retry chính.
- [ ] Hai developer ghi một dòng vào nhật ký dưới đây.

## 7. Nhật ký phối hợp

| Ngày       | Người cập nhật        | Thay đổi / contract                                                                                                                                                                                                                                          | Consumer cần kiểm tra                                                                                                                                                    | Trạng thái                                          |
| ---------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| 2026-10-14 | Backend 2             | BE-05/BE-06 location Socket, Redis presence và room contract                                                                                                                                                                                                 | Backend 1 cần nối Meetup membership port                                                                                                                                 | Chờ BE-08                                           |
| 2026-10-14 | Backend 2             | BE-07 `device_tokens`, FCM adapter, push outbox delivery                                                                                                                                                                                                     | Backend 1 dùng `MeetupFinalized.v1` khi BE-10 hoàn thành                                                                                                                 | Sẵn sàng                                            |
| 2026-10-15 | Backend 1             | BE-03 hoàn thành vòng đời Meetup và thành viên, kết nối MeetupLocationAdapter, phát realtime & push outbox events                                                                                                                                            | Backend 2 có thể join/read location theo active meetup                                                                                                                   | Sẵn sàng                                            |
| 2026-10-19 | Backend 1 / Backend 2 | BR-07/21: sau hạn mời khóa sửa thông tin và quản lý thành viên của organizer; thành viên vẫn rời/sửa preference trước khi chốt. Preference meetup thay toàn bộ profile, chỉ tag đã chọn được tính; danh sách rỗng trở về profile. Mời lại giữ preference cũ. | Backend 2 recommendation phải dùng `MeetupPreferenceReader`, không tự bổ sung tag thiếu từ profile hoặc gán `normal`; mobile phân biệt profile gợi ý và tag đã xác nhận. | Cần kiểm tra tích hợp khi triển khai recommendation |
| 2026-10-26 | Backend 2             | BE-13: candidate search dùng `MeetupCandidateSearchPort` và `MeetupLocationPort`, Google Places API (New), chưa có ETA/ranking/recommendationMode.                                                                                                           | Backend 1 giữ public reader của Meetup; mobile gọi endpoint candidate và không gửi tọa độ tâm tìm kiếm.                                                                  | Sẵn sàng, cần cấu hình Google Places                |
| 2026-11-02 | Backend 2             | BE-23: recommendation-run POST/GET trả persisted top-K có per-member ETA/explanation; full rank nằm trong DB và phát `RecommendationReady.v1` qua outbox.                                                                                                    | Mobile dùng `results`, không dùng candidate-only order; consumer realtime dedup theo `eventId`; vote giữ `runId` cho bước tích hợp sau.                                  | Sẵn sàng                                            |

## 8. BE-13 — Lấy địa điểm ứng viên

BE-13 lấy địa điểm ứng viên từ Google Places API (New) trước khi BE-14 tính ETA và BE-15 xếp hạng. Chức năng này không ghi `RecommendationRun`, không gọi Google Routes và không dùng `recommendationMode`.

### API

`POST /api/v1/meetups/:meetupId/recommendations/candidates`

API yêu cầu Bearer access token. Chỉ organizer của meetup đang `inviting` hoặc `choosing` có thể gọi.

Backend lấy `placeType` và `searchRadiusM` từ Meetup qua `MeetupCandidateSearchPort`. Tâm tìm kiếm là trung bình tọa độ đã được privacy-project cho organizer của các participant `accepted`, lấy qua `MeetupLocationPort`; client không gửi tọa độ tìm kiếm.

Điều kiện trước:

- Meetup có ít nhất hai participant `accepted`.
- Có ít nhất hai latest location còn hiệu lực và được phép dùng trong meetup.
- `GOOGLE_MAPS_API_KEY` đã cấu hình, không bị đưa vào client/log và Places API (New) được bật.

Response thành công:

```json
{
  "meetupId": "uuid",
  "placeType": "cafe",
  "searchedAround": { "latitude": 10.775, "longitude": 106.7 },
  "candidates": [
    {
      "providerPlaceId": "places/abc",
      "name": "Cafe Example",
      "categories": ["cafe", "food"],
      "latitude": 10.776,
      "longitude": 106.701,
      "formattedAddress": "District 1",
      "rating": 4.5,
      "openingHours": { "openNow": true }
    }
  ]
}
```

### Privacy, dữ liệu và giới hạn

- Location được đọc qua public API của context `locations`; mỗi mẫu được kiểm tra privacy và membership meetup trước khi dùng.
- API không trả location của từng participant, token hoặc GPS history.
- Google request chỉ yêu cầu các field candidate cần thiết: ID, display name, type, location của **địa điểm**, địa chỉ, rating và `openNow`.
- Không dùng `priceLevel`, Budget filter hay PricePenalty.
- Ảnh địa điểm chưa được trả ở BE-13 để tránh đưa server API key vào URL photo. Nếu cần ảnh, thêm endpoint proxy/adapter riêng sau.
- BE-13 không cần migration vì chưa lưu `PlaceSnapshot` hay `RecommendationRun`.

### Lỗi chính

| Code                                    | HTTP | Khi nào                                    |
| --------------------------------------- | ---: | ------------------------------------------ |
| `MEETUP_NOT_FOUND`                      |  404 | Meetup không tồn tại                       |
| `MEETUP_FORBIDDEN`                      |  403 | Caller không phải organizer                |
| `MEETUP_INSUFFICIENT_PARTICIPANTS`      |  400 | Có dưới hai participant accepted           |
| `RECOMMENDATION_INSUFFICIENT_LOCATIONS` |  400 | Có dưới hai location hợp lệ/được phép      |
| `PLACE_SEARCH_UNAVAILABLE`              |  503 | Chưa cấu hình key, Google lỗi hoặc timeout |

### Kiểm thử

- Organizer tìm candidate với hai location hợp lệ.
- Non-organizer, meetup đã chốt/hủy và meetup có dưới hai member bị từ chối.
- Location hết TTL, privacy không cho phép hoặc không có location làm request thất bại an toàn.
- Google response thiếu ID/tên/tọa độ bị loại; field không cần thiết không được yêu cầu.
- Google timeout/lỗi không làm thay đổi state Meetup.

## 9. BE-23 — Recommendation result

Mobile production dùng hai endpoint đồng bộ sau:

```http
POST /api/v1/meetups/:meetupId/recommendation-runs
Idempotency-Key: <requestId UUID v4>

GET /api/v1/meetups/:meetupId/recommendation-runs/:runId
```

POST chỉ trả `200` sau khi candidate, member feature, full rank, explanation, trạng thái `COMPLETED` và outbox row đã commit. GET chỉ đọc snapshot đã lưu; không gọi lại Google hoặc tính lại ranking. Cả hai trả `results` theo rank và chỉ chứa tối đa `effectiveK`; không trả mảng candidate/member-feature nội bộ hay raw provider order.

Contract đích là viewer-aware:

- `memberEtas[]` chỉ có `participantId`, `etaSeconds` và được trả cho mọi participant có quyền xem run.
- `viewerFeature` chỉ chứa matched tags và `travel/preference/placeQuality/memberUtility` của chính actor; organizer không được xem feature người khác.
- `groupUtility`, `candidateLeastMiseryUtility`, `rankingUtility` và feature của người khác vẫn được persist nội bộ nhưng không nằm trong public DTO.
- `opening.closingStatus`, `nextClosingAt`, `secondsUntilClose` và warning `CLOSING_SOON` là public vì đây là thuộc tính chung của địa điểm. Numeric closing penalty chỉ dùng nội bộ.

GET phải đổi từ requester-only sang membership-aware. Trước finalize, chỉ participant `accepted` đọc được. Sau finalize/kết thúc, participant thuộc snapshot và còn quyền history đọc được. Route này dùng cả trước và sau vote; không tạo route feature riêng. API finalize trả `runId` và `selectedCanonicalCandidateKey`, mobile gọi lại GET để xem kết quả cuối theo projection của chính actor.

Retry cùng key/payload của run `COMPLETED` trả đúng run và result đã lưu, không thêm row/event. Run `RUNNING` trả `409 RECOMMENDATION_RUN_IN_PROGRESS`; run `FAILED` trả lại failure code đã lưu. Nếu `scheduledAt` hiện tại khác snapshot, GET trả `STALE_CONTEXT` nhưng không sửa kết quả cũ.

## 10. Link mời meetup

Link mời là extension của BE-08, không thay thế lời mời trực tiếp theo account/FCM.

```http
POST   /api/v1/meetups/:meetupId/invite-links
GET    /api/v1/meetup-invites/:token/preview
POST   /api/v1/meetup-invites/:token/accept
DELETE /api/v1/meetups/:meetupId/invite-links/:linkId
```

- `POST` body là `{ "expiresAt": "ISO-8601", "revokePrevious": false }`; `expiresAt` phải ở tương lai và không vượt `invitationDeadlineAt`. `revokePrevious` mặc định `false`. Khi `true`, transaction thu hồi **mọi** link hiệu lực của meetup rồi tạo link mới; đây là rotate chính thức, không có endpoint rotate riêng.
- Token là opaque random secret entropy cao. Response create trả `{ id, inviteUrl, expiresAt, revokedAt: null }`; `inviteUrl`/raw token chỉ xuất hiện đúng lần này. PostgreSQL chỉ lưu `token_hash`, `meetup_id`, `created_by_id`, `expires_at`, `revoked_at`, `use_count`, timestamps và audit metadata cần thiết.
- Một link hiệu lực được nhiều actor khác nhau accept. `use_count` chỉ tăng khi actor lần đầu trở thành `accepted` qua link đó; retry/cùng actor đã accepted trả membership hiện có, không tăng count hoặc phát event mới. Preview công khai trả `{ title, scheduledAt, expiresAt }` và thêm `scheduleStatus: 'PENDING'` khi `scheduledAt` là `null`. Sau khi host chốt giờ, preview trả giờ chính thức. Preview không trả participant list, location, phiếu giờ hoặc preference. Accept yêu cầu JWT và kiểm state/deadline ở thời điểm commit.
- Rate limit theo token/IP/account; lỗi token dùng contract chống enumeration.
- Event `MeetupInviteLinkAccepted.v1` phát sau commit; không đặt raw token trong outbox/log/event.

Sau accept, FE tải meetup detail để đọc lựa chọn giờ và trạng thái hiện hành. Vote giờ và lưu preferences dùng hai thao tác độc lập. [Contract lịch 9.2](fe-integration/fe-api-integration.md#mục-92--bình-chọn-giờ-chốt-giờ-và-đóng-preferences-sớm)

Backend 9.3 dùng trạng thái `PENDING` cho meetup bắt đầu lại từ bình chọn giờ. Link hợp lệ vẫn dẫn đến cùng meetup. Preview giữ dữ liệu công khai tối thiểu. Sau khi accept, tải detail để nhận poll và vòng hiện hành. [Contract 9.3](13_implementation_plan.md#93-lưu-giờ-mới-cập-nhật-gợi-ý-và-bắt-đầu-lại)

Migration `1792420000000` thêm revision lịch, đợt phản hồi, snapshot của run và lưu input theo đợt. Backfill mặc định meetup revision `0`, đợt `1` và poll cũ đợt `1`. Run cũ thiếu snapshot revision tiếp tục đọc/replay, còn thao tác quyết định cần run mới. Triển khai schema trước backend tương thích. Chỉ đưa thao tác 9.3 vào FE khi các instance đều kiểm revision lịch và đợt. Giữ `MEETUP_TIME_POLL_CREATION_ENABLED=false` đến khi client đọc được trạng thái chờ giờ. Rollback bằng bản backend hiểu schema 9.3 và tắt mở poll mới. Down migration từ chối khi đã có revision mới hoặc lịch sử đợt để bảo toàn dữ liệu.

### Bàn giao schema và rollout lịch meetup 9.4

- Đã kiểm tra DB Neon lấy từ `.env`. `1792400000000` đã có. Áp `1792410000000` và `1792420000000` trong một transaction, từ 37 lên 39 migration. Kiểm tra sau commit thấy không còn pending và đủ 9 cột đối chiếu cho khóa sở thích, chốt poll, revision, đợt, snapshot và receipt. Diễn tập down chỉ trên Docker local.
- Trình tự phát hành: schema → tất cả backend instance đọc được `PENDING`, revision và đợt mới với cờ tạo poll tắt → Android hỗ trợ đọc meetup chưa có giờ và toàn bộ luồng lịch → xác nhận demo/rollback → quyết định bật cờ riêng. `.env.example` đặt `false`. Cấu hình `.env` hiện có giá trị `true` trước đợt này, nên phép thử chạy với biến môi trường `false`; trạng thái runtime đã deploy chưa được xác minh.
- Rollback ưu tiên tắt ghi poll mới và giữ backend/schema có khả năng xử lý poll đã tồn tại. Sau khi tắt, chạy lại kiểm tra preview, join, vote/chốt, lịch sử run và luồng một giờ. Nếu muốn lùi về build chỉ chấp nhận giờ khác null, kiểm kê meetup `PENDING`, mốc đóng sớm và các đợt/versioned trước. Hoàn tất hoặc xử lý chúng theo quy trình nghiệp vụ đã duyệt. Down guard bảo vệ dữ liệu; không ép giờ giả hoặc xóa lịch sử để qua guard.

## Bàn giao push lịch và chat (9.5)

- Migration `1792430000000` thêm `outbox_events.deliver_after`, index cho pending đến hạn, unique reminder theo meetup/revision và bảng `outbox_device_deliveries`. Migration này đã được áp dụng và kiểm tra trên Neon schema `public`.
- Migration `1792440000000` đổi tên bảng giao hiện có thành `notification_deliveries`. Đã áp dụng trên Neon `public` ngày 08/12/2026. PostgreSQL giữ nguyên ID vật lý của bảng, khóa chính và FK outbox. Bảng có 0 bản ghi trước và sau khi đổi, tên cũ đã biến mất, tổng cộng 41 migration đã áp dụng và không còn migration chờ. Lúc áp migration, Neon không có phiên client khác. Azure Compose dùng PostgreSQL riêng. Với môi trường đang chạy, dừng các worker còn dùng tên cũ trước khi áp migration đổi tên. Áp schema rồi khởi động bản backend tương ứng. Giữ `FIREBASE_ENABLED=false` trên test và dùng adapter giả cho các ca gửi. Phát hành phụ thuộc gate 9.4 và nghiệm thu Android.
- Smoke sau đổi tên đã chạy `TrackPushDelivery` trên Neon trong transaction rollback với FCM giả. Thiết bị đã giao được gọi một lần, thiết bị lỗi tạm thời được gọi hai lần. Kiểm tra sau rollback xác nhận cả outbox fixture lẫn trạng thái giao đều đã được dọn. Test `scheduling-push.integration-spec.ts` đi qua PostgreSQL, BullMQ, dispatcher, fake FCM và Socket giả để kiểm chứng push lịch và hai loại chat.
- Theo dõi tuổi row pending **đã đến hạn**, số failed theo event và số thiết bị delivered/invalid/disabled. Đối chiếu push chốt quán với nhắc đặt mới. Các row bị bỏ nhắc ghi mã lý do để phân biệt với thành công FCM. Nhắc tái kiểm tra trạng thái, giờ, revision và accepted membership trước lần gửi.
- Khi rollback sang bản còn dùng `outbox_device_deliveries`, dừng worker dùng tên mới, revert riêng `1792440000000` rồi khởi động bản cũ. Revert này chỉ đổi tên và giữ lịch sử. Rollback toàn bộ 9.5 ưu tiên dừng phát push mới và giữ schema/worker hiểu dữ liệu 9.5. Nếu phải dừng FCM, cân nhắc tác động cấu hình chung lên push hiện có và việc kết quả `disabled` là terminal. Drain hoặc cách ly backlog 9.5 trước khi dùng worker cũ. Down migration bảo vệ lịch sử bằng cách từ chối khi có event mới hoặc trạng thái giao đã lưu; chỉ revert trên schema sạch.
- Android kiểm trên hai vai trò và nhiều thiết bị: chốt/đổi/hủy/nhắc mở detail, chat mở đúng conversation, reconnect lấy dữ liệu hiện tại, một `messageId` cập nhật một lần khi cả Socket lẫn push cùng đến. Lặp ở foreground, background và cold start. E2E rời sau khi chốt thuộc 9.6. [Kết quả và gate](13_implementation_plan.md#95-thông-báo-lịch-và-nhắc-trước-buổi-gặp) · [Hợp đồng FE](fe-integration/fe-api-integration.md#push-lịch-và-chat-95)

## 11. QR kết bạn hybrid

Backend không sinh hoặc lưu bitmap QR; mobile mã hóa HTTPS universal/app link từ payload backend.

**QR hồ sơ ổn định** dùng public handle ngẫu nhiên/không chứa user ID nội bộ:

```http
GET  /api/v1/friends/qr-profiles/:publicHandle
GET  /api/v1/friends/public-handle
POST /api/v1/friends/public-handle/rotate
DELETE /api/v1/friends/public-handle
```

`public_handle` là cột `unique`, nullable ở `user_accounts`; không có bảng QR/profile riêng. Mobile gọi `GET /public-handle` để khôi phục handle hiện tại khi mở màn hình QR; response là `{ publicHandle: string | null }`, không tự tạo/rotate handle và có `Cache-Control: no-store`. Preview yêu cầu actor đăng nhập và chỉ trả `{ publicHandle, displayName, avatarUrl, friendship }`, không trả internal `userAccountId`. Chủ tài khoản có thể tắt/rotate handle; handle cũ không resolve sau rotate. Sau preview, mobile dùng `POST /api/v1/friends/requests` với `{ recipientPublicHandle: publicHandle }`; controller resolve handle qua public directory rồi gọi use case friendship hiện có. Scan không tự tạo friendship.

**QR tạm thời** dùng phiên Redis TTL:

```http
POST   /api/v1/friends/qr-sessions
GET    /api/v1/friends/qr-sessions/:token
DELETE /api/v1/friends/qr-sessions/:sessionId
```

Redis dùng key dẫn xuất từ token hash/HMAC, không dùng raw token làm key hoặc value. Key giữ owner, session ID, expiry và revoke state với TTL; không cần bảng QR riêng. Resolve chỉ trả `{ displayName, avatarUrl, friendship }` và không trả internal ID. Sau preview, mobile gọi `POST /api/v1/friends/requests` với `{ qrSessionToken: token }`; controller resolve token rồi gọi cùng friend-request service. Self/duplicate/pending/accepted/blocked/rate-limit dùng đúng rule BE-03. Token, email, số điện thoại, tọa độ và access token không được ghi log hoặc nhúng trong QR.

Backend implementation dùng use case đơn nhiệm cho từng thao tác public handle và QR session. Resolve/preview không gửi friend request; chỉ `POST /friends/requests` mới gọi `SendFriendRequestUseCase`. BE-33/BE-34 được kiểm chứng bằng PostgreSQL/Redis integration và HTTP E2E trong hai file `test/invite-links-friend-qr.*-spec.ts`.
