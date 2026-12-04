# E3 — Benchmarks, giới hạn và rollback

## Baseline và cách tái lập

Baseline `127b353` dùng `recommendation-engine-v2`, config dev `recommendation-config-dev-v2`, taxonomy `google-group-taxonomy-v4-unified` và feature schema `recommendation-features-e1a-v1`. Trước khi sửa, hai E2E E0/E1 chạy trên PostgreSQL/Redis local. Fixture legacy E1 ghi 4 raw/unique, 2 eligible/routable, top-K `garden-1, park-1`, 1/1 HTTP Places/Routes và 4 dispatched Routes elements. Replay và retry không gọi provider.

Fixture E3 dùng Nest HTTP, Google Places/Routes HTTP giả lập và PostgreSQL/Redis local. Cả ba policy dùng cùng cap 4 logical Places pages, field mask và seed theo request của cùng kịch bản. Fixture đặt tối đa 8 Places attempts, 12 Routes attempts, 300 total Routes elements, concurrency 1 và deadline 30 giây. Mỗi case chỉ tạo một run; ba nhánh benchmark chạy độc lập qua vòng mới. Trong E3 adaptive, Places và Routes hữu hạn nhờ cấu hình E0, có cùng accounting qua mỗi radius.

~~~powershell
$env:PREFERENCE_TEST_DATABASE_URL = '<local test PostgreSQL URL>'
$env:PREFERENCE_TEST_REDIS_URL = '<local test Redis URL>'
$env:RECOMMENDATION_PROVIDER_BUDGET_ENABLED = 'true'
$env:RECOMMENDATION_PLACES_HTTP_ATTEMPTS = '8'
$env:RECOMMENDATION_ROUTES_HTTP_ATTEMPTS = '12'
$env:RECOMMENDATION_ROUTES_TOTAL_ELEMENTS = '300'
$env:RECOMMENDATION_PROVIDER_CONCURRENCY = '1'
$env:RECOMMENDATION_PROVIDER_DEADLINE_MS = '30000'
$env:E3_FIXTURE_REPORT = '1'
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'benchmarks three search policies|shares the page cap'
~~~

Để đối chiếu các fixture baseline e0/e1, đặt `RECOMMENDATION_E0_REPORT=1` và `RECOMMENDATION_E1_REPORT=1` khi chạy các case `reproduces the E0 baseline` và `classifies legacy and group` với `medoid-fixed`. `E3_FIXTURE_REPORT` chỉ in dữ liệu tổng hợp của fixture.

## Kết quả benchmark cùng ngân sách

| Segment và policy | Raw / unique / eligible / routable | Coverage nhóm | Places / Routes HTTP | Routes elements | Bán kính thành công | Top-1 ETA trung bình / max (s) | Least-misery |
|---|---|---:|---:|---:|---:|---:|---:|
| Gần, medoid | 1/1/1/1 | 1/1 | 1/1 | 2 | 2 km | 248 / 248 | 0,7280 |
| Gần, tâm trung bình cố định | 1/1/1/1 | 1/1 | 1/1 | 2 | 2 km | 248 / 248 | 0,7280 |
| Gần, tâm trung bình adaptive | 1/1/1/1 | 1/1 | 1/1 | 2 | 2 km | 248 / 248 | 0,7280 |
| Outlier, medoid | 0/0/0/0 | 0/1 | 1/0 | 0 | N/A | N/A | N/A |
| Outlier, tâm trung bình cố định | 1/1/1/1 | 1/1 | 1/1 | 3 | 2 km | 575,3 / 630 | 0,5949 |
| Outlier, tâm trung bình adaptive | 1/1/1/1 | 1/1 | 1/1 | 3 | 2 km | 575,3 / 630 | 0,5949 |
| Hai cụm, medoid | 1/1/1/1 | 1/2 | 2/1 | 2 | 2 km | 588,5 / 929 | 0,5167 |
| Hai cụm, tâm trung bình cố định | 2/2/0/0 | 0/2 | 2/0 | 0 | N/A | N/A | N/A |
| Hai cụm, tâm trung bình adaptive | 2/2/1/1 | 1/2 | 2/1 | 2 | 3 km | 589 / 916 | 0,5197 |

Mẫu số coverage là số nhóm planner lên lịch. Các lượt gọi ở bảng không retry, nên logical và HTTP bằng nhau. Một trong ba case adaptive mở rộng. Hai Places pages ở 2 km đã trả quán nằm trong 3 km, nên recovery dùng pool và chỉ gọi Routes. Ở case outlier, riêng thay đổi tâm làm tăng coverage trong cùng bán kính. ETA và least-misery là số giả lập.

Recall tương đối, với mẫu tham chiếu rộng là các địa điểm eligible đã chỉ định trên bản đồ synthetic của từng kịch bản. Nhóm gần có mẫu số 1, cả ba tìm được 1/1. Outlier có mẫu số 1, lần lượt 0/1, 1/1, 1/1. Hai cụm có mẫu số 2 gồm quán phía Tây và quán giữa vùng mở rộng, lần lượt 1/2, 0/2, 1/2. Với hai cụm, tâm trung bình 2 km chưa thu được quán đủ bán kính; quán từ pool chỉ thành eligible khi lên 3 km. Hai policy thành công tìm được hai ID khác nhau. Fixture không suy rộng thành recall của toàn bộ địa điểm thật.

Latency HTTP end-to-end quan sát từ 137 đến 367 ms trong một lần chạy chín mẫu trên fixture local, gồm overhead Docker và khác biệt warm-up. Đây không phải ngưỡng production hoặc số đo Google thật. Live coverage, giá và hóa đơn cho E3 là N/A. Các lượt có provider ports giả lập nên không phát sinh chi phí Google.

## Cases phục hồi và rollback

- Hai lượt ở 2 km, hai lượt ở 3 km, rồi lấy ứng viên đã buffer ở 4 km. Xác nhận không gọi Places lần thứ năm và không mang page token 2 km tới 3 km.
- Một candidate thiếu route đã xác minh ở vùng đầu. Vùng sau chỉ dispatch Routes cho candidate mới. Ma trận thiếu phần tử, HTTP 429, deadline và hết Routes elements đều giữ lỗi provider. Case tất cả candidate xác nhận không có route trả NO_ROUTABLE_CANDIDATES. Không tăng bán kính để phục hồi lỗi provider, meetup về COLLECTING.
- Fixture một kết quả có warning thiếu K, còn vote được. GET thấy meetup chưa chốt sau vote. Organizer finalize theo contract hiện hành. Retry và replay không tăng provider calls.
- Diễn tập rollback cục bộ. Tạo run bằng policy adaptive, chuyển lựa chọn deployment về medoid trong fixture rồi dùng các hàm GET, rank, replay, vote và finalize đã build từ `127b353` với cùng dữ liệu PostgreSQL/Redis. Rank và snapshot kết quả giữ được, replay consistent và các thao tác vote/chốt thành công. Code baseline đọc run E3 nhưng chưa project radius metadata. Đây là diễn tập tương thích nghiệp vụ và dữ liệu, chưa thay container production.

~~~powershell
$baseline = Join-Path ([IO.Path]::GetTempPath()) 'meetup-e3-baseline-127b353'
New-Item -ItemType Directory -Force -Path $baseline | Out-Null
$archive = Join-Path $baseline 'source.tar'
git archive --format=tar -o $archive 127b353 src tsconfig.json tsconfig.build.json package.json
tar -xf $archive -C $baseline
$deps = Join-Path $baseline 'node_modules'
if (!(Test-Path -LiteralPath $deps)) {
  New-Item -ItemType Junction -Path $deps -Target (Join-Path (Get-Location) 'node_modules') | Out-Null
}
& .\node_modules\.bin\tsc.cmd -p (Join-Path $baseline 'tsconfig.build.json')
$env:E3_REHEARSAL_BASELINE_DIST = Join-Path $baseline 'dist'
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'benchmarks three search policies'
~~~

## Kiểm thử và trạng thái gate

Kiểm thử toàn bộ trên máy local ghi nhận 416 unit, 48 integration và 102 E2E pass. Các case E3 dùng Google fixture. Các giới hạn kỹ thuật đã kiểm chứng gồm logical Places không vượt 4, retry và Routes elements tuân cap, retry/replay không dispatch, và lựa chọn một kết quả vẫn trọn quy trình vote/chốt. Guardrails chất lượng cần duyệt riêng gồm tỷ lệ run có kết quả, độ phủ nhóm, tỷ lệ nới bán kính, ETA lớn nhất, least-misery, p95 latency và chi phí provider trên mỗi run.


Policy `medoid-fixed` vẫn mặc định. `average-fixed` có thể dùng làm nhánh đo đổi tâm. `average-adaptive` dành cho pilot đã khai báo đủ provider caps. Cả hai giữ contract API cũ dạng additive. Không cần migration vì kết quả dùng JSONB hiện có. Hành vi bán kính bắt đầu chỉ áp dụng khi chọn adaptive; GET và retry lịch sử tiếp tục dựa trên snapshot đã lưu.

Bằng chứng kỹ thuật có fixture, OpenAPI/FE, benchmark cùng cap và rollback read/vote/finalize/replay. Gate rollout vẫn mở vì chưa có dữ liệu đại diện hay ngưỡng được duyệt cho coverage, ETA/fairness, latency và cost. Trước khi bật cho người dùng cần chốt guardrail và thời điểm áp dụng semantics mới của bán kính; không dùng số đo synthetic để kết luận chất lượng production.
