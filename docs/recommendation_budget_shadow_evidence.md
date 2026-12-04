# Bằng chứng kỹ thuật E2 — Budget shadow

## V1 — Baseline nhà hàng và khảo sát ban đầu

Baseline tại HEAD `3336ac2`, E1 runtime từ `c9c327c`. Provider mapping `google-group-taxonomy-v4-unified`, feature schema `recommendation-features-e1a-v1`, thuật toán `recommendation-engine-v2`, provider budget `provider-budget-v1`. Dev cap logical Places 4 và target 20 như hiện hành. E2 thêm policy thử `restaurant-budget-shadow-v1` và hậu tố request-options `price-range-v1` khi có query food và member với budget hợp lệ. Replay xếp theo feature baseline đã lưu.

Ghi nhận trước sửa trên fixture E1 qua Docker: 4 Places raw/unique, 2 eligible/routable/displayed, thứ tự `garden-1, park-1`, 1 Places attempt, 1 Routes attempt, 4 Routes elements. Test lịch sử xác nhận retry và replay không dispatch. Fixture E2 dưới đây so hai vòng cùng input ranking trước khi có budget và khi budget shadow tự chạy.

## Tái lập fixture HTTP

Dùng PostgreSQL/Redis test riêng. Các biến sau bật provider cap E0 cho fixture. E2 tự chạy khi có budget và bằng chứng. `RECOMMENDATION_E1_REPORT` chỉ in kết quả tổng hợp của fixture.

~~~powershell
$env:PREFERENCE_TEST_DATABASE_URL = '<local PostgreSQL test URL>'
$env:PREFERENCE_TEST_REDIS_URL = '<local Redis test URL>'
$env:RECOMMENDATION_PROVIDER_BUDGET_ENABLED = 'true'
$env:RECOMMENDATION_PLACES_HTTP_ATTEMPTS = '8'
$env:RECOMMENDATION_ROUTES_HTTP_ATTEMPTS = '12'
$env:RECOMMENDATION_ROUTES_TOTAL_ELEMENTS = '300'
$env:RECOMMENDATION_PROVIDER_CONCURRENCY = '1'
$env:RECOMMENDATION_PROVIDER_DEADLINE_MS = '30000'
$env:RECOMMENDATION_E1_REPORT = '1'
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'runs budget shadow|classifies legacy and group'
~~~

Fixture dùng hai participant và ba nhà hàng giả lập qua hai trang. Hai vòng legacy đều có 3 raw/unique/eligible/routable và 1 displayed. Hai lượt đều dispatch 2 Places, 1 Routes và 6 elements, không retry. Với budget, 2/3 nhà hàng có range đủ điều kiện, 4/6 cặp có thể đánh giá, 3/4 cặp đánh giá được có `POSSIBLY_OVER`. Shadow thay 1/1 vị trí, đưa nhà hàng **thiếu giá** lên đầu. Top-1 thiếu giá đi từ 0/1 lên 1/1. ETA trung bình của địa điểm đứng đầu giữ ở 300,5 giây. Least-misery của hai địa điểm đứng đầu theo thang baseline lần lượt là 0,8337 và 0,8070. Kết quả hiển thị vẫn chọn nhà hàng baseline và giữ nguyên ETA lẫn score. Đây là một case tổng hợp cho guardrail missingness trước khi cân nhắc rollout.

E2E kiểm tra budget 0 và quyền actor-only, group mode trong cùng cap, mask nhất quán qua các trang legacy, snapshot candidate không chứa giá, exact retry và replay qua vòng mới mà không gọi lại provider. Chi phối E0, thứ tự query group có thể dùng lượt cho biến thể trước khi phân trang. Kiểm thử synthetic có mục đích xác nhận logic và chưa đủ để suy ra fairness trên traffic thật.

## Mẫu Nearby và Text Search

~~~powershell
node -r ts-node/register src/scripts/recommendation-budget-coverage.ts
node -r dotenv/config -r ts-node/register src/scripts/recommendation-budget-coverage.ts --live
~~~

Chế độ mặc định chỉ đọc mẫu Nearby hiện có. Collector đã request `priceRange`. Trong 1.000 records từ 85 request, 378 có range và cả 378 parse được thành VND. Trong 235 record được taxonomy và policy E2 xác định là nhà hàng, 175 có range VND và 114/235 (48,5%) có đủ hai cận với cận dưới lớn hơn 1 VNĐ. Runner in số tổng hợp theo primary type. Ví dụ nhà hàng Việt 6/11, nhà hàng gia đình 10/28, lẩu 13/14. Mẫu Nearby là mẫu xếp hạng theo lưới và type chọn sẵn.

Live ngày 04/12/2026: hard cap 6 attempts, mỗi tổ hợp thực hiện một trang, không retry. Có 6/6 HTTP 200. Mask thực gửi là `places.id,places.displayName,places.types,places.location,places.formattedAddress,places.rating,places.userRatingCount,places.businessStatus,nextPageToken,places.priceRange,places.primaryType`. 56 nhà hàng sau dedup, 46/56 (82,1%) có range VND parse được và 36/56 (64,3%) qua quy tắc thử. Số theo segment tính trên trang trả về và có chồng lấp giữa khu vực.

| Khu vực | Nhà hàng Việt có range đủ điều kiện / nhà hàng | Buffet có range đủ điều kiện / nhà hàng |
|---|---:|---:|
| Quận 1 | 14/20 | 9/20 |
| Quận 3 | 12/20 | 10/19 |
| Phú Nhuận | 13/20 | 8/16 |

Latency HTTP quan sát theo request từ 240 đến 737 ms. Mẫu có chủ đích, lấy trang đầu và có bias địa lý. Các segment chồng lấp và một số query còn trang tiếp theo. Không suy rộng coverage bằng khoảng tin cậy ngẫu nhiên, không dùng kết quả để kết luận khoảng giá luôn là chi phí trên đầu người. Chưa đo impact live lên thứ hạng, ETA hoặc least-misery theo nhóm budget thật.

Google xếp `rating` và `priceRange` vào Text Search Enterprise. SKU `E967-44BC-B44D` có giá niêm yết 35 USD/1.000 ở bậc đầu, chưa xét miễn phí, chiết khấu và thuế. Sáu attempts tương ứng **ước tính 0,21 USD** theo đơn giá đó. **Chi phí đối chiếu billing: N/A.** Các request khảo sát không gọi Routes. Runner chỉ xuất số tổng hợp và giữ response giá trong bộ nhớ. [Fields theo SKU](https://developers.google.com/maps/documentation/places/web-service/data-fields) · [Bảng giá](https://developers.google.com/maps/billing-and-pricing/pricing) · [Chính sách Places](https://developers.google.com/maps/documentation/places/web-service/policies)

## Gate ghi nhận ở v1

- Xác minh khoảng giá Google có ý nghĩa chi phí cá nhân với mẫu nhà hàng đủ đại diện.
- Đối chiếu billing thực tế và duyệt ngưỡng coverage, missingness, fairness, ETA, latency và chi phí.
- Diễn tập rollback bản phát hành trước khi đưa budget vào thứ hạng hiển thị. Rollback về code baseline không cần migration E2 vì E2 chưa thay schema hoặc feature dùng để replay.


## V2 — Đánh giá budget cho mọi ứng viên

### So sánh fixture và policy

Ngày 04/12/2026 chạy lại v1 trước khi sửa. Fixture nhà hàng giữ 3/3/3 eligible, routable và unique, 2 Places attempts, 1 Routes attempt và 6 elements. Shadow đổi top-1 từ nơi có giá sang nơi thiếu giá. ETA đầu bảng 300,5 giây trong cả hai lượt. Least-misery theo baseline giảm từ 0,8337 xuống 0,8070.

V2 giữ weight 0,05. Fixture nhà hàng cung cấp cùng khoảng giá qua adapter giả **có chứng cứ theo người** để kiểm tra thay đổi phạm vi và chuẩn evidence độc lập với penalty. Kết quả và số lượt provider bằng v1. Raw Google range từ adapter thật dùng `UNKNOWN_UNIT` cho mọi nhóm. Không có nguồn runtime xác minh đơn vị được ghép cứng vào Places.

| Fixture v2 | Eligible có range / eligible | Có bằng chứng theo người / eligible | Cặp đánh giá được / cặp được chấm | Có thể vượt / đánh giá được |
|---|---:|---:|---:|---:|
| Nhà hàng với nguồn giả xác minh | 2/3 | 2/3 | 4/6 | 3/4 |
| Legacy hỗn hợp nhà hàng, rạp, công viên | 2/3 | 1/3 | 2/6 | 1/2 |
| Group hỗn hợp rạp, bảo tàng, thể thao | 3/3 | 1/3 | 2/6 | 1/2 |

Bảo tàng fixture có raw range nhưng thiếu đơn vị. Sân thuê theo giờ nhận `NON_PERSON_UNIT`. Vé rạp theo người có một budget bằng cận dưới và một budget bằng 0. Công viên thiếu giá vẫn vào top-K và vote được. Trong group fixture, 3/3 vị trí đổi trong shadow với cùng set; 2/3 nơi ở top-K thiếu bằng chứng theo người ở cả hai lượt. ETA của nơi đứng đầu là 300,5 giây; least-misery theo baseline là 0,8269 ở cả hai lượt. Group dispatch 4 Places attempts, 1 Routes attempt và 6 elements. Kết quả hiển thị vẫn do baseline quyết định.

Chạy lại bằng các env local trong phần fixture phía trên.

~~~powershell
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'runs budget shadow|evaluates mixed venue prices|classifies legacy and group'
~~~

### Mẫu live và đối chiếu ngữ nghĩa

Đợt v2 lấy trang đầu của 6 loại tại hai khu vực Quận 1 và Quận 3. Hard cap 12 HTTP attempts với timeout hiện có, không retry và không gọi Routes. Có 12/12 HTTP 200, latency 222–743 ms. Mask có `places.rating` và `places.priceRange` cùng SKU Text Search Enterprise. Trong 170 địa điểm unique, 51/170 có range (30,0%), cả 51 parse được thành VND và 0/170 có đơn vị theo người đã xác minh từ Google. Có 119 nơi thiếu range, 51 range thiếu đơn vị. Kết quả bên dưới phân theo loại thực tế đã phân loại, không theo query provenance.

| Taxonomy thực tế | Range hiện diện / địa điểm | Có bằng chứng theo người |
|---|---:|---:|
| Ăn uống | 25/34 | 0/34 |
| Cà phê | 23/26 | 0/26 |
| Rạp | 0/25 | 0/25 |
| Văn hóa | 0/22 | 0/22 |
| Công viên | 0/28 | 0/28 |
| Thể thao | 0/28 | 0/28 |
| UNKNOWN | 3/4 | 0/4 |
| Tráng miệng và giải trí | 0/3 | 0/3 |

Nearby cũ có 378/1.000 range VND. V2 phân cả 378 vào thiếu đơn vị; 622 record thiếu range. Chạy runner như phần trên để in lại thống kê theo category. Hai mẫu là khảo sát có chủ đích, các lượt có trang tiếp theo và chồng lấp theo vùng. Chưa suy rộng coverage và chưa có mẫu ranking live để so ETA/fairness hoặc tính tỷ lệ vượt. Khi 0 cặp đánh giá được, tỷ lệ có thể vượt là N/A.

Google định nghĩa range gắn với địa điểm, không khai báo đơn vị. Cổng vé chính thức của Bảo tàng Chứng tích Chiến tranh công bố vé phổ thông, vé ưu đãi và vé miễn phí theo nhóm khách. Nguồn này minh họa một chứng cứ vé theo người và sự cần thiết của điều kiện áp dụng. Việc kiểm tra tài liệu vé không biến range Google thành giá vé đã ghép đúng địa điểm, đối tượng và thời điểm. Không lưu giá công bố đó vào runtime. [Google PriceRange](https://developers.google.com/maps/documentation/places/web-service/reference/rest/v1/places#PriceRange) · [Điều khoản vé chính thức của bảo tàng](https://ticket.baotangchungtichchientranh.vn/terms-and-conditions.html)

Ước tính **0,42 USD** cho 12 attempts theo list price 35 USD/1.000 Text Search Enterprise, trước tín dụng, miễn phí và thuế. **Billing thực tế: N/A** vì phiên làm việc có Places key nhưng không có dữ liệu Cloud Billing để đối chiếu. [Fields theo SKU](https://developers.google.com/maps/documentation/places/web-service/data-fields) · [Bảng giá Google](https://developers.google.com/maps/billing-and-pricing/pricing)

### Diễn tập rollback kỹ thuật

Fixture tạo run v2, sau đó dùng các hàm GET, vote, rank và replay đã compile từ baseline `3336ac2` với cùng DI và PostgreSQL/Redis fixture. GET trả cùng thứ tự, vote cho công viên thành công, replay nhất quán và không phát sinh provider calls. Đây là kiểm chứng chuyển hành vi trên run đã lưu ở tầng use case/ranker, chưa phải triển khai hoặc thay container production.

~~~powershell
$baseline = Join-Path ([IO.Path]::GetTempPath()) 'meetup-e2-baseline-3336ac2'
New-Item -ItemType Directory -Force -Path $baseline | Out-Null
$archive = Join-Path $baseline 'source.tar'
git archive --format=tar -o $archive 3336ac2 src tsconfig.json tsconfig.build.json package.json
tar -xf $archive -C $baseline
$deps = Join-Path $baseline 'node_modules'
if (!(Test-Path -LiteralPath $deps)) {
  New-Item -ItemType Junction -Path $deps -Target (Join-Path (Get-Location) 'node_modules') | Out-Null
}
& .\node_modules\.bin\tsc.cmd -p (Join-Path $baseline 'tsconfig.build.json')
$env:E2_REHEARSAL_BASELINE_DIST = Join-Path $baseline 'dist'
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'evaluates mixed venue prices'
~~~

### Trạng thái exit gate

- Đạt kỹ thuật: mask mọi nhóm, boundary Money, UNKNOWN theo lý do, các strategy và missingness, quyền riêng tư, retry/replay, không đổi schema, không phát sinh provider calls do shadow, tương thích code baseline trên run v2.
- Có live coverage cho trường giá. Chưa có độ phủ giá theo người đủ cho rollout. Chưa có dữ liệu live để đánh giá guardrail coverage, missingness, fairness và ETA.
- Chưa đối chiếu Cloud Billing và chưa có phê duyệt ngưỡng đánh giá. Giữ shadow tự động và ranking hiển thị baseline. Exit gate đầy đủ còn mở.
