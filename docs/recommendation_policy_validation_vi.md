# Kiểm định đối chứng trước khi áp dụng penalty vào ranking

**28/12/2026 · Kết luận triển khai: tiếp tục shadow.** Công thức Travel Limit và Group Fit đủ rõ để kiểm định riêng trên dữ liệu đại diện. Hai tập hiện có đều dùng người tham gia giả lập. Chưa có bằng chứng về tỷ lệ vi phạm, phản hồi hay chất lượng dữ liệu giá trên người dùng thực.

## Thiết kế và nguồn dữ liệu

- [Vòng quét trọng số](recommendation_policy_study_vi.md) dùng 432 ca. Vòng này giữ cố định Travel 0,075, Group 0,025, Budget 0,025 để kiểm tra, đồng thời đo Travel có điều kiện chặn và phương án Travel + Group. Không chọn lại trọng số theo kết quả của các tập kiểm định.
- **Bộ fixture tích hợp** chạy lại 267 lượt qua use case với các port giả lập. 1.103/1.103 assertion đạt. Có 210 lượt completed có thể xếp lại. 57 lượt còn lại không vào mẫu đối chứng ranking. Mọi thứ tự baseline tính lại trên 210 lượt đều khớp trace. Đánh giá giữ nguyên feature, seed, K và config từng lượt.
- **Tập độc lập** dùng ma trận ETA và preference từ bộ mô phỏng đã có trước nghiên cứu, 150 ca, chia đều nhóm cân bằng, có người ở xa, và sở thích xung đột. Giới hạn, giá, tiện ích và số người dự kiến được gán riêng bằng seed 2026122802. Số người dự kiến có thể lớn hơn số người có tuyến. Đây là kiểm định ngoài tập quét trọng số trên dữ liệu tổng hợp, không phải kiểm định theo thời gian trên người dùng thực. [Nguồn bộ mô phỏng](../test/support/dataset-v2/offline.ts)
- **Pilot provider đã có** hoàn thành 6 lượt, gồm 234 phần tử Routes, với người tham gia giả lập. Báo cáo chỉ lưu số tổng hợp, không có đủ ma trận ghép với giới hạn và bằng chứng từng địa điểm để chạy lại policy. .env trỏ tới DB ngoài loopback nên không dùng để kiểm thử. Docker daemon không chạy trong phiên này. Không có cohort thực được xác nhận để làm mẫu triển khai. [Pilot](../dataset/recommendation-v2/PILOT.md)

Mốc đối chứng định trước: Travel cần giảm ít nhất 5% số phút vượt và không tăng số cặp vượt. Group Fit cần giảm ít nhất 20% số Top-1 có bằng chứng bất lợi và không tăng số cặp hay phút vượt Travel. Cả hai dùng mốc tối đa 2% lượt cho từng loại suy giảm, gồm ETA max tăng hơn 120 giây và Least Misery giảm hơn 0,03 trên **điểm baseline**. Đây là mốc thử nghiệm, cần chốt với Product trước khi áp dụng. Qua mốc số học trên fixture chỉ chứng minh cho chính fixture.

## Kết quả

Mỗi cặp đo ứng với một người và địa điểm hạng nhất của lượt. Tổng phút vượt cộng trên những người có giới hạn hợp lệ. Hai cột suy giảm đếm lượt, không cộng chung. Bảng giữ cả mẫu số knowledge ở phần Budget bên dưới.

| Tập | Phương án | Đổi Top-1 | Cặp vượt Travel | Phút vượt Travel | Top-1 bất lợi cho nhóm | ETA max tăng | Least Misery giảm |
|---|---|---:|---:|---:|---:|---:|---:|
| Fixture | Travel | 1 | 58 → 56 | 94,03 → 91,70 | 2 → 2 | 0 | 0 |
| Fixture | Travel có điều kiện chặn | 1 | 58 → 56 | 94,03 → 91,70 | 2 → 2 | 0 | 0 |
| Fixture | Group | 2 | 58 → 58 | 94,03 → 94,03 | 2 → 0 | 0 | 0 |
| Fixture | Budget | 0 | 58 → 58 | 94,03 → 94,03 | 2 → 2 | 0 | 0 |
| Fixture | Travel + Group | 3 | 58 → 56 | 94,03 → 91,70 | 2 → 0 | 0 | 0 |
| Độc lập | Travel | 6 | 66 → 62 | 531,27 → 477,72 | 9 → 9 | 1 | 0 |
| Độc lập | Travel có điều kiện chặn | 5 | 66 → 63 | 531,27 → 491,47 | 9 → 9 | 0 | 0 |
| Độc lập | Group | 6 | 66 → 65 | 531,27 → 529,08 | 9 → 5 | 1 | 0 |
| Độc lập | Budget | 16 | 66 → 67 | 531,27 → 520,95 | 9 → 10 | 5 | 3 |
| Độc lập | Travel + Group | 11 | 66 → 63 | 531,27 → 488,38 | 9 → 6 | 2 | 0 |

- **Travel 0,075.** Fixture giảm **2,48%** phút vượt, dưới mốc 5%. Tập độc lập giảm **10,08%**, với một lượt ETA max tăng quá 120 giây. Điều kiện chặn giữ mức giảm **7,49%**, tránh lượt đó và giữ nguyên tập Top-K trong 150 ca, dù có 5 lượt đổi Top-1. Bootstrap cặp theo run trên tập độc lập cho khoảng 95% của chênh lệch số phút vượt trung bình mỗi run **[-0,71; -0,09]** với Travel đơn và **[-0,54; -0,03]** với điều kiện chặn. Khoảng này phản ánh độ bất định nội bộ của dữ liệu mô phỏng.
- **Group 0,025.** Qua mốc số học của cả hai tập, nhưng chỉ quan sát **2** Top-1 bất lợi ở fixture và **9** ở tập độc lập trước khi phạt. Tập độc lập có một lượt tăng ETA max quá 120 giây. Chỉ đủ để đưa Group Fit vào vòng shadow riêng.
- **Budget 0,025.** Fixture có **2/8** cặp vượt trong phần biết giá ở Top-1 và giữ nguyên. Tập độc lập chuyển từ **105/232** xuống **91/212**, đồng thời có 5 lượt tăng ETA max và 3 lượt giảm Least Misery quá mốc. Các giá của tập độc lập được gán giả lập. Giữ Budget trong đánh giá chất lượng giá.
- **Travel + Group.** Số phút vượt trên tập độc lập cao hơn Travel có điều kiện chặn. Khoảng bootstrap của chênh lệch phút vượt trung bình mỗi run là **[-0,68; +0,08]**, bao gồm cả phương án xấu hơn baseline. Tiếp tục đo từng tiêu chí riêng.
- **Daylight và Parking.** Fixture có 20 lượt hiển thị địa điểm ngoài trời được xác định đã tối và 24 lượt hiển thị ứng viên thuộc phạm vi Parking cho nhóm có ô tô, đều thiếu bằng chứng đỗ. Các số này đếm cặp run–địa điểm trong Top-K. Tập độc lập có 49 trạng thái ban ngày và 39 đã tối, 56 có bằng chứng đỗ và 109 chưa xác định. Có 11 kiểm tra bổ sung cho quy tắc hiển thị, gồm đổi lịch, cùng thời điểm với offset khác, thiếu timezone, thiếu và xung đột tiện ích, mode và category.

## Chính sách đề xuất để chạy đối chứng tiếp

**Travel Limit có điều kiện chặn.** Với ETA $t_{ij}$ và giới hạn hợp lệ $l_i$, tính $P_{ij}=0.075\min(1,\max(0,(t_{ij}-l_i)/l_i))$. Thiếu giới hạn cho 0. Chạy Fair Pareto với $\max(0,V^{close}_{ij}-P_{ij})$. So Top-1 thử nghiệm với Top-1 baseline trên cùng bộ feature. Trả lại **toàn bộ thứ tự baseline** nếu tổng phút vượt không giảm, số người vượt tăng, ETA max tăng hơn 120 giây hoặc điểm Least Misery trên thang baseline giảm hơn 0,03. Điều kiện này kiểm ở Top-1. Khi xem xét canary phải xem thêm các lượt đổi thành phần ở toàn Top-K.

**Group Fit.** Thử riêng $\max(0,V^{close}_{ij}-0.025)$ khi số người dự kiến từ 10, category hỗ trợ và evidence xác nhận `goodForGroups=false`. Thiếu, null và mâu thuẫn giữ giá trị gốc. Chỉ số này không đo sức chứa thực. Triển khai thử sẽ cần so với bằng chứng đặt chỗ hoặc sức chứa của địa điểm thuộc nhóm lớn.

**Budget, Daylight và Parking.** Budget giữ trọng số ranking bằng 0. Ở shadow, đo $0.025\cdot\mathbf{1}(p_j>b_i)$ khi có cận dưới giá/người hợp lệ, đã xác minh và còn hiệu lực. Công thức chạy offline dùng giá giả lập chưa có kiểm tra hết hạn thực tế. Daylight hiển thị cảnh báo khi outdoor và `AFTER_DARK` ở giờ đã chốt. Parking ưu tiên category đã có profile và nhóm có `DRIVE`. Báo loại đỗ xe khi có option true, báo chưa rõ nếu thiếu hoặc mâu thuẫn, và giữ trạng thái riêng nếu tất cả option được báo false. Cả hai có trọng số 0.

## Điều kiện để tiến tới ranking chính thức

| Bước | Cách đo và điều kiện chuyển |
|---|---|
| 1. Đo shadow trên cohort đại diện | Ghi đồng thời baseline và hai policy độc lập trên cùng input. Phân tầng theo địa bàn, mode, quy mô 2–9 và từ 10, độ phân tán vị trí, category và tỷ lệ vị trí khả dụng. Tính cả known/unknown. Dùng ID lượt giả danh, tổng hợp theo cohort và giữ mẫu phục vụ đánh giá trong thời hạn được phê duyệt. Không dùng dữ liệu thật từ môi trường chưa xác nhận |
| 2. Khóa tập kiểm định | Chốt thời gian thu thập, trọng số và tiêu chí trước khi xem kết quả. Dùng một cửa sổ sau độc lập và phân tích theo nhóm. Đề xuất tối thiểu 100 lượt có tín hiệu áp dụng cho mỗi policy trước khi diễn giải các tỷ lệ. Ước lượng lại cỡ mẫu theo biến thiên thực và độ chính xác cần đạt, nhất là với Group Fit. Đo bias do các lượt thiếu dữ liệu và lưu ý người quay lại có thể xuất hiện nhiều lần |
| 3. Duyệt trước canary | Kiểm mốc giảm vượt, ETA và Least Misery kể cả nhóm đi xa. Báo phân phối phút vượt, thay đổi Top-K, source coverage và chi phí. Với Budget chỉ xem xét nếu có giá/người, mốc quan sát, kiểm tra stale và sai dương so với nguồn xác minh. Với Daylight/Parking kiểm cách người dùng hiểu cảnh báo, timezone sát biên và trường hợp utility không liên quan |
| 4. Tích hợp và replay | Thêm policy version và flag mặc định shadow. Ghi trọng số và penalty đã áp dụng cùng nhánh fallback ở snapshot phù hợp, kèm seed và thứ tự để replay. Không yêu cầu replay gọi lại provider. Budget và amenity thô hiện không đủ trong snapshot để tái lập. Chỉ lưu bằng chứng tối thiểu đã được phê duyệt nếu cần |
| 5. Canary riêng và rollback | Sau khi đạt các điều kiện trên, thử Travel có điều kiện chặn và Group Fit ở hai đợt riêng. Đo số phút vượt, Top-K, tương tác khi cùng tập kết quả, tỷ lệ chốt và chi phí. Tắt flag cho lượt mới nếu suy giảm quá ngưỡng, replay sai hoặc thiếu dữ liệu tăng. Đọc các run đã lưu theo version lúc chạy |

Mốc chuyển hiện tại là **đủ để tiếp tục shadow có công thức và điều kiện chặn**, chưa đủ để bật penalty mặc định. Chưa chạy cohort thực hoặc xác minh giá và sức chứa từ nhà cung cấp. Quy tắc hiển thị mới mới được kiểm trong script, chưa đo với người dùng.

## Tái hiện

Chạy ở root backend. Runner mock không gọi provider thật. Tệp JSON kết quả đầy đủ có phân nhóm, hash trace, hash đầu vào độc lập, kiểm tra hiển thị và thời gian xử lý cục bộ mỗi policy. Thời gian này không bao gồm I/O và không đại diện latency production.

```powershell
$out = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
node -r ts-node/register/transpile-only -r tsconfig-paths/register test/support/dataset-v2/run.ts mock "$out" --verify
if ($LASTEXITCODE -ne 0) { throw 'Fixture benchmark failed' }
node -r ts-node/register/transpile-only -r tsconfig-paths/register test/support/recommendation-policy-validation.cjs "$out/stage_events.jsonl" |
  Set-Content -Encoding utf8 "$out/policy-validation.json"
if ($LASTEXITCODE -ne 0) { throw 'Policy validation failed' }
```

[Script kiểm định](../test/support/recommendation-policy-validation.cjs) · [Kết quả tổng hợp](recommendation_policy_validation_results.json)


## Đối chứng khi tích hợp engine v3

Phần trước ghi lại nghiên cứu của engine v2. Với v3, chạy lại lệnh trên bằng source hiện hành để kiểm tra quy mô nhóm từ 2 người, các trọng số 0–0,025 cho Daylight/Parking và thứ tự từ hàm ranking thực tế. Kết quả gần nhất có 268 lượt mock và 1.108 xác nhận đạt. Phân tích ranking gồm 211 lượt hoàn tất có log đặc trưng và 150 ma trận tổng hợp độc lập có dữ liệu giá và tiện ích giả định.

| Fair Pareto | 211 lượt mock có log | 150 ma trận tổng hợp |
|---|---:|---:|
| Top-1 đổi sau khi kết hợp 5 khoản trừ | 8 | 13 |
| Lượt chặn đổi Top-1 | 0 | 6 |
| Tổng phút vượt Travel Limit, trước → sau | 97,37 → 95,03 | 515,05 → 495,97 |
| Cặp người–địa điểm vượt Travel Limit | 60 → 58 | 74 → 72 |
| Top-1 có bằng chứng Group Fit âm từ nhóm 2 người | 4 → 0 | 11 → 7 |
| Top-1 ngoài trời sau hoàng hôn | 20 → 17 | 16 → 17 |
| Cặp ô tô–Top-1 xác nhận thiếu chỗ đỗ | 0 → 0 | 21 → 22 |
| Cặp vượt Budget trên số cặp có giá dùng được | 2/8 → 2/8 | 102/186 → 85/183 |

Ở ma trận tổng hợp, riêng Group Fit tuyến tính đạt mức tối đa ở 10 người giảm 11 → 8 Top-1 có Group Fit âm và giữ tổng phút vượt. Bão hòa ở 12 người cho cùng số đo. Phạt cố định từ 2 người giảm 11 → 7 nhưng làm tăng tổng phút vượt và có hai ca ETA lớn nhất tăng quá 120 giây. Công thức tuyến tính đến 10 giữ theo phương án tích hợp và số liệu này chưa phân biệt được 10 với 12. Mức 0,01 cho Daylight và Parking vẫn là trọng số thận trọng cần kiểm chứng với dữ liệu sử dụng thật. Chính sách kết hợp không đạt ngưỡng giảm 5% tổng phút vượt từng dùng cho thử nghiệm Travel Limit riêng. Kết quả kết hợp cũng không cải thiện mọi chỉ số ở mọi tập.

Cùng hàm ranking thực tế, số Top-1 thay đổi theo Min-Sum, Min-Max và Fair Pareto lần lượt là 7/7/8 trên 211 lượt mock và 5/3/13 trên 150 ma trận tổng hợp. Luồng HTTP thực tế vẫn chọn Fair Pareto. Các lượt mô phỏng không xác nhận độ phủ trường, độ chính xác dữ liệu, hóa đơn Google hoặc chất lượng trên nhóm người dùng thật.

Kiểm tra HTTP v3 đạt 59 ca E2E, trong đó có lưu utility đã điều chỉnh khi tắt cờ shadow, Budget với giá fixture còn hiệu lực, đọc run, replay và idempotency. Suite persistence đạt 9 ca integration. DB dùng PostgreSQL 18 và Redis tương thích qua Memurai trên instance riêng. Bộ test ứng dụng 47 migration, bỏ qua bước bật PostGIS trên instance test do cài đặt local thiếu extension và các ca recommendation không dùng PostGIS. Places, Routes và Weather dùng fixture ở biên HTTP.
