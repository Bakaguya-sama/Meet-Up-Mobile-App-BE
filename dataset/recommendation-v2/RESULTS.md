# Kết quả xác minh dataset v2

| Đầu ra | Kết quả đã chạy |
|---|---|
| Lô nghiệm thu | 16 mục thiết kế. 15 ca baseline, 75 assertion đạt. Một đặc tả E5 chưa chạy. |
| Benchmark mock | 272 mục thiết kế, gồm 266 kịch bản baseline và 6 đặc tả E5. 267 lượt thực thi, 1.103 assertion đạt. Lặp đủ 267 lượt với cùng fixture/config cho cùng trace sau chuẩn hóa UUID. |
| Kiểm runner | Ba phép cố ý làm sai ETA, làm sai quyết định lọc và xóa event vòng đầu đều bị phát hiện. |
| Regression bổ sung | 19 unit test đạt. 9 ca HTTP E2E đạt trên PostgreSQL và Redis cô lập. 2 ca integration về impression/feedback và offline export đạt trên PostgreSQL cô lập. Typecheck production đạt. |
| Offline ranker | 150 nhóm, 450 lần xếp hạng. Hai lượt sinh cùng checksum đầu vào và cùng file full rank. Oracle tính tay cho min-sum chọn A, còn min-max chọn B. |
| Pilot thật | 6/6 ca hoàn tất, gồm 6 request Places, 234 phần tử Routes và 16 request Open-Meteo. Ước tính bảo thủ 3,75 USD cho Google trước thuế và chưa trừ phần miễn phí. [Chi tiết pilot](PILOT.md) |

## Bằng chứng nghiệp vụ

- Ca bán kính ghi nhận A bị loại ở 2.000 m, được xét lại tại 3.000 m, dùng đúng một lần gọi Places và A hiển thị hạng 1.
- Trong cặp weather OFF/FILTER_OUTDOOR trên cùng fixture, số phần tử Routes giảm từ 6 xuống 4. Con số này áp dụng cho fixture park/mall/coffee.
- Ca 26 thành viên × 25 địa điểm tạo đủ 650 cặp qua hai batch. Ca aware lỗi ở batch thứ hai dùng ETA unaware ở cả hai thành viên trong input ranker.
- Ca kết quả về muộn trả hạng đã lưu qua GET với `STALE_CONTEXT` sau khi lịch thay đổi.

## Đối chứng top-1 trên phân bố mô phỏng

| Tầng | fair-pareto đổi top-1 so với min-sum | fair-pareto đổi top-1 so với min-max |
|---|---:|---:|
| ETA tương đối cân bằng | 9/50 | 0/50 |
| Một thành viên ở xa | 21/50 | 16/50 |
| Xung đột sở thích | 14/50 | 14/50 |

Trong tầng có một thành viên ở xa, ETA trung bình ở top-1 lần lượt khoảng 987, 903 và 1.048 giây cho fair-pareto, min-sum và min-max. ETA của người đi lâu nhất trung bình lần lượt khoảng 1.658, 1.753 và 1.454 giây. Báo cáo JSON có số liệu từng tầng, least-misery utility và Jaccard top-3.

## Phạm vi còn thiếu

Quy mô hiện tại là 272 mục so với mục tiêu khoảng 300. Sau pilot đã bổ sung hai ca mock về Weather timeout và một ca nới bán kính kết hợp traffic fallback/cache. Sáu lượt pilot được đếm riêng. Báo cáo coverage ghi năm nhóm khoảng trống còn lại. Các ca khóa giao dịch, stale và phản hồi có bằng chứng từ suite E2E/integration riêng; các suite này chưa xuất sự kiện nối vào trace JSONL của dataset v2. Các khoảng trống khác gồm Places timeout kết hợp deadline và các ngoại lệ múi giờ/lịch thực. Chưa phát hiện lỗi engine cần đánh dấu `known_failure` trong các ca đã nghiệm thu.

[Hướng dẫn tái lập](README.md) · [Báo cáo mock](reports/mock-report.json) · [Báo cáo offline](reports/offline-report.json) · [Trạng thái pilot](reports/pilot-report.json)
