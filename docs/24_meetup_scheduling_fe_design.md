# Thiết kế giao diện mở rộng Meetup

Thiết kế trên Android cho các vai trò host, thành viên và bạn bè của tác giả bài đăng. Dùng dữ liệu mẫu để dựng prototype. Bàn giao dữ liệu và tích hợp sau khi BE triển khai từng mốc. [Tóm tắt tính năng](23_meetup_scheduling_summary.md) · [Thứ tự triển khai và tiêu chí nghiệm thu](13_implementation_plan.md#9-gói-mở-rộng-meetup-sau-cải-tiến-engine)

## Lịch hẹn và gợi ý địa điểm

Đối chiếu [contract backend 9.2](fe-integration/fe-api-integration.md#mục-92--bình-chọn-giờ-chốt-giờ-và-đóng-preferences-sớm) khi dựng màn hình. Đặt **Bình chọn giờ** và **Sở thích** trong hai khu vực riêng để mỗi khu vực có trạng thái và lệnh lưu độc lập.

| Màn hình                         | Thành phần cần thêm hoặc chỉnh                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tạo meetup**                   | Hai lựa chọn **Hẹn ngay một giờ** và **Bình chọn giờ rảnh**. Hẹn ngay dùng một bộ chọn ngày, giờ. Bình chọn dùng danh sách khung giờ có nút thêm/xóa. Cả hai nhánh có một bộ chọn **Hạn phản hồi**. Với poll, hạn này áp dụng cho chọn giờ và sở thích. Với một giờ, hạn chỉ áp dụng cho sở thích. Hiển thị lỗi cho giờ trùng, giờ đã qua, dưới hai lựa chọn trong poll và hạn phản hồi từ giờ hẹn hoặc lựa chọn sớm nhất trở đi. Phần hạn mời và hạn vote địa điểm có nhãn riêng ở nơi đang cấu hình.      |
| **Danh sách và chi tiết meetup** | Thẻ meetup ưu tiên ngày và giờ đã chốt. Khi chưa có giờ, hiện **Đang chọn giờ** và hạn bình chọn. Sau hạn, hiện **Chờ host chốt giờ**. Trên chi tiết, khối **Giờ hẹn** độc lập với khối **Địa điểm** để người dùng phân biệt hai quyết định.                                                                                                                           |
| **Xem trước link mời**           | Hiện giờ đã chốt hoặc **Đang chọn giờ**. Người nhận có thể tham gia khi link còn hợp lệ, kể cả khi đã hết hạn bình chọn giờ. Sau khi tham gia, mở chi tiết với thao tác bình chọn hoặc xem kết quả tương ứng. Với link hết hạn hoặc bị thu hồi, dùng trạng thái lỗi của luồng mời hiện có.                                                                             |
| **Bình chọn giờ** | Khi có poll, thành viên tự chọn nhiều khung giờ hoặc bỏ chọn. Lưu qua luồng vote giờ riêng; phần này không có nút AI Suggest. Sau hạn, hiển thị chỉ đọc và giờ đã chốt nếu có. Host xem tổng số phản hồi ở màn chốt. |
| **Sở thích** | Thành viên nhập tay hoặc chọn **Dùng AI gợi ý** khi tính năng khả dụng. Hiển thị bản nháp để xem, sửa và xác nhận. Nút lưu chỉ lưu sở thích. Có thể đặt hai phần trên cùng một màn hình, với trạng thái chưa lưu, đang lưu, đã lưu và lỗi riêng cho mỗi phần. |
| **Chốt giờ và sửa giờ**          | Host thấy **Chốt giờ** sau deadline, chọn một giờ còn hiệu lực rồi xác nhận. Nếu không có ai phản hồi, vẫn hiện các lựa chọn với số phiếu bằng 0. Sau khi đã có giờ, host có thể mở **Đổi giờ** trước khi chốt địa điểm. Nút **Lưu giờ** chỉ lưu lịch. Khi đã chốt địa điểm, hiển thị giờ ở chế độ chỉ đọc.                                                            |
| **Gợi ý địa điểm**               | Trước khi chốt giờ, giải thích **Chốt giờ hẹn để tìm địa điểm**. Khi có giờ chính thức, bật **Tìm địa điểm** sau hạn hoặc sau khi host đã xác nhận đóng sớm. Khi poll còn mở hoặc vòng sở thích còn mở sau khi đã có giờ, cho host thấy nút **Kết thúc thu thập sớm**. Nếu giờ đã đổi sau khi tạo lượt, hiện nhãn **Gợi ý theo giờ cũ**, khóa vote và chốt, và hiện nút **Cập nhật gợi ý** cho host. Thành viên thấy **Đang chờ host cập nhật gợi ý**. Khi chạy thành công, hiện danh sách theo giờ mới và lượt vote mới. |

### Hai lựa chọn của host trong 9.3

- **Cập nhật gợi ý.** Host có thể lưu giờ mới trực tiếp rồi chạy lại với input đã thu. Nếu host muốn cho sửa trước, mở vòng sở thích mới với input đã lưu.
- **Tạo mới.** Organizer thấy nút này trong phần gợi ý của meetup. Khi bấm, FE mở form trống để nhập các lựa chọn giờ và hạn phản hồi cho đợt mới. Hộp xác nhận nêu rằng gợi ý và phiếu quán hiện tại sẽ chuyển sang lịch sử, cả nhóm sẽ được mời vote giờ và gửi sở thích mới. Sau khi lưu, hiển thị **Đang chọn giờ**, mở hai khu vực lưu độc lập và hiện form sở thích của đợt mới. AI chỉ khả dụng trong khu vực sở thích. Cách chốt sau hạn hoặc đóng sớm theo 9.2.
- Sau reconnect, lấy chi tiết mới trước khi tiếp tục thao tác. Nếu màn hình cũ chứa lựa chọn chưa lưu, giữ bản nháp cục bộ để người dùng xem lại và xác nhận, đồng thời tránh gửi tự động vào đợt mới. Khi giờ mới đã chốt và hết hạn hoặc đã đóng sở thích, bật **Tìm địa điểm**. Backend trả phiên bản lịch, đợt và vòng sở thích để FE gắn với thao tác đang hiển thị. Chỉ bật vote quán khi run hiện hành đã hoàn tất.

### Tự chọn địa điểm

Organizer chọn **Gợi ý cho nhóm** hoặc **Tự chọn địa điểm**, rồi chọn **Giờ cố định** hoặc **Bình chọn giờ**. Với nhánh tự chọn, gõ từ khóa để nhận danh sách, mở một kết quả để xem rating và giờ mở cửa nếu có, rồi xác nhận nơi gặp. Meetup mới ở trạng thái `inviting`. Người có quyền xem thấy địa điểm ngay. Có thể đổi nơi trước khi organizer xác nhận **Chốt meetup**.

Với time poll, thành viên chỉ vote giờ. Organizer chốt giờ qua time poll rồi chốt meetup ở thao tác riêng. Sau khi chốt, dùng chung luồng nhắc hẹn, chat, chỉ đường và lịch sử. Kiểm thử cả hai cách chọn giờ khi cờ tạo poll của recommendation tắt. [Hợp đồng API của DIRECT](fe-integration/fe-api-integration.md#tự-chọn-địa-điểm-direct)

## Nội dung và trạng thái cần mockup

- **Kết thúc thu thập sớm khi poll còn mở**. Host chọn một giờ còn ở tương lai rồi xác nhận, ví dụ **Chốt 19:30 và kết thúc bình chọn giờ, thu thập sở thích ngay**. Sau thành công, hiển thị giờ chính thức và cho host bấm **Tìm địa điểm**. Nếu poll vừa hết hạn lúc gửi, tải lại chi tiết và chuyển sang **Chốt giờ**.
- **Kết thúc thu thập sớm khi đã có giờ**. Xác nhận rằng thành viên sẽ mất quyền gửi và sửa sở thích trong vòng này. Hiển thị **Đã kết thúc thu thập** sau khi lưu và cho host bấm **Tìm địa điểm**.
- **Trạng thái sở thích** — Phân biệt **Còn nhận sở thích**, **Đã hết hạn gửi sở thích**, **Đã kết thúc thu thập** và **Đã khóa sở thích**. Khi host mở vòng mới, hỏi hạn phản hồi mới và giữ dữ liệu đã nhập. Khi quay lại hoặc reconnect, lấy trạng thái mới nhất từ backend.
- **Xác nhận đổi giờ khi đã có gợi ý** — “Giờ hẹn sẽ đổi sang 21:00. Danh sách gợi ý và phiếu chọn địa điểm hiện tại sẽ hết hiệu lực. Bạn có thể cập nhật gợi ý sau khi lưu.” Nút chính là **Lưu giờ**.
- **Đã lưu nhưng chưa cập nhật gợi ý** — Giờ mới luôn nằm trên đầu màn. Nếu vẫn cho xem danh sách cũ, ghi rõ **Gợi ý cho 18:00** và hiển thị ở chế độ tham khảo. Khi đổi giờ nhiều lần, trạng thái vẫn là chờ cập nhật cho giờ mới nhất.
- **Đang chạy hoặc lỗi** — Phân biệt lỗi lưu giờ với lỗi cập nhật gợi ý. Nếu lượt trước đang chạy, thể hiện đang chờ và cho thao tác lại khi hệ thống sẵn sàng. Khi tìm lỗi, giữ giờ đã lưu, hiện lý do và nút **Thử lại**. Giữ chỉ báo khi tải lại hoặc quay lại màn hình.
- **Hạn thay đổi trong lúc thao tác** — Nếu hạn bình chọn giờ vừa qua, chuyển sang chỉ đọc và giải thích vì sao lựa chọn chưa lưu không được nhận. Nếu hạn vote địa điểm đã qua hoặc không phù hợp với giờ mới, đưa host tới trường đổi hạn hoặc bỏ hạn theo quy tắc hiện có.
- **Dễ đọc và thao tác** — Dùng cả chữ và biểu tượng cho trạng thái hết hạn, đang chạy và kết quả theo giờ cũ. Hiển thị ngày đầy đủ khi các lựa chọn khác ngày và ghi múi giờ ở nơi cần đối chiếu. Trên màn hình nhỏ, checkbox và nút chính cần có vùng chạm rõ ràng.

## Thông báo và thành viên

| Màn hình hoặc điểm vào   | Thiết kế cần bàn giao                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Push lịch hẹn**        | Mockup cho **Đã chốt giờ**, **Đã đổi giờ**, **Sắp tới giờ gặp** và **Meetup đã hủy**. Khi người dùng bấm push, chi tiết hiển thị giờ và trạng thái mới nhất. Test mở push cũ sau khi giờ đổi hoặc buổi gặp bị hủy.                                                                                                                                              |
| **Danh sách thành viên** | Host thấy người đã tham gia và số thành viên hiện tại. Danh sách **Chưa phản hồi / Đã từ chối** chỉ áp dụng cho lời mời đích danh. Người vào qua link xuất hiện khi đã tham gia.                                                                                                                                                                                |
| **Báo không tham gia**   | Thành viên thấy nút **Không tham gia nữa** khi địa điểm đã chốt. Hộp xác nhận nói rõ việc dừng chia sẻ vị trí theo buổi gặp. Dựng trạng thái đang gửi, gửi lỗi/thử lại và đã rời. Host thấy số người cập nhật. Thành viên và host thấy thông báo người rời.Với người đang mở bản đồ, minh họa marker liên quan biến mất và dừng trạng thái chia sẻ theo meetup. |

## Khoảnh khắc và newsfeed

| Mốc                | Màn hình và trạng thái cần thiết kế                                                                                                                                                                                                                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Album riêng**    | Thêm tab **Khoảnh khắc** trong chi tiết meetup, điểm vào từ lịch sử, danh sách bài và chi tiết ảnh. Dựng màn rỗng, đang tải, tải lỗi, bài đã xóa và mất quyền xem.                                                                                                                                                                                  |
| **Tạo và xóa bài** | Cho nhập chữ hoặc chọn nhiều ảnh, thêm caption tùy chọn, xem trước và bỏ từng tệp trước khi đăng. Dựng tiến độ từng tệp, lỗi một phần, thử lại, đang đăng và đăng thành công. Tác giả có menu **Xóa bài** kèm xác nhận.                                                                                                                             |
| **Newsfeed**       | Thiết kế tab **Bảng tin**, thẻ bài dùng chung với album, chi tiết bình luận, nút thích và chia sẻ link bài. Khi tạo bài, mặc định **Chỉ thành viên meetup**, tùy chọn **Thành viên và bạn bè của tôi**. Với người xem là bạn bè, tránh hiện chi tiết riêng của meetup. Dựng ca người nhận link thiếu quyền, tác giả xóa bài hoặc đổi đối tượng xem. |
| **Video**          | Mở rộng bộ chọn tệp hỗn hợp, thumbnail, tiến độ tải/đang xử lý, trình phát và lỗi video. Dùng số liệu mẫu khi prototype giới hạn tệp. Thông số phát hành theo bàn giao BE.                                                                                                                                                                          |

**Push chat 9.5.** Khi bấm push, mở chat meetup hoặc chat trực tiếp tương ứng rồi tải lịch sử. Kiểm thử người gửi không nhận push, chat meetup chỉ báo cho thành viên hợp lệ và chat trực tiếp chỉ báo cho người nhận. Cùng `messageId` từ Socket và push chỉ cập nhật tin nhắn một lần. Với push chốt giờ, đổi giờ, hủy, chốt quán hoặc nhắc giờ, mở chi tiết từ `meetupId` và tải trạng thái hiện tại. Nghiệm thu cả foreground, background và cold start, thông báo cũ hoặc khi vừa mất quyền. [Hợp đồng FE](fe-integration/fe-api-integration.md#push-lịch-và-chat-95)

| Ca Android 9.5 | Bằng chứng nghiệm thu |
| --- | --- |
| Chốt hoặc đổi giờ, hủy, nhắc | Bấm push ở background và cold start. Detail hiển thị giờ và trạng thái mới nhất kể cả khi bấm thông báo cũ. |
| Chat meetup | Thành viên nhận đúng thông báo, thiết bị khác của người gửi vẫn đồng bộ qua Socket. Mở đúng chat và xử lý trường hợp mất quyền trước lúc bấm. |
| Chat trực tiếp | Chỉ người nhận có push. `peerId` mở chat với người gửi, một tin chỉ xuất hiện một lần khi nhận qua cả Socket, push và lịch sử. |

Nghiệm thu đang chờ bản Android và thiết bị hoặc emulator; sử dụng fixture và lưu bằng chứng hai vai trò. Ca rời sau khi chốt quán được lặp lại ở 9.6.

## Ma trận nghiệm thu Android 9.4

Trạng thái hiện tại: chờ checkout hoặc bản cài Android và thiết bị/emulator. Các ca sau dùng dữ liệu fixture, hai tài khoản organizer và participant, và cùng backend test. Khi chạy, ghi build Android, backend commit, môi trường, thiết bị, kết quả và liên kết ảnh/video hoặc log đã ẩn thông tin nhạy cảm.

| Ca | Organizer | Participant và bằng chứng cần lưu |
| --- | --- | --- |
| Hẹn một giờ | Tạo có hạn sở thích, đóng sớm hoặc đợi hết hạn, tìm và chốt quán | Mở link, nhập sở thích, vote quán. Lặp với request legacy omit hạn. |
| Poll giờ | Chốt sau hạn và thử đóng sớm trên poll khác | Vote nhiều giờ, bỏ chọn, lưu sở thích ở khu vực riêng. Kiểm tra loading, lỗi và retry từng phần. |
| AI và reconnect | Đóng cửa sổ sở thích trong khi thành viên đang mở draft | Thử “Mình rảnh 19:30 và thích ăn pizza”; review/PUT chỉ lưu sở thích. Tải lại sau mất mạng, kiểm tra draft cũ và exact retry receipt. |
| Đổi lịch và cập nhật | Lưu giờ mới, sau đó bấm Cập nhật gợi ý | Deep link cũ vẫn xem được. Vote/chốt trên cũ bị khóa. Run mới có phiếu riêng. |
| Tạo mới | Form trống, mở poll mới, chốt giờ và bấm Tìm địa điểm | Cùng meetup ID, hiển thị Đang chọn giờ, poll và sở thích mới. Thử màn hình cũ và reconnect. |
| Tắt tạo poll | Thử tạo poll và Tạo mới sau khi tắt | Poll đã mở vẫn đọc, mở link, vote và chốt được. Kiểm tra client giờ cố định. |

## Luồng prototype cần bàn giao

1. **Hẹn ngay** → nhận link → tham gia → host bấm **Tìm địa điểm**.
2. **Bình chọn giờ** → nhận link → tham gia → chọn nhiều giờ → hết hạn → host **Chốt giờ** → bấm **Tìm địa điểm**.
3. **Đã có đề xuất và phiếu chọn quán** → host **Đổi giờ** → **Lưu giờ** → cả hai vai trò thấy danh sách cũ mất hiệu lực → host **Cập nhật gợi ý** → danh sách mới và vòng vote mới.
4. **Tạo mới** → nhập khung giờ và hạn phản hồi → xác nhận mở poll mới → thành viên vote giờ và gửi sở thích mới → host chốt giờ và đóng sở thích → **Tìm địa điểm** → cả nhóm vote quán trên run mới.
5. **Các trạng thái biên** → người vào muộn, chưa ai phản hồi, đang chạy lượt cũ khi đổi giờ, cập nhật gợi ý bị lỗi và giờ đã khóa sau khi chốt địa điểm.
6. **Nhắc lịch và báo bận** → mở chi tiết từ push → thành viên báo không tham gia sau khi chốt → bản đồ cập nhật → host thấy danh sách mới.
7. **Album** → mở từ chi tiết → đăng bài chữ hoặc nhiều ảnh → mở lại từ lịch sử → xóa bài của mình.
8. **Newsfeed và video** → tác giả chọn đối tượng → bạn đủ quyền thích, bình luận, chia sẻ → người nhận link thấy trạng thái phù hợp → luồng video tải, xử lý, phát và thử lại.
