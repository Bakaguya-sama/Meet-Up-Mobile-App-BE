# Nghiệp vụ và đặc tả chức năng MeetUp

## 1. Mục đích và phạm vi

MeetUp giúp một nhóm bạn chọn nơi gặp mặt thuận tiện hơn. Ứng dụng chỉ chia sẻ vị trí khi người dùng chủ động đồng ý. Hệ thống không giới hạn số thành viên meetup, nhưng engine gợi ý thay đổi cách tính theo quy mô để giữ được độ trễ và chi phí hợp lý.

## 2. Tác nhân

| Tác nhân | Vai trò |
|---|---|
| Người dùng | Đăng nhập, kết bạn, quản lý quyền vị trí, tạo hoặc tham gia meetup. |
| Người tạo meetup | Người dùng tạo meetup; có quyền mời, chỉnh sửa khi chưa chốt, chốt hoặc hủy. |
| Thành viên meetup | Nhận lời mời, xem đề xuất và vote. Vị trí được dùng khi thành viên đã bật chia sẻ vị trí trong hồ sơ. |
| Quản trị viên | Khóa tài khoản vi phạm, xem báo cáo và tình trạng dịch vụ. |
| Google Maps Platform | Trả địa điểm, giờ mở cửa, giá/rating và ETA tuyến đường. |
| Firebase Cloud Messaging | Gửi thông báo đẩy. |
| Dịch vụ AI | Viết lời giải thích ngắn cho kết quả gợi ý từ dữ liệu đã được tổng hợp. |

Người tạo meetup và thành viên meetup đều là Người dùng. Google Maps và Firebase là tác nhân ngoài hệ thống.

## 3. Luồng nghiệp vụ chính

### 3.1 Tạo và chốt meetup

1. Người tạo nhập tên, thời gian, loại địa điểm, bán kính và mời một hoặc nhiều người bằng lời mời trực tiếp hoặc liên kết mời có thời hạn.
2. Hệ thống tạo meetup ở trạng thái **Đang mời**, gửi thông báo.
3. Người được mời chấp nhận hoặc từ chối. Khi chấp nhận, họ chọn sở thích tạm thời cho meetup; profile chỉ dùng để điền sẵn khi họ chưa chọn. Nếu đã bật chia sẻ vị trí trong hồ sơ, vị trí hợp lệ tự được dùng cho meetup.
4. Khi có ít nhất 2 người tham gia và có đủ vị trí còn hiệu lực, người tạo bấm **Tìm địa điểm**. Engine luôn yêu cầu Route Matrix đầy đủ cho mọi thành viên hợp lệ; khi ma trận lớn, backend chia batch theo giới hạn provider nhưng không đổi sang ETA ước lượng theo cụm.
5. Hệ thống tìm địa điểm, lấy ETA và hiển thị tối đa 5 nơi cùng lý do xếp hạng. Địa điểm mở tại giờ meetup nhưng sắp đóng vẫn được giữ, được cảnh báo và chịu soft penalty nên có thể tụt hạng.
6. Thành viên vote. Đến hạn vote, người tạo chốt một nơi (hoặc hệ thống gợi ý nơi có nhiều vote nhất khi người tạo bấm chốt).
7. Hệ thống thông báo, meetup thành **Đã chốt**; mỗi người có thể mở Google Maps để đi.
8. Đến khi kết thúc hoặc hủy, hệ thống ngừng phát vị trí vào room meetup và chuyển trạng thái **Đã kết thúc** hoặc **Đã hủy**.

### 3.3 Chức năng mở rộng đã cam kết

Sau khi có danh sách đề xuất, người dùng có thể bật lọc “đang mở cửa”. Thành viên lưu địa điểm yêu thích, xem lịch sử meetup và mở dẫn đường tới nơi đã chốt. Mỗi meetup có phòng chat riêng; chỉ thành viên của meetup mới đọc hoặc gửi tin.

Người dùng có thể bật phát hiện bạn ở gần. Khi hai người là bạn bè, cùng bật tính năng và ở trong bán kính đã chọn, hệ thống chỉ gửi lời gợi ý tạo meetup. Thông báo không chứa tọa độ, địa chỉ hoặc vị trí chính xác của người kia.

Khi người dùng yêu cầu, hệ thống dùng điểm xếp hạng, ETA trung bình/lớn nhất, trạng thái mở cửa và sở thích để tạo lời giải thích ngắn. Dịch vụ AI chỉ nhận dữ liệu tổng hợp như “3 thành viên, Max ETA 15 phút”; không nhận latitude/longitude, lịch sử GPS hoặc tên thật.

### 3.5 Liên kết mời meetup và QR kết bạn

Người tạo meetup có thể tạo liên kết mời HTTPS/deep link để chia sẻ ngoài ứng dụng. Một link đang hiệu lực được **nhiều người khác nhau** dùng cho đến khi hết hạn hoặc bị thu hồi; retry của cùng actor không tạo membership hoặc lần dùng mới. Liên kết dùng token ngẫu nhiên có thời hạn và chỉ cho tham gia khi meetup còn nhận thành viên. Backend chỉ lưu hash của token; chuỗi token gốc chỉ xuất hiện trong URL trả cho người tạo. Tạo link mới với `revokePrevious=true` là thao tác rotate: trong cùng transaction thu hồi mọi link đang hiệu lực của meetup rồi tạo link mới. Lời mời trực tiếp theo tài khoản vẫn được giữ để gửi FCM cho người nhận cụ thể.

QR kết bạn dùng mô hình hybrid:

- **QR hồ sơ ổn định:** mã hóa URL chứa public handle không chứa email, số điện thoại hoặc user ID nội bộ. `public_handle` là cột unique, nullable trong `user_accounts`; không tạo bảng QR/profile riêng. Người quét xem hồ sơ công khai tối thiểu rồi chủ động bấm gửi lời mời kết bạn bằng handle, không nhận internal user ID. Chủ hồ sơ có thể tắt hoặc xoay public handle để vô hiệu QR cũ.
- **QR tạm thời:** mã hóa token ngẫu nhiên có TTL trong Redis cho tình huống gặp trực tiếp. Token chỉ resolve ra hồ sơ công khai tối thiểu sau khi người quét đăng nhập; hết hạn/thu hồi thì không dùng được. Kết quả cuối vẫn đi qua cùng luật tạo friendship hiện có.

Không lưu ảnh QR trong database. PostgreSQL chỉ lưu public handle và friendship; Redis chỉ giữ phiên QR tạm thời. Riêng link mời meetup cần bảng bền vững vì phải hỗ trợ thu hồi, hết hạn, audit và thống kê số lần dùng.

### 3.4 Sở thích meetup

Profile có thể lưu sở thích dài hạn để gợi ý trong form, nhưng giá trị điền sẵn không tự trở thành lựa chọn meetup nếu người dùng chưa xác nhận. Khi tạo hoặc nhận meetup, mỗi người có thể chọn một số tag hoạt động/bối cảnh với mức `high`, `normal`, `avoid`. Nếu đã chọn ít nhất một tag, chỉ những tag đã chọn được dùng; tag khác không tính và không lấy thêm từ profile. Nếu chưa chọn tag nào, dùng các tag đã lưu trong `UserPreference` làm `profile_fallback`. Không có tag trong cả hai nguồn thì không có preference để tính; không tự coi là `normal`. Xóa toàn bộ lựa chọn meetup sẽ trở lại fallback profile.

Mỗi participant có thể khai báo `budgetVnd` (số nguyên VND, 0–2.147.483.647) cho meetup. Đây là dữ liệu đầu vào riêng theo thành viên, được lưu cùng participant và chuyển nguyên trạng vào recommendation context; cách engine sử dụng ngân sách thuộc phần thuật toán riêng. AI chỉ tạo bản nháp tag/ngân sách từ text hoặc audio. Mobile phải cho thành viên xem và xác nhận trước khi lưu; AI không tự ghi preference. Nếu AI lỗi hoặc tắt, người dùng tiếp tục nhập thủ công. Bản nháp có session/revision do server quản lý, thời hạn tuyệt đối và chỉ xác nhận một lần; contract v2 và quy tắc giữ/đổi/xóa ngân sách nằm trong `22_places_budget_ai_preferences.md`.

Hệ thống dùng một thuật toán cố định: cân bằng Avg ETA, Max ETA, điểm sở thích meetup và rating. Tag `avoid` làm hạ điểm địa điểm không phù hợp nhưng không có chế độ xếp hạng do người dùng chọn.

### 3.2 Chia sẻ vị trí

1. Người dùng chọn chế độ `off`, `friends`, `selected_friends` hoặc `meetup_only` trong hồ sơ; có thể đặt thời hạn và bật vị trí gần đúng. Mặc định là `off`.
2. Ứng dụng xin quyền hệ điều hành trước khi bắt đầu.
3. Khi có GPS mới, app gửi tọa độ, độ chính xác và thời điểm gửi.
4. Backend xác thực, kiểm tra chế độ và thời hạn chia sẻ ở mỗi lần nhận/phát vị trí. Phần realtime lưu vị trí mới nhất vào Redis với TTL 5 phút; TTL không thay thế thời hạn đồng ý chia sẻ.
5. Chế độ `friends` yêu cầu bạn bè đã chấp nhận; `selected_friends` còn yêu cầu người xem thuộc danh sách được chọn, kể cả khi xem qua meetup. Chế độ `meetup_only` chỉ cho thành viên `accepted` của meetup còn hoạt động; mọi truy cập theo meetup đều phải kiểm tra thành viên ở backend. Vị trí gần đúng được làm tròn phía backend trước khi trả/phát.
6. Khi hết TTL, rời/hủy/kết thúc meetup hoặc tắt cờ chia sẻ trong hồ sơ, vị trí không còn được phát và bị xóa khỏi cache.

### 3.6 Chọn giờ hẹn và cập nhật gợi ý địa điểm

**Phạm vi sau cải tiến engine.** Host chọn **Hẹn ngay một giờ** hoặc **Bình chọn giờ rảnh** khi tạo meetup. Hẹn ngay ghi `scheduledAt`. Bình chọn tạo từ hai thời điểm khác nhau, có hạn trước lựa chọn sớm nhất. `scheduledAt` chỉ được ghi khi host chốt một lựa chọn còn ở tương lai sau deadline. Thành viên đã tham gia có thể chọn nhiều giờ, sửa hoặc bỏ chọn trước hạn. Tổng số phản hồi theo giờ giúp host quyết định. Host vẫn có thể chọn khi chưa có ai phản hồi.

Giờ hẹn, hạn mời, hạn bình chọn giờ và hạn vote địa điểm có ý nghĩa riêng. Trước khi chốt giờ, link mời vẫn cho xem trước với trạng thái **Đang chọn giờ** hoặc **Chờ host chốt giờ**. Người vào muộn được tham gia nếu link và hạn mời còn hiệu lực. Người chưa phản hồi hoặc chọn giờ khác vẫn là thành viên nếu đã tham gia.

Sau khi có giờ chính thức và đã đóng thu thập sở thích, host bấm **Tìm địa điểm**. Trong 9.3, trước khi chốt quán, host có thể lưu giờ mới trực tiếp rồi bấm **Cập nhật gợi ý** với input đã thu. Nếu muốn hỏi lại cả nhóm, host bấm **Tạo mới** để mở poll và vòng sở thích mới trên cùng meetup, chốt giờ rồi bấm **Tìm địa điểm**. Các lần lưu giờ hoặc mở đợt đều làm run theo ngữ cảnh cũ hết hiệu lực cho vote/chốt. Thành viên và lịch sử được giữ. Mỗi meetup có tối đa một run hiệu lực. [Roadmap và exit gate](13_implementation_plan.md#93-lưu-giờ-mới-cập-nhật-gợi-ý-và-bắt-đầu-lại)

**Hạn preferences theo vòng (backend 9.1).** Host đặt một hạn phản hồi khi tạo meetup mới ở cả hai nhánh. Hẹn ngay một giờ dùng hạn đó cho preferences. Nhánh bình chọn dùng cùng mốc cho bình chọn giờ và preferences vòng đầu. Thành viên có thể xem hai khu vực Bình chọn giờ và Sở thích trên cùng màn hình. Mỗi khu vực dùng thao tác lưu riêng. Ở phần **Bình chọn giờ**, thành viên tự chọn hoặc bỏ chọn từng giờ. Ở phần **Sở thích**, thành viên có thể nhập tay hoặc dùng AI Suggest để tạo bản nháp, xem lại và xác nhận trước khi lưu. AI Suggest không tạo, sửa hoặc xóa phiếu giờ. Xác nhận bản nháp sở thích không gửi kèm phiếu giờ. Tại hạn, phần tương ứng chuyển chỉ đọc. Hạn mời vẫn quyết định quyền tham gia và hạn vote địa điểm vẫn quyết định quyền vote quán.

Khi poll giờ còn mở, host có thể chọn giờ chính thức và xác nhận **Kết thúc thu thập sớm** để đóng bình chọn giờ và ngừng nhận sở thích ngay. Khi đã có giờ chính thức, thao tác này chỉ đóng vòng preferences hiện tại. Hộp xác nhận nêu rõ thành viên sẽ mất quyền sửa phần nào. Sau khi có giờ và preferences đã đóng, host chủ động bấm **Tìm địa điểm**. Hạn nhận thành viên và hạn vote địa điểm tiếp tục theo cấu hình, trừ khi host chỉnh chúng lúc chốt poll. Khi mở lại thu thập, host đặt hạn mới, giữ sở thích đã lưu và giữ poll đã đóng. Meetup legacy thiếu hạn tiếp tục theo luồng cũ trong rollout. [Chi tiết triển khai](13_implementation_plan.md#91-dữ-liệu-lịch-và-tương-thích)

### 3.7 Thông báo lịch và báo không tham gia

Push thông báo khi chốt hoặc đổi giờ mở chi tiết với trạng thái mới nhất. Sau khi chốt điểm hẹn, hệ thống nhắc trước 30 phút nếu còn ngoài cửa sổ nhắc. Lần nhắc được bỏ qua nếu lịch đã đổi, meetup bị hủy/kết thúc hoặc giờ gặp đã qua. Danh sách nhận được kiểm tra lúc gửi.

Thành viên đã tham gia có thể báo **Không tham gia nữa** sau khi chốt địa điểm. Người rời chuyển sang `left`, host thấy số thành viên cập nhật và địa điểm đã chốt được giữ. Người rời mất quyền đọc/gửi vị trí theo meetup, quyền nhận nhắc và quyền vào album theo membership. Chia sẻ với bạn bè và lịch sử chat tuân theo chính sách riêng đang áp dụng. Link mời mở chỉ cho biết ai thực sự tham gia. Trạng thái chưa phản hồi/từ chối dành cho lời mời đích danh.

### 3.8 Khoảnh khắc và newsfeed

Tab **Khoảnh khắc** là album riêng của meetup. Thành viên đủ quyền đăng bài có chữ, tệp hoặc cả hai và mở lại album từ lịch sử. Tác giả có thể xóa bài của mình. Mốc đầu hỗ trợ nhiều ảnh. Sau đó mở newsfeed và tương tác, rồi bổ sung video dùng cùng mô hình attachment.

Quyền mặc định là **Chỉ thành viên meetup**. Khi có newsfeed, tác giả có thể mở rộng từng bài cho **Thành viên và bạn bè của tôi**. Người đủ quyền có thể xem, thích, bình luận và chia sẻ link bài. Link bài và media áp dụng cùng điều kiện quyền. Bạn bè được xem bài có quyền theo bài, còn quyền vào chi tiết meetup hay album được kiểm tra riêng. [Thứ tự triển khai](13_implementation_plan.md#97-album-khoảnh-khắc-riêng-theo-meetup)

## 4. Quy tắc nghiệp vụ

| Mã | Quy tắc |
|---|---|
| BR-01 | Chỉ người dùng đã xác thực mới dùng chức năng bạn bè, vị trí và meetup. |
| BR-02 | Quan hệ bạn bè phải được chấp nhận trước khi gửi lời mời meetup hoặc xem vị trí theo quan hệ bạn bè. |
| BR-03 | Quyền xem vị trí được backend kiểm tra cho từng lần phát dữ liệu. Không tin cậy cờ quyền do mobile tự gửi. |
| BR-04 | Vị trí chỉ còn hiệu lực 5 phút. UI hiển thị thời điểm cập nhật; quá 5 phút là vị trí cũ. |
| BR-05 | Vị trí trong meetup yêu cầu thành viên `accepted`, meetup còn hoạt động và chế độ/thời hạn chia sẻ của chủ vị trí cho phép người xem. `selected_friends` vẫn giới hạn người xem trong meetup. Khi rời/hủy/kết thúc meetup, backend ngừng phát vị trí vào room đó. |
| BR-06 | Meetup cần ít nhất 2 thành viên chấp nhận và ít nhất 2 vị trí còn hiệu lực mới cho phép tìm địa điểm theo nhóm. |
| BR-07 | Người tạo chỉ được sửa thông tin, bộ lọc và quản lý lời mời/thành viên trước cả hạn mời và khi chưa chốt. Từ đúng thời điểm hạn mời, không sửa các nội dung đó, không mời thêm hoặc phản hồi lời mời; organizer vẫn có thể hủy. Trước khi chốt, thành viên đã chấp nhận vẫn có thể rời và thành viên invited/accepted vẫn có thể sửa preference của chính mình. Sau khi chốt, organizer không sửa meetup và có thể hủy hoặc kết thúc theo điều kiện của meetup. Khi được mời lại vào cùng meetup, thành viên giữ preference tạm thời đã lưu trước đó. Chỉ tạo, sửa hoặc xóa preference và budget khi vòng `COLLECTING`. Retry xác nhận AI gần nhất có thể trả receipt khi đã khóa vòng mà không ghi lại dữ liệu. Khi tạo run, hệ thống khóa vòng và chụp preference hiệu lực. Organizer có thể mở vòng mới trước finalize khi không có run đang chạy. Preference và budget được giữ, vote thuộc run cũ chỉ dùng cho lịch sử. Khi danh sách thành viên accepted thay đổi, cần mở vòng mới trước khi chạy lại. Xem Doc 13 Mục 8.1.2. |
| BR-08 | Mỗi thành viên có tối đa một vote trên mỗi run. Vote mới thay vote cũ của cùng run trước hạn vote. Vote trên run trước được giữ khi organizer mở vòng mới và không tính cho run mới. Organizer có thể đặt `voteDeadlineAt` khi tạo/cập nhật meetup; nếu bỏ trống thì không có hạn tự động và organizer chốt thủ công. |
| BR-09 | Người tạo quyết định cuối cùng. Nếu chọn theo đa số, hòa phiếu ưu tiên nơi có `Max ETA` thấp hơn, sau đó điểm tổng cao hơn. |
| BR-10 | Không lưu lịch sử GPS trong PostgreSQL ở MVP. Chỉ lưu latest location tạm thời trong Redis. |
| BR-11 | Dữ liệu vị trí có accuracy trên 100 m được gắn cảnh báo và không dùng để khẳng định người dùng đã đến nơi. |
| BR-12 | Thông báo chỉ gửi cho sự kiện liên quan: lời mời, địa điểm được chốt, nhắc giờ bắt đầu và thay đổi/hủy meetup. |
| BR-13 | Lọc đang mở cửa chỉ áp dụng khi Google Places trả dữ liệu giờ mở. Nếu thiếu dữ liệu, UI phải ghi rõ thay vì tự kết luận. |
| BR-14 | Địa điểm yêu thích và lịch sử meetup chỉ lưu thông tin meetup/nơi đã chọn. Chúng không lưu lịch sử tuyến đường hoặc GPS. |
| BR-15 | Chat chỉ dành cho thành viên của meetup. Khi thành viên rời hoặc bị remove, họ không gửi hoặc nhận tin mới; họ chỉ xem lịch sử có `sentAt <= leftAt`. Người chưa từng là member, declined hoặc meetup đã inactive không đọc/gửi chat. PostgreSQL cưỡng chế quyền gửi ngay khi insert để không có race giữa kiểm tra quyền và rời meetup. |
| BR-16 | Lời giải thích AI là thông tin tham khảo, không thay đổi thứ tự xếp hạng. Nó chỉ dùng dữ liệu tổng hợp đã lọc bỏ tọa độ và dữ liệu nhận diện không cần thiết. |
| BR-17 | Phát hiện bạn ở gần yêu cầu cả hai người cùng bật tính năng, là bạn bè và có vị trí còn hiệu lực. Hệ thống không tự bật chia sẻ vị trí vì tính năng này. |
| BR-18 | Gợi ý bạn ở gần được giới hạn tối đa một lần cho cùng một cặp trong 2 giờ để tránh làm phiền. |
| BR-19 | Meetup không giới hạn số thành viên. Chỉ thành viên có trạng thái tham gia và vị trí còn hiệu lực được dùng để tính recommendation. |
| BR-20 | Mọi candidate được xếp hạng phải có ETA hợp lệ cho mọi thành viên có location hợp lệ. Route Matrix chia batch theo giới hạn origin × destination của provider; số thành viên lớn có thể làm run bị từ chối/giới hạn bởi cost policy nhưng không được thay ETA thật bằng cluster estimate trong v1. |
| BR-21 | Nếu thành viên đã chọn ít nhất một tag meetup, chỉ các tag meetup đã chọn được tính; tag thiếu không tính, không mặc định `normal` và không fallback từng tag. Chỉ khi chưa chọn tag meetup nào mới fallback toàn bộ sang các tag đã lưu trong profile. Xóa toàn bộ lựa chọn meetup đưa thành viên về fallback profile. |
| BR-22 | Candidate `CLOSED` tại `scheduledAt` bị loại. Candidate vẫn `OPEN` nhưng sẽ đóng trong cửa sổ `closingSoonWindowSeconds` không bị loại; engine tính `closingRisk` có version, áp soft penalty vào ranking và trả warning `CLOSING_SOON`. Thiếu/không chắc giờ đóng không bị phạt như thể đã biết chắc. |
| BR-23 | Mọi thành viên được phép xem kết quả đều thấy ETA của mọi thành viên trong run. Preference, matched tags và utility chỉ được trả cho chính người đang gọi API; organizer không được xem feature riêng của người khác. Group utility/least-misery chỉ là dữ liệu nội bộ, không trả công khai vì có thể suy ra utility cá nhân ở nhóm nhỏ. |
| BR-24 | Sau khi vote/chốt, không tính lại feature và không cần endpoint feature mới. Thành viên dùng `runId` của kết quả vote/finalize để gọi lại GET recommendation run; backend dựng response theo actor từ snapshot bất biến. Người ngoài, người chỉ được mời hoặc bị từ chối không được đọc run. |
| BR-25 | Link mời meetup chỉ do organizer tạo/thu hồi, phải có hạn dùng không vượt `invitationDeadlineAt`, không chứa meetup ID nhạy cảm trong token và chỉ lưu `token_hash`. Một link hiệu lực được nhiều actor khác nhau dùng; cùng actor accept lại là idempotent và không tăng `useCount`. `POST` tạo link với `revokePrevious=true` atomically thu hồi mọi link hiệu lực trước khi tạo link mới. Accept yêu cầu đăng nhập và tuân state/deadline của meetup. |
| BR-26 | QR hồ sơ chỉ mở preview tối thiểu rồi dùng luồng gửi friend request hiện có; không tự kết bạn khi scan. `public_handle` unique/nullable ở `user_accounts`; preview và request QR dùng handle hoặc QR session token, không trả/nhận internal user ID. QR tạm thời dùng token entropy cao và Redis TTL. Cả hai loại đều áp dụng luật self/duplicate/block/rate-limit của friendship và không chứa email, số điện thoại, tọa độ hoặc access token. |
| BR-27 | Kế hoạch sau cải tiến engine. Poll và quyền tham gia là hai việc độc lập. Chỉ thành viên `accepted` được trả lời trước hạn. Host chốt một lựa chọn còn ở tương lai sau hạn, kể cả khi chưa có phản hồi. Chỉ tạo recommendation run khi có giờ hẹn chính thức. |
| BR-28 | Kế hoạch sau cải tiến engine. Thao tác đổi giờ riêng của host được phép trước khi chốt địa điểm, kể cả khi đã hết hạn mời. Các hạn phải phù hợp với giờ mới. Lưu giờ làm lượt cũ hết hiệu lực ngay, kể cả lượt đang chạy. Host chủ động tạo run mới qua **Cập nhật gợi ý** hoặc **Tìm địa điểm** sau đợt bắt đầu lại. Giữ phiếu cũ theo lượt để xem lại. Quy tắc sửa thông tin khác theo BR-07. |
| BR-29 | Thông báo chốt hoặc đổi giờ gửi sau commit. Khi chốt quán trước mốc 30 phút, tạo một lần nhắc theo phiên bản lịch. Chỉ giao khi meetup vẫn `selected`, có địa điểm, giờ còn ở tương lai và người nhận vẫn `accepted`. |
| BR-30 | Kế hoạch sau cải tiến engine. Thành viên `accepted` có thể tự rời meetup ở `selected`. Áp dụng lại trạng thái `left` và thời điểm rời. Quyền đọc/gửi vị trí theo meetup bị thu hồi và địa điểm cuối giữ nguyên. Link cũ không cấp lại quyền tham gia cho người đã rời. |
| BR-31 | Kế hoạch sau cải tiến engine. Quyền album được kiểm tra theo membership dù meetup đã kết thúc. Chỉ tác giả xóa bài của mình. Bài nhiều tệp chỉ xuất hiện khi tất cả tệp sẵn sàng. |
| BR-32 | Kế hoạch sau cải tiến engine. Newsfeed, bình luận, lượt thích, link bài và media đều kiểm tra quyền theo bài và trạng thái tình bạn/chặn hiện tại. Chia sẻ link không mở rộng đối tượng xem. Mỗi người có tối đa một lượt thích trên một bài. |

## 5. Công thức xếp hạng đơn giản

> **Trạng thái:** Công thức trong mục này là placeholder nghiệp vụ ban đầu, không phải thiết kế thuật toán đã chốt. Thiết kế có version, baseline, fairness ranking và lộ trình học từ feedback nằm trong `12_meetup_group_recommendation_engine.md`.

Với mỗi nơi `p`, hệ thống tính ETA của từng người bằng Google Routes. Điểm càng thấp càng tốt:

`Diem(p) = 0.50 × AvgETA + 0.35 × MaxETA + 0.20 × PhatNguyenVong - 0.05 × Rating`

- `AvgETA`: thời gian đi trung bình.
- `MaxETA`: thời gian đi lâu nhất của một người. Đây là phần bảo vệ sự công bằng.
- `PhatNguyenVong`: phạt khi loại địa điểm không đúng nhu cầu.
- `Rating`: điểm đánh giá chuẩn hóa 0–5.

`PhatNguyenVong` tính từ `MeetupMemberPreference`. Tag `high` có trọng số cao hơn `normal`; tag `avoid` hạ điểm địa điểm không phù hợp. Max ETA luôn được dùng để bảo vệ tính công bằng.

Engine hiện chưa áp dụng Budget filter hoặc PricePenalty. `priceLevel`/`priceRange` nếu có chỉ là metadata tham khảo của provider, không thay thế `budgetVnd` do participant nhập. Dataset địa điểm mẫu dùng OpenStreetMap để hỗ trợ tải/lưu hàng loạt; `primaryType` được suy ra từ tag OSM và không phải Google Places type.

Các trọng số đặt trong cấu hình backend để nhóm có thể thử nghiệm. UI phải hiển thị Avg ETA, Max ETA và ETA từng người. Candidate sắp đóng cửa được áp soft penalty có version theo thiết kế tại `12_meetup_group_recommendation_engine.md`; không được hard-filter chỉ vì `CLOSING_SOON`. UI không cần tiết lộ toàn bộ công thức cho người dùng cuối.

## 6. Đặc tả use case

### UC-01 Đăng ký và đăng nhập

**Tác nhân:** Người dùng.
**Điều kiện trước:** Chưa có phiên đăng nhập hợp lệ.
**Luồng chính:** Người dùng chọn Email hoặc Google, nhập/ủy quyền thông tin, hệ thống xác thực và tạo phiên JWT.
**Ngoại lệ:** Email đã tồn tại, thông tin không hợp lệ, Google OAuth bị hủy hoặc mạng lỗi.
**Kết quả:** Vào màn hình chính; chỉ token an toàn được lưu trên thiết bị.

### UC-02 Quản lý bạn bè

**Tác nhân:** Người dùng.
**Điều kiện trước:** Đã đăng nhập.
**Luồng chính:** Tìm theo tên/email, gửi lời mời; người nhận chấp nhận/từ chối; danh sách bạn bè cập nhật và có thông báo.
**Quy tắc:** Không thể tự kết bạn, không tạo lời mời trùng hoặc mời tài khoản đã bị khóa.
**Kết quả:** Có friendship được chấp nhận hoặc lời mời được đóng.

### UC-03 Thiết lập và chia sẻ vị trí

**Tác nhân:** Người dùng.
**Điều kiện trước:** Đã đăng nhập; có quyền hệ điều hành nếu muốn bật chia sẻ.
**Luồng chính:** Chọn một trong bốn chế độ chia sẻ, thời hạn tùy chọn và độ chính xác; app lấy GPS theo tần suất phù hợp; backend kiểm tra quyền từng yêu cầu, lưu TTL và phát tới đúng bạn bè/room meetup. Chi tiết API và ranh giới tích hợp tại `11_location_privacy_api.md`.
**Ngoại lệ:** Từ chối quyền GPS, GPS tắt, accuracy kém, mạng mất, hết thời hạn.
**Kết quả:** Người được phép thấy ghim vị trí và thời điểm cập nhật; người không được phép không thấy dữ liệu.

### UC-04 Xem bản đồ bạn bè

**Tác nhân:** Người dùng.
**Điều kiện trước:** Đã có ít nhất một bạn được phép chia sẻ.
**Luồng chính:** Mở bản đồ, hệ thống trả latest location được phép; app hiển thị ghim, độ chính xác và “cập nhật x phút trước”; nhận cập nhật socket.
**Ngoại lệ:** Vị trí cũ/hết TTL thì đổi nhãn, không giả vờ realtime.
**Kết quả:** Người dùng biết ai đang chia sẻ vị trí hợp lệ.

### UC-05 Tạo meetup và mời thành viên

**Tác nhân:** Người tạo meetup.
**Điều kiện trước:** Đã đăng nhập và có ít nhất một bạn bè.
**Luồng chính:** Nhập thông tin meetup, chọn bạn, xác nhận tạo; backend tạo trạng thái Đang mời và FCM gửi lời mời.
**Ngoại lệ:** Thời gian bắt đầu ở quá khứ, không có thành viên hoặc bán kính không hợp lệ. Không có giới hạn cứng số người được mời.
**Kết quả:** Meetup có danh sách mời và hạn phản hồi.

### UC-06 Phản hồi lời mời meetup

**Tác nhân:** Thành viên meetup.
**Điều kiện trước:** Có lời mời đang hiệu lực.
**Luồng chính:** Mở lời mời, xem thông tin, chọn Chấp nhận hoặc Từ chối; nếu chấp nhận, chọn/sửa sở thích tạm thời. Nếu cờ chia sẻ vị trí trong hồ sơ đang bật, vị trí hợp lệ tự được dùng cho meetup.
**Ngoại lệ:** Meetup đã hủy/đã chốt hoặc lời mời hết hạn.
**Kết quả:** Trạng thái thành viên được cập nhật realtime cho người tạo.

### UC-07 Gợi ý địa điểm cho nhóm

**Chế độ pilot E1.** Trong chế độ suy ra category từ preference, organizer điều phối và khởi chạy, với cùng trọng số sở thích như mọi participant accepted. Trước lúc khóa vòng, mỗi người có thể chọn nhiều nhóm hoặc nhánh activity qua form hay AI rồi xác nhận. Engine chọn nhánh tìm từ snapshot của nhóm trong giới hạn provider. Client hiện tại vẫn dùng contract filter hiện hành. Xem [Doc 13 Mục 8.3](13_implementation_plan.md#83-e1--taxonomy-và-ngưỡng-di-chuyển-cá-nhân). Cùng một lượt nhập có thể chọn nhiều nhóm cha và nhiều nhánh con, mỗi lựa chọn có level riêng. Việc mở nhóm trên giao diện chỉ hiển thị các lựa chọn con. Khi vòng COLLECTING, mỗi người có thể nhập và sửa ngưỡng di chuyển riêng. Vòng LOCKED chặn cập nhật mới và giữ snapshot cho run đang hoạt động. E1b đo ngưỡng trong shadow. Budget tiếp tục lưu riêng theo thành viên.



**Tác nhân:** Người tạo meetup; Google Maps Platform.
**Điều kiện trước:** Có tối thiểu 2 thành viên và 2 vị trí còn hiệu lực; meetup chưa chốt.
**Luồng chính:** Người tạo bấm tìm; backend đọc sở thích meetup, tính search-center medoid, lấy nơi ứng viên, chia Route Matrix theo batch khi cần, chấm điểm theo thuật toán có version và trả top 5. Candidate mở nhưng sắp đóng chịu soft penalty và có warning; candidate đóng tại `scheduledAt` bị loại.
**Ngoại lệ:** Thiếu vị trí, API giới hạn/lỗi, không tìm thấy nơi phù hợp.
**Kết quả:** Danh sách có tên, ảnh nếu có, rating, giờ mở cửa, Avg ETA, Max ETA, ETA từng người và lý do xếp hạng. Response cho một viewer chỉ chứa preference/utility của chính viewer đó.

### UC-08 Vote và chốt địa điểm

**Tác nhân:** Thành viên meetup, Người tạo meetup.
**Điều kiện trước:** Có danh sách đề xuất và meetup ở Đang chọn.
**Luồng chính:** Thành viên chọn một nơi; hệ thống phát số vote mới; hết hạn hoặc khi đủ phản hồi, người tạo chốt.
**Ngoại lệ:** Vote sau hạn, vote nơi không nằm trong danh sách hiện tại, người tạo không có quyền với meetup khác.
**Kết quả:** Địa điểm và thời gian được chốt, mọi thành viên nhận FCM.

Sau khi có kết quả, API vote/finalize trả `runId` và candidate được chọn. Mobile dùng cùng `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId` để xem lại ETA và feature của chính mình; không có route “feature sau vote” riêng và không recompute run.

### UC-09 Thiết lập sở thích meetup

**Tác nhân:** Người tạo meetup, Thành viên meetup.
**Điều kiện trước:** Meetup chưa chốt.
**Luồng chính:** Mỗi thành viên chọn tag hoạt động/bối cảnh với mức `high`, `normal` hoặc `avoid`. Profile có thể gợi ý form; chỉ tag được xác nhận mới lưu là lựa chọn meetup. Lưu thay thế danh sách tag đã chọn; danh sách rỗng xóa lựa chọn meetup.

**Ngoại lệ:** Không có lựa chọn meetup thì dùng `profile_fallback`; các tag không thuộc nguồn đang dùng không được tính.

**Kết quả:** Recommendation có dữ liệu preference rõ ràng, có thể giải thích được.

### UC-10 Dẫn đường và kết thúc meetup

**Tác nhân:** Thành viên meetup; Google Maps Platform.
**Điều kiện trước:** Meetup đã chốt.
**Luồng chính:** Người dùng bấm Dẫn đường để mở Google Maps; khi meetup kết thúc/hủy, backend ngừng phát vị trí vào room meetup và xóa cache phù hợp.
**Kết quả:** Meetup được lưu lịch sử, không còn phát vị trí theo meetup.

### UC-11 Lọc, yêu thích, lịch sử và dẫn đường

**Tác nhân:** Người dùng; Google Maps Platform.
**Điều kiện trước:** Đã đăng nhập; với dẫn đường, meetup đã chốt.
**Luồng chính:** Người dùng bật/tắt bộ lọc đang mở cửa; lưu/bỏ lưu địa điểm; xem lịch sử meetup; bấm Dẫn đường để mở Google Maps.
**Ngoại lệ:** Places không có giờ mở thì hiển thị “chưa có dữ liệu”; địa điểm đã đóng không bị ẩn nếu người dùng không bật lọc.
**Kết quả:** Người dùng kiểm soát bộ lọc và preference; có thể nhập ngân sách riêng cho meetup. Engine nhận budget nhưng quyết định lọc/xếp hạng thuộc phần thuật toán. Hệ thống không dùng `priceLevel` thay cho ngân sách thực.

### UC-12 Chat nhóm trong meetup

**Tác nhân:** Thành viên meetup.
**Điều kiện trước:** Là accepted member của meetup còn active để gửi/nhận tin; former member `left`/`removed` chỉ có quyền đọc đến `leftAt`.
**Luồng chính:** Mở phòng chat, gửi tin nhắn văn bản hoặc tối đa 5 tệp (ảnh, PDF, Office, văn bản và tệp nén trong allow-list; tối đa 10 MiB/tệp, 25 MiB/tin), nhận tin mới gần thời gian thực. Mobile sinh `clientMessageId` và giữ nguyên khi retry để server không tạo tin trùng. Tệp được xác minh extension/MIME/chữ ký, lưu riêng tư trên Cloudinary; API chỉ trả URL tải có hạn 15 phút. Antivirus/quarantine không thuộc v1. Server lưu message và outbox reference trong cùng transaction; worker fan-out sau commit vào `user:{userId}`, không broadcast qua meetup room có thể còn socket cũ. Participant được accepted sau có quyền đọc toàn bộ lịch sử trước lúc tham gia.
**Ngoại lệ:** Không phải member, declined, meetup inactive hoặc former member gửi tin thì bị từ chối; former member không thấy message sau `leftAt`; mạng mất thì HTTP vẫn đọc lại message đã lưu và UI báo trạng thái gửi.
**Kết quả:** Các thành viên trao đổi được về kế hoạch trong đúng meetup.

### UC-12A Chat riêng giữa bạn bè

**Tác nhân:** Hai tài khoản đã chấp nhận kết bạn.
**Điều kiện trước:** Friendship vẫn ở trạng thái `accepted`; mỗi message có văn bản hoặc tệp hợp lệ.
**Luồng chính:** Gửi/đọc lịch sử tại `GET/POST /api/v1/chats/direct/:peerId/messages`; mobile gửi `clientMessageId` ổn định qua mọi lần retry; message được lưu theo conversation chuẩn hóa cặp user và phát realtime reference `direct:chat-message` vào hai user room. Có thể gửi kèm tệp theo cùng giới hạn UC-12.
**Ngoại lệ:** Người lạ hoặc lời mời pending không thể gửi/đọc. Sau unfriend hoặc block, hai bên không thể gửi thêm hoặc tạo conversation mới nhưng vẫn chỉ đọc được lịch sử conversation đã tồn tại; PostgreSQL kiểm tra friendship khi insert để đóng race với thao tác unfriend/block.
**Kết quả:** Chỉ hai người bạn đã chấp nhận trao đổi được tin nhắn riêng.

### UC-13 AI giải thích đề xuất

**Tác nhân:** Người dùng; Dịch vụ AI.
**Điều kiện trước:** Đã có danh sách địa điểm đã chấm điểm.
**Luồng chính:** Người dùng bấm “Vì sao gợi ý?”; backend tạo dữ liệu tổng hợp đã bỏ tọa độ, gọi dịch vụ AI và trả 1–3 câu giải thích dễ hiểu.
**Ngoại lệ:** Dịch vụ AI lỗi hoặc quá thời gian chờ thì hiển thị lý do có sẵn từ thuật toán, ví dụ “Max ETA thấp hơn các nơi khác”.
**Kết quả:** Người dùng hiểu gợi ý mà dữ liệu nhạy cảm không rời khỏi hệ thống.

### UC-14 Phát hiện bạn ở gần

**Tác nhân:** Người dùng.
**Điều kiện trước:** Hai người là bạn bè, cùng bật tính năng, có quyền chia sẻ phù hợp và vị trí còn hiệu lực.
**Luồng chính:** Backend kiểm tra khoảng cách gần đúng theo ngưỡng người dùng chọn, áp dụng giới hạn 2 giờ và gửi thông báo “Bạn và một người bạn đang ở gần nhau. Tạo meetup?”.
**Ngoại lệ:** Một bên tắt quyền, vị trí cũ hoặc đã gửi gợi ý gần đây thì không gửi thông báo.
**Kết quả:** Có lời gợi ý theo ngữ cảnh mà không tiết lộ vị trí chính xác.

### UC-15 Quản trị tối giản

**Tác nhân:** Quản trị viên.
**Luồng chính:** Xem báo cáo, khóa/mở khóa tài khoản, xem số liệu người dùng/meetup và trạng thái dịch vụ.
**Kết quả:** Có công cụ xử lý vi phạm mà không làm phức tạp phần mobile.

### UC-16 Chia sẻ liên kết mời meetup

**Tác nhân:** Người tạo meetup, Người nhận liên kết.

**Điều kiện trước:** Meetup còn nhận thành viên; organizer đã đăng nhập.

**Luồng chính:** Organizer tạo link có hạn; backend trả raw URL một lần và lưu hash token. Link có thể được nhiều người dùng cho đến expiry/revoke. Người nhận mở link, đăng nhập, xem preview tối thiểu và xác nhận tham gia. Backend kiểm tra token, deadline, trạng thái meetup rồi thêm/chuyển participant sang `accepted` trong transaction; accept lại của cùng actor trả membership hiện có và không tăng `useCount`. Organizer có thể thu hồi hoặc rotate bằng cách tạo link mới với `revokePrevious=true`, thao tác này thu hồi mọi link hiệu lực trước đó trong cùng transaction.

**Ngoại lệ:** Token sai/hết hạn/đã thu hồi, meetup đã khóa/hủy/kết thúc, actor đã bị loại theo policy hoặc request vượt rate limit.
**Kết quả:** Người nhận tham gia meetup qua link nhưng mọi luật membership hiện có vẫn được giữ; không lộ danh sách thành viên hoặc vị trí trong preview công khai.

### UC-17 Kết bạn bằng QR hybrid

**Tác nhân:** Người dùng tạo QR, Người dùng quét QR.

**Điều kiện trước:** Hai bên đã đăng nhập khi gửi lời mời kết bạn.

**Luồng chính:** Với QR hồ sơ, app mã hóa public profile URL; người quét xem preview tối thiểu rồi gửi request với `recipientPublicHandle`, không phải internal ID. Với QR tạm thời, backend tạo token TTL trong Redis; app mã hóa URL token, người quét resolve token rồi gửi request với `qrSessionToken`. Controller resolve public handle/session token và cả hai nhánh gọi cùng service tạo friendship.

**Ngoại lệ:** QR tắt/hết hạn/thu hồi, tự quét, đã có friendship/pending request, bị block hoặc rate limit.
**Kết quả:** Tạo pending friend request hoặc trả trạng thái quan hệ hiện có; không lưu ảnh QR và không nhúng dữ liệu cá nhân nhạy cảm vào mã.

### UC-18 Bình chọn và chốt giờ hẹn

**Điều kiện:** Host tạo meetup với nhiều giờ. Người biểu quyết đã tham gia. Host duyệt tổng phản hồi và chốt sau hạn bình chọn. Trong thời gian chờ, thành viên có thể tham gia và nhập sở thích theo luồng hiện có.

**Kết quả:** Xác định một `scheduledAt` và mở thao tác **Tìm địa điểm**. Nếu hết hạn và mọi lựa chọn đều đã qua, hệ thống báo chưa có giờ hợp lệ và không tạo lượt gợi ý.

### UC-19 Đổi giờ và cập nhật gợi ý

**Điều kiện:** Có giờ hẹn chính thức, địa điểm chưa chốt và host có quyền. Nếu hạn mời hoặc hạn vote địa điểm xung đột với giờ mới, host phải chỉnh hạn tương ứng hoặc chọn giờ phù hợp.

**Kết quả:** Giờ mới hiển thị ngay. Chỉ khi host bấm **Cập nhật gợi ý**, hệ thống bắt đầu từ bước tìm ứng viên theo giờ mới. Khi chưa có lượt gợi ý nào, nút vẫn là **Tìm địa điểm**. Nếu hạn vote địa điểm đã qua, host đặt lại hoặc bỏ hạn trước khi mở vòng vote mới.

**Nhánh bắt đầu lại:** Host mở poll giờ mới với hạn phản hồi chung và thu lại sở thích trên cùng meetup. Lịch chuyển sang chờ chốt, run cũ chỉ để xem lại. Mặc định dùng quy tắc profile fallback như lần đầu nếu thành viên chưa gửi sở thích mới. Input riêng của meetup từ đợt cũ được giữ làm lịch sử. Host có thể chốt sau hạn hoặc chốt và đóng sớm theo 9.2. Chỉ khi đã có giờ chính thức và cửa sổ sở thích đóng, host mới bấm **Tìm địa điểm** để tạo run mới.

### UC-20 Nhận thông báo và nhắc giờ hẹn

**Luồng chính** — Khi host chốt hoặc đổi giờ, thành viên mở push vào chi tiết để tải lịch hiện hành. Khi host chốt quán trước mốc 30 phút, backend lên lịch nhắc một lần; chốt đúng mốc hoặc sát hơn chỉ dùng push chốt quán. Worker đọc lại giờ, revision, trạng thái và thành viên trước khi gửi. Nếu meetup đã hủy, kết thúc hoặc lịch đã cũ, worker bỏ qua. Push chat mở đúng cuộc trò chuyện và áp quyền đọc hiện hành khi tải lịch sử.

### UC-21 Báo không tham gia sau khi chốt

**Luồng chính** — Thành viên xác nhận rời khi meetup đã có điểm hẹn. Host thấy danh sách cập nhật. App và backend dừng trao đổi vị trí theo meetup cho người rời, kể cả khi bản đồ đang mở.

### UC-22 Đăng và xem lại Khoảnh khắc

**Luồng chính** — Thành viên đăng bài chữ, ảnh hoặc nhiều tệp theo mốc hỗ trợ. Xem lại qua chi tiết hoặc lịch sử meetup. Tác giả có thể xóa bài. Upload lỗi giữ bài ngoài danh sách cho tới khi tất cả tệp sẵn sàng.

### UC-23 Xem và tương tác bài trên newsfeed

**Luồng chính** — Tác giả chọn đối tượng xem. Người có quyền mở bài, thích, bình luận hoặc chia sẻ link. Khi mở link, hệ thống kiểm tra quyền hiện tại của người nhận.

## 7. Dữ liệu cần lưu

| Nhóm | Dữ liệu chính | Nơi lưu |
|---|---|---|
| Tài khoản | User, refresh token, profile, trạng thái khóa | PostgreSQL |
| Quan hệ | Friendship, lời mời bạn bè, `user_accounts.public_handle` ổn định (unique/nullable) | PostgreSQL |
| Meetup | Meetup, MeetupMember, MeetupMemberPreference, Vote, PlaceSnapshot, FavoritePlace, ChatMessage, hash/token metadata của link mời | PostgreSQL |
| Lịch hẹn, kế hoạch sau engine | Giờ đã chốt, phiên bản lịch, poll, lựa chọn giờ, phiếu giờ, trạng thái giao nhắc | PostgreSQL, BullMQ cho job nhắc |
| Khoảnh khắc, kế hoạch sau engine | Bài liên kết meetup, metadata tệp, quyền theo bài, lượt thích và bình luận | PostgreSQL cho metadata. Storage riêng tư cho ảnh/video |
| Profile | UserPreference dùng để điền sẵn preference meetup | PostgreSQL |
| Quyền | PrivacySetting, thời hạn chia sẻ | PostgreSQL |
| Context mở rộng | Opt-in nearby nằm trong PrivacySetting; pair inside/outside + cooldown và AI explanation cache đã ẩn dữ liệu nhạy cảm | Redis TTL; radius canonical 3000 m, không tạo bảng nearby/AI cache |
| Realtime | LatestLocation, presence, active meetup, socket room, phiên QR kết bạn tạm thời | Redis có TTL |

`PlaceSnapshot` chỉ lưu thông tin nơi đã được chọn hoặc danh sách đã dùng cho meetup; không cần lưu toàn bộ lịch sử truy vấn.
