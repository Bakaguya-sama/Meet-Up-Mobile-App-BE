# Kế hoạch kiểm thử và demo MeetUp

## Kịch bản demo bắt buộc

1. Ba máy đăng nhập, gửi/nhận lời mời bạn bè.
2. Người A tạo meetup cà phê lúc 19:00, mời B và C.
3. B chấp nhận meetup và đã bật chia sẻ vị trí trong hồ sơ. C chấp nhận nhưng tắt chia sẻ vị trí trong hồ sơ để cho thấy hệ thống báo thiếu dữ liệu.
4. A và B bật vị trí. A di chuyển hoặc giả lập vị trí; B thấy ghim A đổi trong vài giây và có thời điểm cập nhật.
5. A tìm địa điểm. App giải thích chưa thể tính cho C, nhưng vẫn xếp hạng dựa trên A/B theo quy tắc đã nêu.
6. B bật vị trí, tìm lại. Top 5 hiện Avg ETA, Max ETA, ETA từng người, giá/rating/giờ mở.
7. Cả nhóm vote, A chốt, cả ba nhận thông báo và mở dẫn đường.
8. A hủy hoặc kết thúc meetup. Kiểm tra B không còn nhận vị trí theo meetup và Redis key hết hạn/xóa.
9. Bật lọc đang mở cửa, lưu một nơi yêu thích, mở lịch sử meetup và dẫn đường.
10. Gửi tin nhắn trong chat meetup/direct với `clientMessageId`, retry cùng ID để xác nhận chỉ có một message/outbox; dùng outsider để xác nhận không đọc/gửi được. Xác nhận member meetup vào muộn đọc toàn bộ lịch sử, former member chỉ đọc đến `leftAt`, và unfriend/block chỉ chặn direct send mới chứ không xóa lịch sử cũ.
11. Bấm “Vì sao gợi ý?”. Kiểm tra lời giải thích nhắc ETA, loại địa điểm hoặc giờ mở nhưng không chứa tọa độ hay địa chỉ vị trí của thành viên.
12. Bật phát hiện bạn ở gần ở hai máy thử nghiệm. Kiểm tra chỉ khi cả hai cùng opt-in, accepted friend, privacy active, location dưới 5 phút và trong 3000 m mới có một thông báo; vẫn ở gần sau 2 giờ không phát lại, chỉ phát sau outside → re-enter.
13. Tạo meetup 21 người bằng dữ liệu thử nghiệm để kiểm tra Route Matrix chạy theo batch; tạo meetup trên 50 người để kiểm tra UI ghi rõ kết quả theo cụm.
14. Cho các thành viên chọn sở thích khác với profile và kiểm tra thứ hạng dùng preference trong meetup.

## Bộ test trọng tâm

| Nhóm | Tình huống | Kết quả mong đợi |
|---|---|---|
| Quyền | X cố xem vị trí Y khi Y không cấp quyền | API và socket không trả tọa độ; log có lý do từ chối |
| TTL | Vị trí không cập nhật hơn 5 phút | UI ghi “vị trí cũ”; xếp hạng yêu cầu xác nhận hoặc bỏ qua người đó |
| Meetup | Thành viên rời meetup | Không nhận thông báo/vote/địa điểm mới; backend ngừng phát vị trí vào room meetup |
| Vote | Một người đổi vote | Tổng vote giảm ở nơi cũ và tăng ở nơi mới, không tạo thêm vote |
| Recommendation | Một nơi có Avg ETA thấp nhưng Max ETA cao | Điểm công bằng có thể đẩy nơi đó xuống dưới |
| GPS | Từ chối quyền hoặc accuracy >100 m | Có hướng dẫn bật quyền/cảnh báo; không khẳng định vị trí chính xác |
| Mạng | Mất mạng lúc gửi vị trí | UI báo đang chờ; khi nối lại chỉ gửi latest location hợp lệ |
| Thông báo | Bấm notification “Place selected” | Mở đúng trang chi tiết meetup đã chốt |
| Bộ lọc | Places thiếu giờ mở | UI ghi “chưa có dữ liệu”, không tự suy đoán địa điểm đang mở |
| Chat | Retry, outsider, join muộn, leave/block đồng thời và attachment URL | Một message cho mỗi `clientMessageId`; quyền đọc đúng boundary; outbox chỉ có reference và signed URL chỉ xuất hiện trong HTTP response |
| AI | Kiểm tra payload gửi Gemini `gemini-2.5-flash-lite` | Chỉ aggregate facts đã persist; không có latitude/longitude, member feature/preference/utility thô, tên/email, token, lịch sử GPS |
| AI fallback | Dịch vụ AI lỗi hoặc timeout | App hiển thị lý do từ thuật toán, luồng vote vẫn dùng được |
| Bạn ở gần | Chỉ một người bật tính năng | Không có gợi ý hoặc tiết lộ vị trí của người còn lại |
| Chống làm phiền | Cùng một cặp ở gần liên tục | Một thông báo; hết 2 giờ vẫn không phát lại nếu chưa outside → re-enter |
| Quy mô meetup | 21–50 thành viên có vị trí hợp lệ | Request Route Matrix chia batch; kết quả không mất thành viên hợp lệ |
| Quy mô meetup lớn | Trên 50 thành viên | Có nhãn “ước lượng theo cụm”; top 3 được tính ETA chi tiết |
| Sở thích | Profile khác lựa chọn meetup | Điểm dùng preference trong meetup, profile chỉ có nhãn `profile_fallback` khi chưa chọn |
| Sở thích meetup | Thay đổi tag `high`, `normal`, `avoid` | Thứ hạng thay đổi theo preference meetup; profile chỉ dùng khi chưa chọn |

## Demo lịch hẹn sau cải tiến engine

1. Host tạo meetup một giờ, thành viên vào qua link và host chủ động tìm địa điểm theo giờ đã ghi.
2. Host tạo poll nhiều giờ. Thành viên vào qua link, chọn nhiều giờ và sửa trước hạn. Sau hạn, host chốt một giờ và bấm **Tìm địa điểm**. Một tài khoản khác vẫn có thể vào khi link còn hiệu lực nhưng màn hình bình chọn giờ chỉ đọc.
3. Nhóm vote quán theo lượt 18:00. Host lưu giờ mới 21:00. Cả nhóm thấy giờ mới và lượt cũ hết hiệu lực. Backend từ chối vote/chốt theo lượt cũ và chưa tạo lượt mới. Host bấm **Cập nhật gợi ý** để thấy danh sách mới, quán không phù hợp với 21:00 được đánh giá lại, và phiếu cũ không tính vào vòng mới.
4. Kiểm thử đổi giờ khi run đang chạy, đổi về giờ ban đầu, retry lưu hoặc tìm địa điểm, cập nhật thất bại, và từ chối sửa giờ sau khi chốt quán. Đo số run và lượt gọi provider. [Exit gate chi tiết](13_implementation_plan.md#9-gói-mở-rộng-meetup-sau-cải-tiến-engine)
5. Mở chi tiết từ push chốt/đổi giờ. Mô phỏng job nhắc cũ còn trong queue sau khi lịch đổi, meetup hủy hoặc kết thúc. Xác minh job bỏ gửi. Retry cùng phiên bản và kiểm người đã rời tại thời điểm gửi. [Exit gate thông báo](13_implementation_plan.md#95-thông-báo-lịch-và-nhắc-trước-buổi-gặp)
6. Sau khi chốt quán, một thành viên báo bận khi bản đồ đang mở. Host thấy số người giảm, địa điểm giữ nguyên. Kiểm không còn nhận/gửi vị trí theo meetup từ socket cũ hoặc socket mới, không nhận nhắc và không vào lại bằng link cũ. Kiểm riêng cài đặt chia sẻ bạn bè. [Exit gate rời meetup](13_implementation_plan.md#96-báo-không-tham-gia-sau-khi-chốt-địa-điểm)
7. Đăng bài chữ và bài nhiều ảnh. Giả lập một tệp upload lỗi, retry, xóa bài và mở lại album từ lịch sử. Kiểm quyền album/media của thành viên, người ngoài, người rời và người bị loại. Khi có newsfeed, kiểm bạn bè được phép và ca hủy kết bạn/chặn khi mở link. Khi có video, kiểm lỗi xử lý, phát và dọn dữ liệu. [Exit gate Khoảnh khắc](13_implementation_plan.md#97-album-khoảnh-khắc-riêng-theo-meetup)

## Dữ liệu cần ghi trong lúc test

Không lưu lịch sử GPS thật vào báo cáo. Chỉ lưu số liệu tổng hợp: thời điểm gửi/nhận event, số event mỗi chế độ, số request Places/Routes/AI, kết quả request bị chặn vì privacy, số gợi ý bạn ở gần đã bị giới hạn, thời gian trả recommendation và tỉ lệ test pass. Dùng tài khoản thử nghiệm và xóa dữ liệu sau buổi demo.
