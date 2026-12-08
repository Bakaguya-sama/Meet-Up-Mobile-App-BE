# Contract realtime, outbox và notification

**Mở rộng đã lập kế hoạch.** Thay đổi lịch và rời sau khi chốt đi qua outbox/realtime sau commit. Quyền fanout khi người dùng đang mở bản đồ được kiểm thử ở mốc rời meetup. Bảng contract bên dưới phản ánh hành vi đã triển khai. [Roadmap hiện hành](../13_implementation_plan.md#95-thông-báo-lịch-và-nhắc-trước-buổi-gặp)

## Quy ước chung

- Mọi integration event đều dùng tên có phiên bản, ví dụ `VoteUpdated.v1`.
- `eventId` là UUID và là idempotency key phía consumer. Consumer phải bỏ qua event đã xử lý.
- `occurredAt` là ISO-8601 UTC. Không truyền access/refresh token, device token, latitude/longitude chính xác, GPS history, tên thật không cần thiết hoặc AI payload thô.
- Event được lưu vào `outbox_events` trong **cùng PostgreSQL transaction** với thay đổi nghiệp vụ. Worker BullMQ chỉ phát side effect sau commit.
- Thất bại delivery được retry tối đa 5 lần với exponential backoff. Lỗi lưu ở outbox đã được rút gọn, không chứa payload nhạy cảm.

## Socket rooms và lỗi

| Contract             | Giá trị                                             |
| -------------------- | --------------------------------------------------- |
| Meetup room          | `meetup:{meetupId}`                                 |
| User room            | `user:{userId}`                                     |
| Lỗi xác thực         | `UNAUTHORIZED`                                      |
| Lỗi quyền            | `FORBIDDEN`                                         |
| Meetup               | `MEETUP_NOT_FOUND`, `MEETUP_INACTIVE`               |
| Payload              | `INVALID_EVENT_PAYLOAD`, `EVENT_SCHEMA_INVALID`     |
| Idempotency/delivery | `EVENT_ALREADY_PROCESSED`, `OUTBOX_DELIVERY_FAILED` |

### BE-11 chat delivery

- `meetup:chat-message` là realtime delivery của `MeetupChatMessageCreated.v1` sau khi message đã commit. Payload bền chỉ gồm `conversationId`, `messageId`, `meetupId`, `senderUserId` cùng metadata event; không chứa text, attachment metadata hoặc signed URL. `eventId = message.id`; mobile de-duplicate theo `messageId` rồi đọc HTTP history để lấy nội dung và URL ký mới.
- Server **không** phát chat vào `meetup:{meetupId}`. Repository chọn và khóa accepted conversation members trong cùng transaction insert message/outbox, sau đó worker fan-out reference vào từng `user:{userId}`. Vì vậy leave/remove đồng thời và socket cũ không làm former member nhận message mới.
- PostgreSQL trigger từ chối insert khi sender không còn `accepted` hoặc meetup không active. Member `left`/`removed` được HTTP history giới hạn `sentAt <= leftAt`, không được gửi hoặc nhận event mới. Failure của fan-out chỉ log warning; message đã persist vẫn đọc được qua HTTP.

### Direct chat

- 9.5 bổ sung push cho chat meetup đến thành viên còn quyền đọc, trừ người gửi, và cho chat trực tiếp chỉ đến người nhận hợp lệ. Giữ nguyên recipient và payload Socket. Push có ID delivery riêng và liên kết với Socket qua `messageId`. [Contract push](notifications_api.md#outbox-và-fcm)
- `direct:chat-message` là realtime delivery của `DirectChatMessageCreated.v1` trong outbox sau khi message đã commit, phát đến `user:{senderUserId}` và `user:{recipientUserId}`. Payload reference gồm `messageId`, `conversationId`, `senderUserId`, `recipientUserId`; `eventId = message.id`. Mobile lấy content/attachment URL qua HTTP.
- HTTP send và PostgreSQL trigger đều yêu cầu friendship `accepted`. Sau unfriend/block, không gửi mới nhưng hai participant của conversation đã tồn tại vẫn đọc lịch sử qua `GET /api/v1/chats/direct/:peerId/messages`; không có event mới để fan-out.

Room chỉ là routing. Gateway ở BE-06 vẫn phải xác thực JWT khi handshake và kiểm tra membership/trạng thái meetup trước khi join hoặc phát event.

## Integration event schemas

| Event                    | Trường bổ sung ngoài `eventId`, `eventName`, `occurredAt`                        |
| ------------------------ | -------------------------------------------------------------------------------- |
| `MeetupMemberChanged.v1` | `meetupId`, `userId`, `membershipStatus`                                         |
| `PreferenceUpdated.v1`   | `meetupId`, `participantId`                                                      |
| `LocationUpdated.v1`     | `ownerId`, `meetupId?`, `location.visibility` (`exact`, `approximate`, `hidden`) |
| `RecommendationReady.v1` | `meetupId`, `runId`, `placeIds`, `strategy` (`exact`, `batched`)                 |
| `VoteUpdated.v1`         | `meetupId`, `runId`, `placeId`, `voteCount`                                      |
| `MeetupFinalized.v1`     | `meetupId`, `runId`, `placeId`, `canonicalCandidateKey`, `scheduledAt`          |
| `MeetupInviteLinkAccepted.v1` | `meetupId`, `participantId`, `inviteLinkId`                                 |
| `MeetupChatMessageCreated.v1` | `conversationId`, `messageId`, `meetupId`, `senderUserId`                   |
| `DirectChatMessageCreated.v1` | `conversationId`, `messageId`, `senderUserId`, `recipientUserId`            |
| `MeetupTimeConfirmed.v1`, `MeetupScheduleChanged.v1` | `meetupId`, `scheduledAt`, `scheduleRevision`; realtime và push có ID delivery riêng. |
| `MeetupReminderDue.v1` | Push-only. Worker đọc lại quyền và trạng thái từ Meetups. |
| `NearbyFriendDetected.v1` | `friendId`; push-only, recipient nằm trong metadata outbox                    |

`LocationUpdated.v1` chỉ truyền trạng thái location đã được project cho người xem; event contract không có trường tọa độ.

Producer BE-23 chỉ phát `RecommendationReady.v1` sau khi transaction hoàn tất run đã commit. `placeIds` giữ đúng thứ tự top-K đã persist; `strategy` mô tả cách thực thi Route Matrix (`exact` hoặc `batched`) và v1 không phát `clustered`. Retry cùng recommendation request không tạo event mới. Consumer phải lưu/dedup `eventId` trước khi tạo side effect để delivery retry không tạo tác dụng trùng.

`MeetupInviteLinkAccepted.v1` chỉ phát sau khi membership commit. Event dùng ID nội bộ của link để audit, tuyệt đối không chứa raw invite token, token hash hoặc URL đầy đủ. QR kết bạn không tạo event riêng; nó kết thúc bằng friend-request flow hiện có.

## Push deep-link data

Payload meetup finalized:

```json
{ "type": "meetup.finalized", "meetupId": "uuid", "placeId": "uuid" }
```

Backend không phát URI deep-link. Mobile map `type` sang screen/router của chính ứng dụng. Danh sách recipient được lưu tách riêng ở metadata delivery của outbox, không nằm trong integration event.

Payload nearby có đúng hai trường:

```json
{ "type": "nearby.friend", "friendId": "uuid" }
```

`NearbyFriendDetected.v1` không được publish realtime và không có tọa độ, exact distance hoặc địa chỉ.

## Friend Live Location

Friend Live Location is independent from meetup location. REST or Socket `location:update` uses the same `PublishLocationUseCase`, writes only the latest sample to Redis (`location:{ownerId}`, TTL 300 seconds), then verifies accepted friendship, active accounts, owner opt-in, sharing mode, expiry and selected-friend policy **per viewer** before user-room fan-out. It never broadcasts an unprojected location.

| Event | Direction | Payload | Rule |
| --- | --- | --- | --- |
| `friend:location:updated` | server → `user:{viewerId}` | `{ ownerId, location: { latitude, longitude, accuracy, recordedAt } }` | Location is projected independently; approximate policy rounds it before emit. |
| `friend:location:unavailable` | server → `user:{viewerId}` | `{ ownerId, reason: 'privacy_revoked'\|'friendship_removed'\|'blocked'\|'expired' }` | Client removes marker; payload has no location. |

Updates are throttled: at least ten seconds since the previous fan-out or at least 25 metres movement. No GPS is written to PostgreSQL, outbox, FCM, audit, metrics or structured logs. Reconnect uses `GET /api/v1/friends/live-locations`; FE also expires local markers after 300 seconds. Unfriend emits unavailable to both users. Privacy revocation notifies accepted friends; authorization is rechecked for every snapshot and delta.

## Firebase trong giai đoạn này

`FIREBASE_ENABLED=false` là mặc định. Adapter FCM trả `disabled` khi test với cấu hình này. Test luồng retry dùng FCM giả. Bản phát hành dùng `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` và `FIREBASE_PRIVATE_KEY` từ secret manager theo [quy trình bàn giao 9.5](../11_backend_integration_handoff.md#bàn-giao-push-lịch-và-chat-95).

## BE-05: latest location

- Sample được nhận qua `PublishLocationUseCase`; REST `POST /api/v1/locations` chỉ là kênh kiểm thử trước khi BE-06 gọi cùng use case từ Socket `location:update`.
- Server kiểm tra latitude/longitude hữu hạn và đúng biên, accuracy không âm/hữu hạn, `recordedAt` không ở tương lai và chưa quá 5 phút.
- `LocationAccessService.requirePublish()` luôn chạy trước khi ghi, do đó privacy thay đổi có hiệu lực ở lần publish kế tiếp.
- Chỉ Redis giữ exact latest sample tại `location:{ownerId}`, TTL 300 giây. PostgreSQL, outbox và log không có tọa độ.
- Mỗi viewer phải lấy sample qua `GetLatestLocationQuery`, vốn gọi `projectForViewer()` riêng cho viewer đó. Khi BE-06 phát Socket, gateway phải lặp theo viewer được authorize; không được broadcast exact sample chung cho room.
- Chưa có public contract của Meetups nên `MeetupLocationAdapter` từ chối toàn bộ read/publish có `meetupId`. Adapter này sẽ được thay bằng public membership/status adapter của BE-08.
