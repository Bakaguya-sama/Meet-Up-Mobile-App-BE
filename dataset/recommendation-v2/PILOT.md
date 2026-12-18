# Kết quả pilot provider thật

Ngày 18/12/2026, lô pilot dùng project Google test đã được xác nhận và Open-Meteo theo điều kiện phi thương mại. Chạy hai ca thăm dò trước, sau đó chạy bốn ca còn lại trong cùng sổ hạn mức. Dùng thành viên và tọa độ nhóm giả lập. Các báo cáo giữ số liệu tổng hợp, thời điểm và metadata request được chọn.

| Ca | Places | Phần tử Routes thực gửi | Request Weather | Kết quả |
|---|---:|---:|---:|---|
| Coffee + ô tô | 1 | 36 | 0 | Hoàn tất, top-2 |
| Park + ô tô/xe máy, WARN_ONLY | 1 | 30 | 1 | Hoàn tất, top-2; batch Weather timeout |
| Park + ô tô/xe máy, FILTER_OUTDOOR | 1 | 30 | 15 | Hoàn tất, top-2; 12 forecast khả dụng, 3 timeout |
| Coffee, aware/unaware | 1 | 72 | 0 | Hoàn tất, top-2; 36 cặp ETA đối chứng |
| Food, mở tại giờ hẹn | 1 | 40 | 0 | Hoàn tất, top-2 |
| Mall | 1 | 26 | 0 | Hoàn tất, top-2 |
| **Tổng** | **6/60** | **234/400** | **16/60** | **6/6 ca hoàn tất** |

- **Places và Routes:** cả 6 request Places và 9 request Routes trả HTTP 200. Hai mode `DRIVE` và `TWO_WHEELER` trả tuyến trong ca hỗn hợp. Ca giờ mở cửa gửi field mask có lịch mở và hoàn tất luồng.
- **Weather:** ca lọc có 15 ứng viên outdoor theo taxonomy. 12 forecast khả dụng, 3 timeout, 0 ứng viên bị loại do weather và 15 ứng viên đi tiếp. Ở ca cảnh báo, batch timeout sau ranking, nhưng luồng vẫn trả top-2. Chưa quan sát trường hợp live có mưa đủ ngưỡng để loại ứng viên. Bộ mock kiểm trường hợp loại và số phần tử Routes tránh được trên fixture cố định.
- **Traffic:** trên cùng 36 cặp ô tô ở một thời điểm trong pilot, ETA aware cao hơn unaware trung bình 121,5 giây. Phép đo này mô tả chênh dự báo ở thời điểm gọi.
- **Chi phí:** ước tính bảo thủ 3,75 USD cho Google trước thuế và chưa trừ phần miễn phí. Quy đổi theo mức 40 USD/1.000 request Places và 15 USD/1.000 phần tử Routes dùng trong hạn mức runner. Các SKU thực tế và chi phí hóa đơn cần được đối soát ở Cloud Billing.

Hai tình huống Weather quan sát được được đưa vào mock bằng fixture tổng hợp. Ca WARN_ONLY kiểm batch timeout xảy ra sau ranking và top-K vẫn hiển thị cùng cảnh báo. Ca FILTER_OUTDOOR kiểm forecast timeout cục bộ không loại ứng viên thiếu dữ liệu, trong khi ứng viên khác vẫn có thể bị loại nếu có bằng chứng mưa đủ ngưỡng. Bổ sung thêm ca nới bán kính kết hợp traffic fallback và cache từ backlog coverage.

[Chi tiết thăm dò](reports/pilot-smoke.json) · [Chi tiết bốn ca còn lại](reports/pilot-remaining.json) · [Báo cáo benchmark](RESULTS.md)
