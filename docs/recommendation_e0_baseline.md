# E0 — Baseline, dữ liệu và chi phí recommendation

Baseline của workspace trước E0 là commit `6f62428`. Các số đo HTTP trong tài liệu này dùng Google HTTP fixture, chạy NestJS với PostgreSQL 17 và Redis 7 riêng. Không gửi request Google/Gemini và không ghi dataset địa điểm vào test.

## Phiên bản và cấu hình baseline

| Hạng mục | Giá trị đã đối chiếu |
|---|---|
| Engine / ranking / feature | `recommendation-engine-v2` / `fair-pareto-v1` / `recommendation-features-v1` |
| Config dev, test và staging | `recommendation-config-dev-v2`, closing `closing-policy-dev-v1` bật |
| Config production | `recommendation-config-production-v2`, closing `closing-policy-off-v1` |
| Places | `google-place-category-map-v1`, `google-places-text-search-v2-scheduled-opening`, medoid, 4 lượt tìm trang logic, tối đa 3 category, target 20, max 30 ứng viên |
| Category | `bar`, `cafe`, `movie_theater`, `park`, `restaurant` |
| Routes | 625 elements mỗi batch, request timeout adapter mặc định 8 giây và tối đa 2 attempts mỗi lượt logic, traffic mặc định `TRAFFIC_UNAWARE` |
| Policy khác | Context hiện dùng `TWO_WHEELER`, weather `OFF` ở composition root, `tauSeconds=1200`, weights travel/preference/quality 0.60/0.30/0.10, max top-K 5 |
| Preference và giá | Budget nullable vào context. Ranking hiện dùng travel, preference và quality. Places runtime chưa request price fields |

Endpoint candidate-only dùng chung Places adapter, nhưng là một tìm kiếm độc lập, không tạo `RecommendationRun`, vẫn dùng tâm trung bình và chính sách retry trước E0. Policy theo run và báo cáo E0 được áp dụng ở endpoint tạo recommendation run.

## Accounting và giới hạn

- `logical.places` đếm lượt gọi tìm trang ở generator, bao gồm lượt bắt đầu xử lý nhưng bị cap trước khi adapter gửi HTTP. `logical.routes` đếm batch chuyển tới adapter, bao gồm batch traffic fallback. `attempts` chỉ tính khi chuyển sang gửi HTTP. Một attempt timeout đã dispatch vẫn tính. Retry của adapter và fallback cùng dùng ngân sách của run.
- `routeElements` là tổng `origins × destinations` của từng payload Routes đã dispatch. Các cột `routeBatchCount` và `routeElementCount` trên snapshot/public API tiếp tục mô tả ma trận kết quả cuối cùng. Metric cũ `recommendation_route_elements_total` cũng giữ nghĩa này.
- `recommendation_provider_http_attempts_total`, `recommendation_provider_route_elements_dispatched_total` và `recommendation_provider_http_outcomes_total` phân nhóm theo request profile hữu hạn. Profile thể hiện field mask Places hoặc travel mode/traffic của Routes. Đây là nhóm kỹ thuật phục vụ đối chiếu SKU. SKU xác nhận, đơn giá, chi phí ước tính và chi phí hóa đơn hiện **N/A**. HTTP status được ghi ở event của attempt, không dùng ID làm metric label.
- `recommendation_provider_attempt` có event khi dispatch và khi nhận outcome, cùng run ID kỹ thuật và sequence để đối chiếu. Worker chết có thể thiếu event outcome hoặc summary. Event dispatch đã giao tới log sink vẫn dùng để đối chiếu. Telemetry là best effort. `recommendation_pipeline` ghi số liệu đã quan sát khi run hoàn tất hoặc throw. Log không giữ raw input.
- `raw` là số candidate sau normalize và giới hạn kết quả ở generator, gồm duplicate. `retrievedCandidates` là số đã normalize trên các trang thành công trước giới hạn candidate của generator, vẫn có ngay cả khi trang sau lỗi. `unique` là số canonical ID ở filter trước điều kiện eligibility. `eligible` là số sau radius/category/opening/weather. `routable` là số có route đủ cho từng valid member. `displayed` là số rank trong effective K của snapshot đã commit, khác với số impression FE đã ghi. Stage chưa hoàn tất dùng `null`.
- `acceptedMembers` là accepted membership khi lấy context. `validMembers` có vị trí hợp lệ dùng cho engine. Dispersion là nhóm khoảng cách xa nhất từ medoid, gồm ≤1 km, ≤5 km và >5 km. Stage `context` gồm chuẩn bị context và reserve run. Các stage còn lại là Places, filter/temporal, Routes, ranking/tạo snapshot, và persist. Thời gian đo bằng đồng hồ monotonic.
- Coverage có mẫu số rõ: hợp lệ/unique, route đủ/eligible, rating thiếu/eligible, giờ mở cửa unknown/eligible khi bật scheduled-opening, và displayed/routable. `routeFailures` đếm cặp thiếu route của ma trận cuối nếu tính được. Không quy đổi giá trị null thành zero.

Bật `RECOMMENDATION_PROVIDER_BUDGET_ENABLED=true` tại môi trường đã duyệt, rồi đặt đủ năm biến số nguyên dương trong `.env.example`. Policy giữ giới hạn batch và logical page cũ. Nó chặn attempt vượt cap hoặc concurrency trước dispatch. Timeout của HTTP bị rút ngắn theo thời gian còn lại, retry chờ 150 ms nếu còn thời gian. Deadline provider bắt đầu sau transaction reserve và áp dụng chung cho Places/Routes trong run. Worker recovery 120 giây vẫn là lifecycle riêng.

Nếu hết cap giữa các trang Places, run dùng lỗi `PLACE_SEARCH_UNAVAILABLE` hiện có. Nếu hết cap giữa các batch Routes, run lỗi `ROUTE_MATRIX_UNAVAILABLE` và không dùng kết quả route một phần. Traffic fallback dùng ngân sách còn lại và giữ nguyên xử lý toàn ma trận. Retry cùng idempotency key trả run hiện có. Tắt flag để quay lại lịch gọi baseline. Telemetry vẫn ghi nhận. Run mới có policy dùng suffix `+provider-budget-v1.<placesAttempts>.<routesAttempts>.<routeElements>.<concurrency>.<deadlineMs>` trên `providerRequestOptionsVersion`. Ranking config và replay snapshot giữ format hiện có.

## Tái lập trên fixture

Chỉ trỏ biến test đến PostgreSQL và Redis test đã sẵn sàng, áp dụng migrations trước. Chạy integration và E2E tuần tự khi dùng cùng Redis DB vì fixture QR có bước xóa dữ liệu Redis test. Ví dụ PowerShell với Docker fixture dùng các cổng 25432/26379:

```powershell
$env:PREFERENCE_TEST_DATABASE_URL='postgresql://meetup:meetup@127.0.0.1:25432/meetup'
$env:PREFERENCE_TEST_REDIS_URL='redis://127.0.0.1:26379'
$env:RECOMMENDATION_E0_REPORT='1'
npm run test:e2e -- --runInBand --runTestsByPath test/recommendation-runs.e2e-spec.ts -t 'reproduces the E0 baseline|records provider attempts'
npm test -- --runInBand provider-accounting
npm test -- --runInBand offline-evaluation
```

Output `E0_FIXTURE_REPORT` và `E0_FIXTURE_FAILURE` chỉ có số liệu tổng hợp. Các số millisecond sẽ thay đổi theo máy. Các case này xác minh cách đếm tại môi trường test.

### Kết quả fixture ngày 02/12/2026

| Case | Raw → unique → eligible → routable → displayed | Places logic / HTTP | Routes logic / HTTP / elements |
|---|---|---:|---:|
| Thành công, policy tắt | 3 → 3 → 3 → 3 → 2 | 1 / 1 | 1 / 1 / 6 |
| Routes 503, policy tắt | 1 → 1 → 1 → N/A → N/A | 1 / 1 | 1 / 2 / 4 |
| Routes 503, cap Routes = 1 | 1 → 1 → 1 → N/A → N/A | 1 / 1 | 1 / 1 / 2 |

Case thành công có 2/2 participant hợp lệ, eligible/unique 3/3, routable/eligible 3/3, rating thiếu 3/3 và displayed/routable 2/3. Hai candidate top-K theo thứ hạng được xác minh qua snapshot và replay. Replay của version hiện tại và label legacy trên fixture cùng fingerprint, 0 provider calls. Snapshot có ranking config version không được runtime hỗ trợ tiếp tục trả `RECOMMENDATION_REPLAY_VERSION_MISMATCH`. Lượt policy bật giữ cùng số lượng và kết quả cho case thành công. Lượt thất bại bật cap chặn một retry trước dispatch. Lượt baseline đo context 426 ms, Places 69 ms, filter 1 ms, Routes 21 ms, ranking 46 ms, persist 301 ms cho case thành công ở lần chạy local.

Để tái lập case cap, đặt các biến dưới đây trước khi chạy cùng lệnh E2E có `-t` ở trên. Các giá trị chỉ dùng cho fixture.

```powershell
$env:RECOMMENDATION_PROVIDER_BUDGET_ENABLED='true'
$env:RECOMMENDATION_PLACES_HTTP_ATTEMPTS='1'
$env:RECOMMENDATION_ROUTES_HTTP_ATTEMPTS='1'
$env:RECOMMENDATION_ROUTES_TOTAL_ELEMENTS='6'
$env:RECOMMENDATION_PROVIDER_CONCURRENCY='1'
$env:RECOMMENDATION_PROVIDER_DEADLINE_MS='10000'
```

### Kiểm thử đã chạy

- `npm run typecheck`, `npm run build` và `git diff --check` đạt.
- `npm test -- --runInBand`: 352/352. Bao gồm 429 → retry, timeout → retry, invalid response, traffic fallback giữ toàn bộ ma trận cùng policy, cap tổng elements, concurrency và deadline trong backoff.
- `npm run test:integration`: 46/46. `npm run test:e2e -- --runInBand`: 87/87. Hai suite dùng PostgreSQL/Redis Docker. Lượt E2E với cap bật chạy thêm 2/2 test E0.

## Nearby sample và đánh giá E1–E5

Đối chiếu file Nearby cục bộ tại E0 xác nhận sample dùng 85 lượt, có 1.000 ID unique, trong đó 378/1.000 có cả hai field giá. Các nhóm chồng lấp theo `types`: restaurant 238/332, cafe 129/177, bar 27/43, park 1/21, movie theater 0/4, shopping mall 0/11. Nhóm ít mẫu có độ bất định cao. Không request group/parking/reservable/opening nên các field đó là chưa quan sát. Nearby theo lưới và nhóm type là sample có selection bias, không đại diện Text Search runtime. Raw Google sample không được dùng trong runner, snapshot E0 hoặc export.

Live Text Search coverage, billing và latency production là **N/A**. Trước khi đo live, nhóm phải có phạm vi được phép, kiểm tra tài liệu provider chính thức, field mask, điều khoản lưu và xuất dữ liệu, retention, quota/chi phí, và người chịu trách nhiệm duyệt. Bắt đầu từ sampling hạn chế được phê duyệt. Dùng snapshot được phép hoặc fixture synthetic cho replay. Không lưu nội dung provider thô chỉ để phục vụ Bước E0.

| Phần đánh giá | Định nghĩa trước khi chạy |
|---|---|
| Phân đoạn | Category, vùng áp dụng có phép, quy mô nhóm, dispersion, phiên bản và mức missingness. Ghi số run và số candidate/members có thể đánh giá mỗi segment. |
| Coverage | Eligible/unique, routable/eligible, field known/đối tượng có thể áp dụng. Báo cả missing và not-applicable riêng. Ghi denominator và dùng khoảng tin cậy phân cụm theo run khi nhiều candidate cùng một run. |
| Relevance | Dùng impressed set trong offline evaluator. HitRate và NDCG theo rule hiện có. Candidate không có impression không dùng làm negative. |
| Fairness và ETA | A/B hoặc shadow trên input tương đương. Đo max ETA, ETA trung bình, least-misery và top-K movement. Làm rõ unit và segment. |
| Chi phí và latency | Báo p50/p95 theo run, tổng HTTP attempts/elements, retry và tỷ lệ chạm cap. Cost đối chiếu SKU và billing khi có. |
| Duyệt | Product/Tech Lead duyệt cỡ mẫu tối thiểu theo độ chính xác cần đạt và chốt biên chấp nhận trước thử nghiệm. Nếu segment chưa đủ mẫu, đánh dấu chưa đủ bằng chứng và giữ chế độ hiện tại. Security/Privacy xác nhận scope dữ liệu. Các ngưỡng production đang chờ duyệt. |

E0 xác minh baseline kỹ thuật và accounting. Chất lượng live và quyết định rollout E1–E5 cần evidence theo từng gate.
