# Thử nghiệm Travel Limit, Group Fit, Budget, Daylight và Parking

**Ngày kiểm chứng 28/12/2026.** Dữ liệu tự dựng. Script dùng `MemberUtilityService`, `applyClosingPenalty`, `GroupRankerService` và các hàm evidence hiện có. Công thức kết hợp nằm ở script đối chứng. Dữ liệu thí nghiệm bắt đầu từ ma trận ứng viên đã qua lọc và có tuyến. Chạy offline, không cần API key hoặc DB.

## Tái hiện

Tại root backend, chạy bằng PowerShell với dependencies đã cài.

```powershell
node -r ts-node/register/transpile-only -r tsconfig-paths/register test/support/recommendation-policy-study.cjs |
  Set-Content -Encoding utf8 "$env:TEMP/meetup-policy-study.json"
```

[Script](../test/support/recommendation-policy-study.cjs) xuất số kiểm tra và bảng tổng hợp JSON theo policy, quy mô, nhóm ETA/sở thích, loại nguồn giá và K. Có 432 kịch bản từ ba quy mô dự kiến (9, 10, 16), bốn cấu hình ETA/sở thích, bốn mức bằng chứng giá, ba giá trị K (1, 3, 5) và ba biến thể. Tập có nhóm 3 hoặc 6 người có tuyến dù số người dự kiến cao hơn. So 45 tổ hợp trọng số với baseline riêng của từng kịch bản, tổng 19.440 phép đối chiếu policy và kịch bản, gồm baseline. Bản chạy cuối có 4.836 lần tính ranker trong vòng quét. Các tổ hợp cho cùng vector điểm trong cùng ca dùng lại thứ tự Fair Pareto. Mỗi phương án dùng cùng seed, tập ứng viên, K và cấu hình development với 1.000 mẫu.

| Thành phần | Trường hợp đã thử |
|---|---|
| Travel Limit | Thiếu, âm, 0, phân số, không hữu hạn, dưới, đúng, trên ngưỡng và đạt trần. Có người đi xa và có ca hoàn toàn thiếu giới hạn |
| Group Fit | Chưa biết, 9/10/16 người, dữ liệu true/false/null/thiếu, mâu thuẫn nguồn, nhóm loại hỗ trợ và nơi ngoài trời. Có phạt sắp đóng đồng thời trong một phần quá trình so hạng |
| Budget | Giá mỗi người, bằng/vượt ngân sách, budget 0, giá miễn phí, thiếu giá, khoảng sai, giá danh nghĩa, sai tiền tệ, nguồn mâu thuẫn, Google chưa rõ đơn vị, giá phòng/giờ/nhóm |
| Daylight | Trưa, trước bình minh, tối, timezone hợp lệ/thiếu/sai, tọa độ và ngày sai |
| Parking | Bảy loại option true, tất cả false, một phần false, thiếu và mâu thuẫn |

Có **127 kiểm tra có kỳ vọng** trong script và **30/30 test hiện có** của ranker cùng ba nhánh shadow đạt. Ma trận bao phủ các nhóm chính của công thức và bằng chứng. Nó không bao phủ lời gọi provider thật, độ chính xác dữ liệu venue, trải nghiệm người dùng hay toàn bộ tổ hợp thực tế.

## Kết quả xếp hạng

Mỗi dòng tổng hợp 432 lượt. Vượt Travel và Budget đếm cặp người–địa điểm **ở Top-1**. Cột Group Fit đếm số lượt Top-1 có bằng chứng không phù hợp nhóm đông. Hai cột cuối đếm lượt mà ETA max tăng hơn 120 giây hoặc Least Misery trên điểm baseline giảm quá 0,03. Một lượt có thể thuộc cả hai.

| Travel / Group / Budget | Top-1 đổi | Phần tử mới trong Top-K | Cặp vượt Travel | Phút vượt Travel | Top-1 bất lợi cho nhóm đông | Cặp vượt Budget | ETA max tăng | Least Misery giảm |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `0/0/0` | 0 | 0 | 608 | 2023,2 | 54 | 483 | 0 | 0 |
| `0.025/0/0` | 0 | 0 | 608 | 2023,2 | 54 | 483 | 0 | 0 |
| `0.05/0/0` | 12 | 0 | 608 | 2093,2 | 54 | 477 | 12 | 12 |
| `0.075/0/0` | 41 | 23 | 608 | 1784,3 | 54 | 451 | 21 | 24 |
| `0.1/0/0` | 41 | 23 | 608 | 1784,3 | 54 | 451 | 21 | 24 |
| `0/0.025/0` | 40 | 16 | 632 | 2038,0 | 14 | 459 | 0 | 0 |
| `0/0.05/0` | 57 | 40 | 624 | 1991,2 | 8 | 451 | 16 | 16 |
| `0/0/0.025` | 27 | 21 | 620 | 2035,0 | 50 | 315 | 0 | 0 |
| `0/0/0.05` | 79 | 45 | 602 | 1913,4 | 41 | 135 | 12 | 15 |
| `0.05/0.025/0` | 52 | 16 | 632 | 2124,5 | 14 | 455 | 12 | 20 |
| `0.1/0.05/0.05` | 163 | 99 | 606 | 1659,0 | 6 | 104 | 46 | 54 |

- **Travel Limit.** Trong bộ này, trọng số đơn 0,025, 0,05, 0,075 và 0,10 giữ nguyên 608 cặp vượt trong 1.440 cặp có giới hạn. Hai mức 0,075 và 0,10 đổi Top-1 ở 41 lượt, gồm 12 ca có người đi xa và 29 ca xung đột sở thích. Với 0,10, có 21 lượt tăng ETA max hơn 120 giây. Hai mức này giảm tổng số phút vượt từ 2.023,2 xuống 1.784,3 (11,8%), nhưng không giảm số người vượt. Mức 0,05 còn tăng 70 phút với số cặp không đổi. Giữ 0,075 ở vòng đối chứng kế tiếp vì mức 0,10 cho cùng kết quả tổng hợp trong bộ này. Chưa đủ cơ sở đưa Travel Limit vào ranking chính.
- **Group Fit.** Mức 0,025 giảm Top-1 có bằng chứng bất lợi từ 54 còn 14 lượt, đồng thời tăng cặp vượt Travel từ 608 lên 632 và tăng 14,8 phút vượt. Không có lượt vượt hai ngưỡng thoái lui của bảng. Mức 0,05 còn 8 lượt nhưng có 16 ca vượt ngưỡng ETA max và 16 ca vượt ngưỡng Least Misery. Giữ 0,025 làm phương án đối chứng đầu tiên cho Group Fit.
- **Budget.** Tỷ lệ vượt trong phần có bằng chứng giảm từ 483/540 xuống 315/462 ở trọng số 0,025 và 135/426 ở 0,05. Mẫu số cũng giảm, vì một số Top-1 mới có giá không xác định. Tất cả ca chỉ có giá Google hoặc thiếu giá đều có 0 cặp đánh giá được. Cần xem tỷ lệ biết giá và tỷ lệ vượt cùng nhau.
- **Kết hợp.** Ba mức 0,10/0,05/0,05 đổi Top-1 ở 163 lượt, giảm hai cặp vượt Travel và 364,2 phút vượt và có 46 lượt tăng ETA max hơn 120 giây. Không có cơ sở chọn tổ hợp này để bật mặc định.


## Công thức và kế hoạch áp dụng

### Travel Limit

Với ETA $t$ và giới hạn hợp lệ $l>0$, dùng $T_{ij}=w_T\min(1,\max(0,(t-l)/l))$. Thiếu giới hạn thì $T=0$. Đúng ngưỡng không phạt. Ví dụ đi 30 phút khi giới hạn là 20 phút cho $T=0,5w_T$. ETA đã có trọng số trong điểm gốc. Khoản này đo phần vượt mức riêng của người đó. Khi đánh giá, đo cả số cặp vượt và số phút vượt để phát hiện trường hợp chỉ dồn phần vượt sang ít người hơn.

### Group Fit

Dùng $G_j=w_G$ khi đồng thời có từ 10 người dự kiến, category hỗ trợ và `goodForGroups=false` rõ ràng. Các trường hợp còn lại cho 0. Đếm số người dự kiến từ membership, kể cả người chưa chia sẻ vị trí. Dữ liệu thiếu hoặc mâu thuẫn giữ trạng thái chưa xác định. `reservable` cho biết khả năng đặt chỗ, không cung cấp số ghế. Ngưỡng 10 là điều kiện hiện có của shadow. Đánh giá riêng nhóm gần ngưỡng và đối chiếu với thông tin sức chứa thực trước khi xem xét triển khai.

### Budget

Giữ shadow và đo độ phủ theo category, nguồn, thời điểm quan sát và đơn vị. Với mức chi $b_i$ hợp lệ và cận dưới giá mỗi người $p_j$ đã xác minh, đề xuất chạy thử $B_{ij}=w_B\mathbf{1}(p_j>b_i)$. Giá đúng bằng ngân sách cho 0, miễn phí cho 0. Thiếu giá, xung đột, sai tiền tệ, giá phòng, giá nhóm, giá theo giờ và giá Google Text Search chưa rõ đơn vị đều cho 0 trong công thức, đồng thời giữ reason. Giá thấp hơn ngân sách chỉ cho biết chưa có bằng chứng vượt mức. Thử nghiệm giả lập không xác định được tỷ lệ giá có thể dùng trên production. Trước khi đưa vào ranking cần nguồn giá mỗi người có thể truy vết, quy tắc hết hạn và kiểm tra tỷ lệ gắn nhãn vượt sai trên mẫu thực. Không gửi ngân sách hoặc giá nội bộ qua payload xếp hạng công khai.

### Daylight và Parking

- **Daylight.** Đề xuất flag hiển thị khi exposure là `OUTDOOR` và trạng thái là `AFTER_DARK` tại giờ đã chốt. `UNKNOWN` giữ riêng để tránh suy diễn. Cảnh báo nên nói về ánh sáng tự nhiên, do công thức thiên văn không đo đèn, an ninh hay khả năng sử dụng địa điểm. Trước khi đưa ra UI, kiểm tra mốc gần bình minh và hoàng hôn ở các múi giờ hỗ trợ, lịch được dời và tương tác với weather cũng như opening warning.
- **Parking.** Đề xuất hiển thị cho category có dữ liệu, ưu tiên nơi có người đi `DRIVE`. Ít nhất một option xác nhận true cho thấy có hình thức đỗ được ghi nhận. Tất cả option được báo false là trạng thái riêng. Chỉ có một số option false, thiếu hoặc xung đột thì giữ unknown. Hai trường hợp đầu cũng không cho biết còn chỗ, chi phí cuối cùng hay chỗ cho xe máy. Thử mapping từng loại và quyền hiển thị trước khi tích hợp.
- Cả hai dùng trọng số 0 trong công thức nghiên cứu. Bộ kiểm tra đánh giá trạng thái dữ liệu, chưa đo hiệu quả của nội dung cảnh báo với người dùng.

### Công thức kết hợp cho Fair Pareto

Lấy $V^{close}_{ij}$ từ chính output của `applyClosingPenalty`, sau đó thử

$$
V^{trial}_{ij}=\max(0,V^{close}_{ij}-T_{ij}-G_j-B_{ij}).
$$

Giữ $U^{base}$ để đối chiếu. Đặt `sharedClosingPenalty` tường minh nếu dùng chung feature để đánh giá baseline ETA, tránh suy ngược từ điểm bị kẹp. Lần chạy này áp dụng phạt group như một phần của giá trị đã kẹp. Group Fit shadow hiện hành dùng tham số phạt chung riêng của ranker, có thể cho giá trị âm nếu điểm nhỏ hơn phạt. Đánh giá độ tương thích và thêm ca replay sát 0 nếu đưa công thức mới vào source. Giữ cùng candidate, feature, seed và k khi đối chiếu. Chỉ so điểm Least Misery **trên thang của baseline** để tránh nhầm việc chủ động trừ điểm với chất lượng địa điểm thực sự giảm.

### Các bước ra quyết định

1. **Shadow trên log đại diện.** Thu số known và unknown, số người vượt giới hạn, phút vượt, Top-1 và mức thay đổi Top-K theo quy mô nhóm, category, giờ và mode. Dùng snapshot có hold phù hợp. Dữ liệu giá đang là evidence tạm thời, cần thiết kế nguồn lưu tối thiểu hoặc phép tổng hợp có thể audit trước khi kỳ vọng tái lập quyết định Budget.
2. **Đánh giá ngoài mẫu.** Chốt trọng số và ngưỡng trước khi kiểm trên cửa sổ thời gian khác. Đặt tiêu chí cùng Product trước khi chạy. Ví dụ xem thay đổi ETA max trên 120 giây và giảm Least Misery trên thang baseline quá 0,03 là chỉ số cần xem xét, kèm khoảng bất định và cỡ mẫu theo phân nhóm. Dừng nếu quyền lợi nhóm có người ở xa xấu đi hoặc dữ liệu thiếu chi phối kết quả. Các ngưỡng trên chỉ là mốc báo cáo của thử nghiệm này.
3. **Triển khai tách từng tiêu chí.** Travel và Group Fit có thể là hai policy riêng, chạy canary sau khi qua đánh giá. Version hóa trọng số, giá trị từng phạt và nguồn evidence cần thiết trong snapshot để replay đọc đúng chính sách của từng run. Giữ cơ chế tắt policy cho run mới. Đánh giá kết hợp sau khi biết hiệu ứng từng tiêu chí. Budget chỉ tiến tới bước này khi đạt điều kiện chất lượng dữ liệu.
4. **Thử phần hiển thị.** Daylight và Parking có thể thử độc lập qua response projection. Đo tỷ lệ có dữ liệu, tỷ lệ cảnh báo sai, cách người xem hiểu thông tin và khác biệt trước/sau đổi lịch. Chỉ xem xét tác động ranking sau khi có mục tiêu nghiệp vụ và dữ liệu đủ rõ.

V?ng ki?m ??nh ti?p theo ??i chi?u trace fixture v? m?t t?p m? ph?ng ??c l?p. [K?t qu? v? ?i?u ki?n tri?n khai](recommendation_policy_validation_vi.md).
