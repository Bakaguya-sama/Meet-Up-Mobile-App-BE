# BE-07 — Thiết bị & FCM

## Bảo mật token

FCM registration token là dữ liệu nhạy cảm. Backend chỉ nhận token qua HTTPS, mã hóa AES-256-GCM trước khi lưu và không trả token trong response, event, error hoặc log. `DEVICE_TOKEN_ENCRYPTION_KEY` phải là khóa 32 byte được mã hóa Base64 và được giữ ngoài Git.

Để phát hiện token trùng mà không lưu plaintext, bảng `device_tokens` giữ thêm HMAC-SHA-256 của token. Cùng token đăng ký lại sẽ được gán cho account hiện tại, nhằm xử lý trường hợp người dùng đăng xuất rồi đăng nhập account khác trên cùng thiết bị.

## API

Mọi endpoint yêu cầu `Authorization: Bearer <accessToken>`.

| Method | Path                                | Body                          | Kết quả      |
| ------ | ----------------------------------- | ----------------------------- | ------------ |
| POST   | `/api/v1/notifications/devices`     | `{ token, platform: "android" | "ios" }`     | `201 { id }` |
| PUT    | `/api/v1/notifications/devices/:id` | `{ token, platform }`         | `200 { id }` |
| DELETE | `/api/v1/notifications/devices/:id` | —                             | `204`        |

`id` là UUID opaque để mobile lưu cục bộ. Không truyền token qua URL. Cập nhật/thu hồi token của account khác trả lỗi quyền truy cập.

## Outbox và FCM

Outbox worker chỉ gửi push sau khi transaction nghiệp vụ đã commit. BullMQ retry tối đa 5 lần với exponential backoff; `attempt_count`, `last_error` và trạng thái outbox ghi lại lần giao hàng. Lỗi Firebase chỉ được đổi thành thông báo tổng quát trước khi đi vào outbox để không lộ thông tin token/provider.

| Event outbox | `data.type` | Người nhận và thời điểm |
| --- | --- | --- |
| `MeetupTimeConfirmed.v1` | `meetup.time_confirmed` | Invited và accepted trừ organizer, khi poll chốt thường hoặc chốt sớm. |
| `MeetupScheduleChanged.v1` | `meetup.schedule_changed` | Invited và accepted trừ organizer, khi giờ chính thức thực sự đổi. |
| `MeetupCancelled.v1` | `meetup.cancelled` | Invited và accepted trừ organizer, khi hủy. |
| `MeetupFinalized.v1` | `meetup.finalized` | Accepted trừ organizer khi chốt từ recommendation. |
| `MeetupFinalized.v2` | `meetup.finalized` | Accepted trừ organizer khi chốt meetup `DIRECT`. Event có `placeSelectionMode`, `provider`, `providerPlaceId` và `scheduledAt`. Push dùng `meetupId` để mở detail. |
| `MeetupReminderDue.v1` | `meetup.reminder` | Accepted tại lúc đọc lại trạng thái để gửi, gồm organizer. |
| `MeetupChatMessageCreated.v1` | `chat.meetup_message` | Thành viên đủ quyền chat tại lúc gửi tin và lúc giao push, trừ người gửi. |
| `DirectChatMessageCreated.v1` | `chat.direct_message` | Chỉ người nhận, nếu cuộc trò chuyện còn khớp và friendship vẫn accepted. |
| `MomentCommentCreated.v1` | `moment.comment` hoặc `moment.comment_reply` | Tác giả bài khi có bình luận cấp đầu hoặc tác giả bình luận cha khi có reply. Bỏ qua khi trùng với người thực hiện. |

Các push chốt giờ, đổi giờ và nhắc giờ mang `meetupId` và `notificationId`. Push chat mang `conversationId`, `messageId`, `notificationId` và `meetupId` hoặc `peerId`. Hai kênh ghi trong cùng transaction lưu tin, có ID delivery khác nhau và cùng `messageId`. Nội dung FCM dùng câu chung. FE dùng các ID để điều hướng, lấy HTTP history và hợp nhất theo `messageId`. Xem [bảng điều hướng FE](../fe-integration/fe-api-integration.md#push-lịch-và-chat-95).

`deliver_after` giữ thời điểm đến hạn ở PostgreSQL. Khi host chốt quán trước `scheduledAt - 30 phút`, outbox ghi một lần nhắc theo `(meetupId, scheduleRevision)`; BullMQ dùng ID outbox làm job ID. Worker định kỳ đưa row đã đến hạn vào queue. Thiếu job Redis có thể phục hồi từ row SQL còn pending. Khi worker đến muộn, vẫn gửi nếu meetup còn `selected`, đã có địa điểm, revision và giờ khớp, và chưa tới giờ gặp. Worker ghi mã bỏ qua nếu context cũ hoặc đã hết hiệu lực.

Nhắc lịch và push 9.5 mới ghi kết quả trong `notification_deliveries` theo ID sự kiện và ID thiết bị. Trạng thái này phục vụ việc giao FCM và retry. Trạng thái kết thúc gồm `delivered`, `disabled` và `invalid_token`. Lỗi tạm thời cho retry; thiết bị đã có kết quả kết thúc được bỏ qua. Claim 2 phút ngăn hai worker cùng bắt đầu lần gửi trong cửa sổ claim. Worker chờ claim còn hiệu lực rồi kiểm tra lại. Nếu FCM đã nhận mà response hoặc lần ghi SQL bị mất, lần gửi sau khi claim hết hạn có thể lặp. `notificationId` ổn định cho lần retry; `delivered` ghi FCM chấp nhận, chưa xác nhận thiết bị đã nhận.

Các row outbox đã xử lý hoặc bỏ qua có trạng thái `delivered`; khi bỏ nhắc, `last_error` giữ mã `REMINDER_MEETUP_NOT_SELECTED`, `REMINDER_STALE_SCHEDULE`, `REMINDER_TIME_PASSED` hoặc `REMINDER_NO_ACCEPTED_RECIPIENTS`. Theo dõi row đến hạn còn pending, row failed và kết quả thiết bị theo nhóm trạng thái. Giữ token, nội dung chat và lỗi chi tiết từ provider ngoài dữ liệu delivery.

Khi Firebase trả `messaging/registration-token-not-registered` hoặc `messaging/invalid-registration-token`, token bị revoke và event vẫn có thể hoàn tất; retry sẽ không giúp token không còn hợp lệ. Các lỗi khác được ném lại để worker retry.

Push Moments mang `postId`, `commentId` và `notificationId`. Realtime dùng `moment:comment-created`. Cả hai kênh lấy dữ liệu từ outbox đã commit cùng bình luận.

Push chốt địa điểm theo recommendation (`v1`) gồm `meetupId` và `placeId`. Với `DIRECT` (`v2`), FE mở chi tiết theo `meetupId`, với payload như sau.

```json
{
  "type": "meetup.finalized",
  "meetupId": "uuid"
}
```

BE-18 dùng cùng pipeline outbox/BullMQ/FCM, với payload tối thiểu:

```json
{ "type": "nearby.friend", "friendId": "uuid" }
```

Hai outbox row recipient-specific được ghi trong một PostgreSQL transaction sau khi Redis đã claim pair transition. Payload không có tọa độ, địa chỉ, khoảng cách, token hoặc GPS history. `friendId` chỉ để mobile deep-link sang màn hình tạo meetup. Retry delivery dùng `eventId` của outbox và không tạo thêm business notification.

BE-07 chỉ là nền tảng gửi notification. Backend sở hữu Meetup/Vote/Nearby sẽ ghi outbox event và quyết định thời điểm gửi.
