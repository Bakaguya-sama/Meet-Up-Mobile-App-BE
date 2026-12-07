# Mở rộng Meetup sau cải tiến engine

**Hẹn giờ → tìm và chốt một điểm gặp → nhắc lịch → xem lại khoảnh khắc.** Các tính năng được triển khai sau khi bàn giao cải tiến engine.

## 1. Chọn giờ hẹn

Backend 9.2 bổ sung API bình chọn giờ, chốt giờ và kết thúc thu thập sớm. Tạo poll vẫn mặc định tắt trong giai đoạn tích hợp.

| Khi tạo meetup         | Nhóm sẽ làm gì?                                                                                                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hẹn ngay một giờ**   | Host nhập giờ hẹn và hạn gửi sở thích. Khi đến hạn, hoặc sau khi host xác nhận kết thúc thu thập sớm, host có thể bấm **Tìm địa điểm**.                                                                       |
| **Bình chọn giờ rảnh** | Host đưa từ hai lựa chọn và một hạn phản hồi chung cho chọn giờ và sở thích. Thành viên có thể thao tác hai phần trên cùng màn hình. **Bình chọn giờ** do thành viên tự chọn; **Sở thích** có thể nhập tay hoặc dùng AI Suggest rồi xem lại và xác nhận. Hai phần lưu riêng. Host có thể chọn một giờ để đóng cả hai phần trước hạn, hoặc đợi hết hạn rồi chốt giờ. Sau đó host bấm **Tìm địa điểm**. |

Link mời hiển thị **Đang chọn giờ** khi nhóm chưa chốt. Người vào sau hạn bình chọn vẫn có thể tham gia nếu link và đợt nhận thành viên còn mở. Giờ rảnh là thông tin để host quyết định. Thành viên vẫn có thể tham gia dù chưa phản hồi hoặc đã chọn giờ khác.

Khi poll còn mở, hộp xác nhận đóng sớm yêu cầu host chọn giờ và báo rõ cả hai phần sẽ chuyển sang chỉ đọc. Khi đã có giờ chính thức, hộp xác nhận chỉ đóng preferences. Khi cần thu tiếp, host mở vòng preferences mới với hạn mới. Giờ chính thức, lịch sử poll và sở thích cũ được giữ lại.

## 2. Đổi giờ hẹn

| Tình huống                 | Điều xảy ra sau khi lưu giờ                                                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chưa có gợi ý              | Giờ mới hiển thị ngay. Host bấm **Tìm địa điểm**.                                                                                                                                        |
| Đã có hoặc đang chạy gợi ý | Kết quả theo giờ cũ mất hiệu lực để bình chọn hoặc chốt địa điểm. Giờ mới vẫn được lưu ngay. Chỉ khi host bấm **Cập nhật gợi ý** và hệ thống sẵn sàng, engine mới tạo lượt theo giờ mới. |
| Đã chốt địa điểm           | Giờ hẹn được khóa trong bản đầu.                                                                                                                                                         |

**Ví dụ** — Nhóm đã xem gợi ý cho 18:00 và muốn dời sang 21:00. Host lưu 21:00, cả nhóm thấy ngay giờ mới và nhãn **Gợi ý theo giờ cũ**. Khi host bấm **Cập nhật gợi ý**, engine bắt đầu từ bước tìm địa điểm trong chính meetup đó và xếp hạng theo giờ mới. Lời mời, thành viên và sở thích đã nhập vẫn được giữ. Nhóm bình chọn lại địa điểm trên danh sách mới.

## 3. Hiện thông báo

- **Thông báo lịch** — Cả nhóm thấy giờ hẹn chính thức và nhận push noti khi host chốt hoặc đổi giờ. Sau khi đã chốt quán, app nhắc trước 30 phút. MeetUp bỏ lần nhắc nếu buổi gặp bị hủy hoặc lịch của lần nhắc đã cũ.
- **Thành viên rời sau đã chốt quán** — Thành viên có thể báo bận sau khi chốt quán. Host thấy số người cập nhật. Người đã rời dừng chia sẻ và xem vị trí theo meetup, đồng thời thôi nhận nhắc lịch. Địa điểm đã chốt vẫn được giữ.

## 4. Khoảnh khắc, kỷ niệm

| Mốc             | Trải nghiệm                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Album riêng** | Tab **Khoảnh khắc** có bài chữ hoặc nhiều ảnh, kèm caption nếu muốn. Tác giả xóa được bài của mình. Thành viên có quyền mở lại album từ lịch sử.         |
| **Newsfeed**    | Tác giả có thể mở quyền xem từng bài cho bạn bè của mình. Người có quyền có thể thích, bình luận và gửi link bài. Link mở đúng quyền xem của người nhận. |
| **Video**       | Bổ sung video vào bài và hỗ trợ kết hợp nhiều tệp ảnh/video sau khi album và feed ổn định.                                                               |

[Đặc tả nghiệp vụ](02_nghiep_vu_va_dac_ta.md#36-chọn-giờ-hẹn-và-cập-nhật-gợi-ý-địa-điểm) · [Roadmap và tiêu chí hoàn thành](13_implementation_plan.md#9-gói-mở-rộng-meetup-sau-cải-tiến-engine) · [Hướng dẫn thiết kế FE](24_meetup_scheduling_fe_design.md)
