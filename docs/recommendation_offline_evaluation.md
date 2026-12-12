# Offline recommendation dataset and evaluation

## Purpose and boundary

BE-25 exports a reproducible, redacted dataset and compares `min-sum`, `min-max`, and `fair-pareto-v1` from immutable recommendation snapshots. It is an offline read-only process: it never calls Places, Routes, weather, Gemini, or any other provider, and it does not train or promote an LTR model.

The data lineage is `recommendation_runs` → `recommendation_candidates` / `recommendation_member_features` → `recommendation_impressions` → `recommendation_feedback_events`. A dataset row exists only for a candidate actually shown to a participant. A candidate that was not shown is **unknown**, never a negative example.

## Fields and leakage rule

Feature fields are snapshot values that existed when the run was requested: ETA/distance, member utility components, candidate quality/category, candidate aggregate utility/rank and temporal context. Labels are created only after exposure from feedback events. `vote`, `selection`, `favorite`, `navigation`, their counts, and all post-recommendation aggregates are excluded from the feature object. The builder emits no raw participant ID, coordinates, origin, token, provider payload, name, phone, or email.

`participantPseudonym` is a deterministic HMAC-SHA256-derived identifier using `OFFLINE_DATASET_PSEUDONYMIZATION_SALT`. Treat the salt as a secret; rotating it creates a new non-joinable dataset version.

## Label policy: `feedback-label-v1`

The highest applicable event wins: `MEETUP_PLACE_SELECTED=3`, `PLACE_VOTED`/`VOTE_CHANGED=2`, `FAVORITE_ADDED`/`NAVIGATION_OPENED=1`, and shown with no action=`0`. The `rawEvents` object preserves counts independently. `MEETUP_COMPLETED` is not a positive label. Candidate rows without an impression are not emitted and remain unknown.

## Running the evaluator

Use a non-production database URL with an approved read-only credential. The command requires explicit dataset and time-split windows and an explicit output path; it has no implicit production destination.

```powershell
$env:OFFLINE_DATASET_PSEUDONYMIZATION_SALT = 'secret-from-secret-manager'
npm run recommendation:offline-evaluate -- `
  --from 2026-01-01T00:00:00.000Z --to 2026-09-01T00:00:00.000Z `
  --train-from 2026-01-01T00:00:00.000Z --train-to 2026-07-01T00:00:00.000Z `
  --validation-from 2026-07-01T00:00:00.000Z --validation-to 2026-08-01T00:00:00.000Z `
  --test-from 2026-08-01T00:00:00.000Z --test-to 2026-09-01T00:00:00.000Z `
  --output outputs/offline-evaluation/dataset.ndjson
```

The command writes three files: NDJSON rows, `dataset.ndjson.manifest.json`, and `dataset.ndjson.report.json`. The manifest records schema/label/redaction versions, time window, row and run counts, observed algorithm/config versions, optional `GIT_COMMIT_SHA`, and a deterministic content SHA-256. Supplying the same source snapshot, salt, window and generator version produces the same row ordering and content checksum.

The retention policy protects a run only when an operator adds an `evaluation` or `export` hold before a long-running export. For a short local fixture run, no hold is necessary. Production evaluation orchestration must create/remove the hold audibly; this CLI is deliberately read-only and does not mutate retention state.

## Metrics and report semantics

Reports include each baseline and HitRate@K, NDCG@K, average ETA, group utility and least-misery utility. Ranking relevance uses only the impressed set. A group with no positive relevance has `HitRate=N/A`; a group with `IDCG=0` is excluded from NDCG and appears in `excludedRunCount`. `coverage` means evaluable groups divided by impressed groups, never a forced zero.

The current command exports the complete redacted dataset and a per-baseline metric report, including group-size, category, and algorithm/config-version breakdowns. A product report cannot be used as a promotion decision until the approved minimum sample, acceptance deltas, ETA/cost guardrails, and fairness formula are supplied.

## Fixtures, verification, and limitations

Unit fixtures cover three-member mixed-category exposure, participant vote versus group selection, navigation/vote/selection precedence, incomplete snapshots, `[from,to)` version filtering, salt/checksum determinism, HitRate/NDCG boundaries, 2/3/5-member segments, unavailable replay state, time-split rejection, and temporary NDJSON/manifest/report artifact output. PostgreSQL integration covers the TypeORM snapshot/impression/feedback join, pseudonymization/redaction, deterministic manifest output, and an `evaluation` hold. Replay is snapshot-only; it has no provider adapter dependency.

The large synthetic integration matrix is deterministic and contains 120 completed runs: 40 each for group sizes 2, 3, and 5; six candidates per run across `cafe`, `restaurant`, `park`, `bar`, and `movie_theater`; 2,400 member-feature rows; and 2,000 impressions. It spans three algorithm/config segments and January/February/March time windows. These rows validate data lineage and metric semantics only; they are not evidence for an LTR or production promotion decision.

This release does not collect GPS or real-world data. Fixture data is sufficient for implementation validation. Meaningful product comparison and any future LTR promotion require consented beta feedback with sufficient coverage across group size, category, and region, followed by Product, Tech Lead, and Security/Privacy approval.


## Planned evaluation extensions (not yet implemented)

[Doc 13 section 8](13_implementation_plan.md#8-lộ-trình-cải-tiến-recommendation-2026-11-27) specifies the phases and gates. Before using new features to make promotion decisions, version the evaluator and define authorized snapshots, samples, confidence and thresholds. Report coverage/unknown by category and segment, threshold violations and worst overrun, budget signal coverage and ranking movement by missingness, candidate recall relative to an authorized wider reference, and ETA/fairness/latency/Places attempts/Routes elements and cost. A wider provider sample is not complete ground truth. Shadow compares on the same run/candidates where applicable; multi-center comparison must control provider budgets. Future ETA accuracy requires consented real-world observations. Never export raw budget, thresholds, coordinates or provider content without an approved lawful basis and applicable retention. No metric in this paragraph is claimed as currently implemented.

## E0 pipeline and cost evidence

Run the fixture commands in the [E0 baseline report](recommendation_e0_baseline.md) for aggregate pipeline counts and dispatched Places/Routes attempts and elements. The existing offline evaluator still measures historical relevance over the impressed set. Its stored route element count covers the effective matrix; it is not used to estimate total dispatched work. Compare quality and cost side by side using these separate sources. Keep a provider billing reconciliation and any live sampling scope as separate evidence.

## E1 comparison plan

Run baseline and the hierarchical retrieval pilot on the same authorized area, location inputs and E0 cap. Compare distinct accepted members supporting each group, groups/branches queried or skipped for budget, unique/eligible/routable coverage and provider work. Use synthetic candidate and ETA fixtures for deterministic shadow comparisons of matching and travel overrun. Add a test that swaps organizer identity while holding accepted preference inputs and eligible locations constant. Use the baseline impression set for relevance and aggregate privacy-safe coverage for threshold analysis.


## E1 fixture và đánh giá trước rollout

Dùng fixture giữ candidate/ETA/seed đồng nhất khi so sánh taxonomy và travel shadow. E1a đo raw/unique/eligible/routable/displayed, số nhóm có ít nhất một eligible chia cho số nhóm đã lập kế hoạch và số nhóm/nhánh bỏ do cap. Tách logical HTTP jobs, attempts, retry và elements. E1b báo known/total, vượt/known và trade-off ETA, phút vượt, least-misery và top-K theo segment. Dùng dữ liệu impressed set khi tính relevance. Fixture candidate chưa hiển thị chỉ dùng cho phân tích retrieval. Live rollout cần review ở các phân đoạn nhóm/độ phân tán/loại địa điểm, denominator, missingness, cỡ mẫu, CI và guardrails chất lượng/chi phí của E0.

## So sánh phần bổ sung E1

Để tái lập phép so sánh lịch sử trước khi hợp nhất taxonomy, dùng fixture HTTP cùng payload và seed để so sánh `baseline`, `recognition` và `variants`. Đếm UNKNOWN trên số canonical unique, eligible mới theo ID sau dedup, và Routes elements đã dispatch. Kịch bản biến thể trả trùng đo chi phí thêm một request khi coverage giữ nguyên.

Với code hiện hành, cả hai mode tạo run dùng cùng một taxonomy. Dùng fixture hợp nhất để kiểm tra hai mode, eligibility theo loại thực tế, Routes elements và replay snapshot lịch sử.


Dùng PostgreSQL và Redis test riêng, cấu hình qua PREFERENCE_TEST_DATABASE_URL và PREFERENCE_TEST_REDIS_URL. Chạy fixture với cap provider bật.

```powershell
$env:RECOMMENDATION_E1_REPORT = '1'
$env:RECOMMENDATION_PROVIDER_BUDGET_ENABLED = 'true'
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'serves the active catalog|classifies legacy and group'
```

## E2 — Budget shadow

Chạy fixture và runner coverage theo [bằng chứng E2](recommendation_budget_shadow_evidence.md#v2--đánh-giá-budget-cho-mọi-ứng-viên). So baseline và shadow trên cùng route features, seed và strategy. Báo `rangePresent / eligible` và `perPerson / eligible` riêng. Với các cặp được chấm, báo `pairsEvaluable / pairsInScope` và `possiblyOver / pairsEvaluable`. Tách nguyên nhân thiếu budget, thiếu range, range lỗi, mâu thuẫn và không rõ/không đúng đơn vị. Khi mẫu số 0, tỷ lệ là N/A. Báo top-K thiếu bằng chứng theo người và least-misery của địa điểm đầu bảng dựa trên cùng thang baseline.

So v1 và v2 ở cùng weight 0,05 để tách thay đổi phạm vi và bằng chứng khỏi thay đổi penalty. Nearby và Text Search live là mẫu khảo sát có chủ đích. Tách số range có mặt khỏi bằng chứng giá một người từ nguồn hợp lệ. Chỉ chia theo category, vùng và budget khi cohort đủ lớn. Đối chiếu HTTP attempts, Routes elements và billing thực tế riêng với ước tính list price. Giữ offline relevance trên impressed set.

## E3 — Tâm nhóm và tự mở rộng bán kính

Dùng [fixture và lệnh tái lập E3](recommendation_e3_evidence.md) để so medoid cố định, tâm trung bình cố định và tâm trung bình tự mở rộng. Giữ nguyên snapshot, category plan, field mask, seed/strategy và cap E0. Fixture căn cứ trên nhóm gần, tách cụm và outlier. In các mẫu số theo nhóm, raw/unique/eligible/routable, bán kính, top-K, ETA/least-misery, latency, Places attempts và Routes elements. Ước tính chi phí tách khỏi billed usage.

Recall là số ID eligible tìm được chia cho kích thước tập tham chiếu synthetic khai báo trong fixture. Giữ mẫu số chung khi so các policy trong một kịch bản. Chú thích khác biệt vùng và đánh dấu địa điểm chỉ vào tập đủ điều kiện sau khi nới bán kính. Tập tham chiếu thực tế cần nguồn được phép, phạm vi rộng đã định nghĩa và có thể thiếu địa điểm. Giữ fixture và in tổng hợp tách khỏi traffic phục vụ người dùng. [Roadmap và exit gate](13_implementation_plan.md#85-e3--tâm-nhóm-và-tự-mở-rộng-bán-kính)


## E4 evaluation

`groupSize` counts participant IDs in member features and means routed/scored group size. `expectedAttendeeCount` is the accepted count from the locked snapshot. A legacy run without this snapshot exports null. Neither field includes a breakdown of individuals or vehicle preferences.

Measure group suitability on the same eligible and routable candidates, ETA, seed and strategy. Report separately the number of places for which a field profile was requested and the number with usable evidence. Record top-K entry changes, ETA, least misery and unknown group-fit counts. Weather pilot comparisons use the same displayed candidates and report coverage/latency without labels for unseen venues. Compare mixed-mode routing with all-two-wheeler under the same provider limits. Run the E4 HTTP fixture with PostgreSQL/Redis Docker and the E0 provider caps enabled. The test uses fake Places, Routes and Open-Meteo responses. The forecast probe uses public locations and makes at most four live Open-Meteo requests. The AI benchmark defaults to a dry-run.

```powershell
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t 'E4 keeps'
node node_modules/ts-node/dist/bin.js src/scripts/probe-open-meteo.ts
node node_modules/ts-node/dist/bin.js src/scripts/preference-ai-benchmark.ts
```

## Release smoke Doc 13 Mục 8.8

Chạy tại thư mục backend với Node.js 22+ và Docker. Dùng PostgreSQL/PostGIS và Redis loopback disposable. Mock fixture không gọi Places/Routes/Gemini/Open-Meteo thật. Bật profile production chỉ cho smoke mock. Runner nạp cấu hình recommendation production và xác minh versions trên response, dùng URL/credentials test và tự tạo/dọn Docker project. Jest integration/E2E khác runner này vì loader ưu tiên file `.env`; các biến `PREFERENCE_TEST_*` ghi đè kết nối local. Kiểm tra policy/budget trong `.env` trước khi chạy và tránh cấu hình average nếu hard cap đang tắt.

```powershell
$env:RECOMMENDATION_SEARCH_POLICY = 'medoid-fixed'
$env:ROUTES_ROUTING_PREFERENCE = 'TRAFFIC_UNAWARE'
$env:RECOMMENDATION_E1_TRAVEL_SHADOW_ENABLED = 'false'
$env:RECOMMENDATION_PLACE_SUITABILITY_SHADOW_ENABLED = 'false'
$env:RECOMMENDATION_PROVIDER_BUDGET_ENABLED = 'true'
$env:RECOMMENDATION_PLACES_HTTP_ATTEMPTS = '8'
$env:RECOMMENDATION_ROUTES_HTTP_ATTEMPTS = '12'
$env:RECOMMENDATION_ROUTES_TOTAL_ELEMENTS = '300'
$env:RECOMMENDATION_PROVIDER_CONCURRENCY = '1'
$env:RECOMMENDATION_PROVIDER_DEADLINE_MS = '30000'
npm run test:meetup:random -- --mode mock --production-config --runs 2 --seed 42 --min-members 2 --max-members 2
```

Seed 42 cố định input, dùng một legacy request và một `group_preferences`. Chế độ mock gửi `filters.weatherPolicy: "OFF"` để chạy baseline không gọi Open-Meteo. Xem `index.json` và các stage trong thư mục `.tmp/meetup-smoke/seed-42-*/` vừa được in. Mỗi flow đi từ tạo meetup đến finish có organizer finalize. Dữ liệu fixture và provider accounting kiểm tra hành vi release, với live coverage, latency production, billing và E5 nằm ngoài kết quả smoke.

Kết quả 05/12/2026, artifact local `.tmp/meetup-smoke/seed-42-b9e06c69/index.json`, 2/2 meetup `finished` (15 bước HTTP mỗi flow). Cả hai response xác nhận `recommendation-config-production-v2`, `closing-policy-off-v1`, `TRAFFIC_UNAWARE`, weather OFF và provider budget suffix `8.12.300.1.30000`.

| Request | Kết quả / top-K | Places HTTP attempts | Routes HTTP attempts | Routes elements |
| --- | ---: | ---: | ---: | ---: |
| Legacy | 2/2 | 1 | 1 | 12 |
| `group_preferences` | 4/4 | 4 | 1 | 48 |

Để chạy bộ hồi quy, chuẩn bị PostgreSQL/PostGIS 17 và Redis 7 local trên cổng loopback riêng, rồi dùng đúng URL của database disposable. Integration và E2E dùng chung Redis/database nên chạy tuần tự.

```powershell
docker run -d --name meetup-e88-postgres -p 127.0.0.1:25442:5432 -e POSTGRES_USER=meetup -e POSTGRES_PASSWORD=meetup -e POSTGRES_DB=meetup postgis/postgis:17-3.5-alpine
docker run -d --name meetup-e88-redis -p 127.0.0.1:26389:6379 redis:7-alpine
# Wait for pg_isready and redis-cli ping before migrating.
docker exec meetup-e88-postgres pg_isready -U meetup -d meetup
docker exec meetup-e88-redis redis-cli ping
$env:DATABASE_URL = 'postgresql://meetup:meetup@127.0.0.1:25442/meetup'
$env:DATABASE_DIRECT_URL = $env:DATABASE_URL
$env:REDIS_URL = 'redis://127.0.0.1:26389'
$env:PREFERENCE_TEST_DATABASE_URL = $env:DATABASE_URL
$env:PREFERENCE_TEST_REDIS_URL = $env:REDIS_URL
npm run migration:run
npm run typecheck
npm run build
npx tsc --noEmit --strict --skipLibCheck docs/fe-integration/fe-api-types.ts
npm test -- --runInBand
npm run test:integration
npm run test:e2e -- --runInBand
git diff --check
```

Kết quả local gồm 77 unit suites (432 pass), 6 integration suites (49 pass) và 9 E2E suites (103 pass). Không skip. Lần chạy E2E đầu phát hiện `.env` chọn `average-adaptive` mà shell chưa bật hard cap. Lần kiểm chứng bật bộ cap ở trên theo yêu cầu validator; runner smoke vẫn nạp cấu hình độc lập. Rollback policy nằm trong E2E recommendation. Khi có artifact local của commit `127b353`, có thể đặt `E3_REHEARSAL_BASELINE_DIST` tới thư mục `dist` để thử cả code trước E3 với snapshot mới. Integration kiểm tra taxonomy và vehicle up/down/up trên PostgreSQL thật. Xem [kết quả và checklist](13_implementation_plan.md#88-bàn-giao-và-release).
