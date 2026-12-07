# Place collection, member budget, and AI preference input

## Place data for local experiments

`outputs/place-data/hcmc-osm-places.json` contains 1,000 named places collected from OpenStreetMap in central Ho Chi Minh City. The collector is `src/scripts/collect-hcmc-places.ts`; run it with:

```sh
npm run places:collect-hcmc
```

Use `PLACE_COLLECTION_LIMIT` to change the target (1–10,000), or pass an output path after `--`. The default file is a local collection artifact, not a runtime recommendation index. It includes OSM `tags`, derived `types`/`primaryType`, coordinates, address components, opening hours, website/phone when mapped, and `priceLevel`/`priceRange` only when the source explicitly provides parseable tags. OSM does not provide Google's primary type or standardized price fields, so those fields can be null or the primary type is explicitly marked as an OSM tag mapping.

The dataset is OpenStreetMap data under ODbL 1.0. Preserve the attribution and license metadata in the artifact and downstream exports. It is not Google Places content. Bulk export/storage of Google Maps content is restricted; Google's Place IDs are exempt, and coordinates have limited caching exceptions. For live Places API integration, request only the fields needed for an interactive result and follow the current [Places API policies](https://developers.google.com/maps/documentation/places/web-service/policies).

## Per-participant meetup budget

`meetup_participants.budget_vnd` is nullable and accepts a nonnegative int32 number of VND (0–2,147,483,647). `PUT /api/v1/meetups/:meetupId/preferences` accepts:

```json
{
  "preferences": [{ "activityTagId": 2, "level": "high" }],
  "budgetVnd": 250000
}
```

Omitting `budgetVnd` preserves the current value; sending `null` clears it. `GET .../preferences` returns the caller budget. Meetup detail and preference summary include private preference/budget fields only for the caller; fields for other participants are omitted. Summary no longer returns submitted/fallback counts because they can reveal information in small groups. Recommendation context receives each accepted participant's `budgetVnd`; this change does not implement filtering, penalties, or other budget ranking behavior.

## AI preference draft

`POST /api/v1/meetups/:meetupId/preferences/suggest` returns **schemaVersion 2**. This is a breaking change for the earlier AI draft client: remove `conversation`, send server-owned `suggestionId` + `revision` on subsequent turns, and pair `aiSuggestionId` + `aiSuggestionRevision` on confirmation. The ordinary manual PUT remains compatible.

- `clarification`: display `replyText`; send the next text/audio with the returned ID and revision. No confirmation payload.
- `proposal`: display `effectivePreferences`, `budgetVnd`, and any audio `transcript` for review. Allow edits. Only an explicit Confirm action sends `confirmation` (with edits) through the existing PUT.
- `manual_fallback`: display the active tags and ordinary form. Keep the user's current local edits. Do not send AI IDs on a manual save.

### FE flow and merge rules

1. POST `{}` to open a session without spending a model call, or start directly with `{"message":"Muốn đi cà phê, tối đa 200k riêng mình"}`.
2. POST the next answer with `suggestionId` and `revision` from the last response. Send text **or** audio. Do not replay client history. Disable overlapping submissions and discard late responses from older local requests.
3. Display `effectivePreferences` (including profile fallback); `preferences` contains the complete explicit selection that PUT replaces. For a budget-only change, `preferences: []` can legitimately preserve profile fallback. Never substitute the display array automatically.
4. The model emits changes, not a replacement list. The domain merges changes into the existing selection. Untouched tags and budget survive. Removing the final tag through AI falls back to manual input because an empty explicit list restores profile fallback.
5. Budget actions are `keep`, `set`, `clear`. `confirmation` omits `budgetVnd` for keep, sends a number for set, and null for clear. If the user edits budget in the review form, send that explicit edit. Zero is valid; never use truthiness to decide whether to send it.
6. Group totals, ranges and vague budgets require clarification. `{"suggestionId":"...","revision":1,"skipBudget":true}` abandons pending budget changes and preserves the saved budget; send no text/audio alongside it. Budget is optional.
7. On Confirm, PUT the reviewed complete selection with both AI provenance fields. Do not auto-save a proposal or invoke the recommendation engine merely because a proposal arrived.

Example confirmation payload (tag IDs must come from the active catalog):

```json
{
  "preferences": [{"activityTagId": 2, "level": "high"}],
  "budgetVnd": 200000,
  "aiSuggestionId": "c6a9aa92-8123-4e26-8823-e8d19cf14507",
  "aiSuggestionRevision": 1
}
```

### Sessions, expiry and failure handling

- Redis holds normalized draft state, actor/meetup scope, fingerprints and revisions with an absolute TTL (default 15 minutes). Turns do not extend expiry. No SQL preference write occurs until PUT.
- A draft lease serializes turns and confirmation. Each model call reserves a revision before calling the provider. First-time confirmation requires the matching proposal, actor, meetup, revision and absolute expiry.
- PostgreSQL saves the latest private AI confirmation receipt on the participant row in the same transaction as preference, budget and outbox. The receipt holds suggestion ID, payload hash and original response. Revision, sorted tags and omitted/null/zero budget semantics are covered by the hash. Exact retry of the latest confirmation returns its original response even after Redis loss. A different payload for that suggestion returns `409 PREFERENCE_DRAFT_CONFLICT`. A newer AI confirmation replaces the receipt. Manual PUT leaves it in place. Membership authorization still applies.
- SQL rollback leaves the proposal available until its normal expiry. A Redis outage before commit returns 503 and leaves the manual PUT available. Receipts are retained for the lifetime of the participant row and deleted with it by foreign-key cascade. They contain the private confirmation response and must be kept out of diagnostics and exports.
- Draft freshness checks the current meetup/member snapshot, active catalog and profile fallback under the write transaction. The organizer uses the same caller-only flow as every other participant.
- At most 5 model turns and 3 clarification responses per session. Provider-call quota defaults to 6/minute and 60/day per user. A separate admission limit defaults to 30 requests/minute per user, including empty sessions, before database access or audio parsing. Admission rejection returns 429; Redis admission failure returns 503 and manual PUT remains available. Provider calls have a shared timeout and at most one short retry for transient HTTP failures.
- Disabled AI, rate limit, provider timeout/error, invalid model output or session-store failure returns HTTP 200 `manual_fallback` with a safe `fallbackReason`. The disabled/rate-limit path can return saved values rather than an earlier unsaved draft; FE must preserve its local editor.
- Invalid inputs/audio: 400 `INVALID_INPUT`. Missing/unowned/expired continuation: 404 `PREFERENCE_DRAFT_NOT_FOUND`. Busy/reused/revision mismatch: 409 `PREFERENCE_DRAFT_CONFLICT`. Changed saved data: 409 `PREFERENCE_DRAFT_STALE`. Redis unavailable during confirmation: 503 `PREFERENCE_DRAFT_UNAVAILABLE`. For 404/409, offer a new draft or manual editing. For an in-flight conflict, wait for that request before retrying.

### Text, audio and privacy

Text is limited to 2,000 characters. Audio uses `audioBase64` with `audioMimeType`: WAV, MP3/MPEG, OGG, WebM, FLAC, AAC or M4A. Limits: 2,000,000 decoded bytes and 60 seconds, with a 4 MB HTTP JSON body cap. The backend checks actual format, audio tracks and measurable duration. Video, MIME spoofing and recordings with missing/invalid duration are rejected. Browser WebM recordings may lack duration; FE should record/export a supported measurable file or offer text entry.

The Gemini adapter accepts text/audio and returns structured extraction. The domain independently validates nested keys, enums, active tag IDs, duplicate tags and verbatim evidence. Budget amounts must match the deterministic VND parser. Audio transcription can still be wrong: show it for correction and start the next text turn with the correction. Schema/evidence validation cannot prove semantic accuracy.

The application does not persist raw text, audio, transcript or evidence in Redis/SQL/logs. Normalized tags and budget **are** temporarily stored in Redis until TTL. Provider handling of submitted content is governed by the project's Gemini account terms. Application telemetry contains suggestion ID, AI usage, proposed/final tag IDs, outcome, safe failure reason, prompt version, revision and duration; it excludes raw text/audio and budget amounts. Do not enable HTTP request-body logging for these routes.

The model never calls tools or writes preferences. Requests for unsupported constraints fall back to the form. The existing engine's `avoid` means lower preference, not a hard exclusion; do not promise allergy/accessibility/smoke-free guarantees from these tags.

### Configuration and DDD ownership

| Setting | Default | Purpose |
|---|---|---|
| `MEETUP_PREFERENCE_AI_ENABLED` | `false` | Feature switch; manual form remains available |
| `GEMINI_API_KEY` | unset | Provider credential |
| `MEETUP_PREFERENCE_AI_MODEL` | `gemini-2.5-flash-lite` | Configurable; benchmark before choosing a production model |
| `MEETUP_PREFERENCE_AI_TIMEOUT_MS` | `8000` | Shared deadline, including any retry |
| `MEETUP_PREFERENCE_AI_SESSION_TTL_SECONDS` | `900` | Absolute session lifetime |
| `MEETUP_PREFERENCE_AI_REQUESTS_PER_MINUTE` | `6` | User-level admission limit |
| `MEETUP_PREFERENCE_AI_REQUESTS_PER_DAY` | `60` | User-level daily admission limit |

The Meetups domain owns extraction validation, budget normalization and merge rules in `domain/services/preference-draft.ts`. Application use cases coordinate authorization, sessions, versions, confirmation and telemetry through ports. Infrastructure implements Gemini, Redis and audio parsing. HTTP DTOs/OpenAPI and FE integration types expose the contract. No new budget ranking algorithm is implemented.

### Verification and rollout limits

Unit tests cover domain merge and validation, Gemini retry/timeouts and real WAV parsing. The HTTP and Redis integration suites below cover concurrent requests with the actual stores. Before production rollout, evaluate recordings from real devices and a larger labeled dataset with agreed quality thresholds.

Track proposal-to-confirmation rate, tag-edit rate, turns to confirmation, fallback reasons, latency and provider cost. Do not claim a quality score before a labeled evaluation. The Jest command enables VM modules because the audio parsers are ESM.

## Database rollout

The preference-round baseline ends with migration 179234. E1 adds migrations 179235–179238. Follow the [two-release deployment and rollback steps](13_implementation_plan.md#832-hợp-nhất-catalog-và-taxonomy). Existing clients may omit budget. See the rollout and rollback steps in Doc 13 section 8.1.2. Migration 179234 keeps the receipt for participants with exactly one legacy receipt. Legacy receipts have no reliable commit order, so participants with multiple old receipts use GET to reconcile current state or start a new draft. Rollback restores the receipt table from the one remaining receipt per participant.

## Google Places sample for category research

`npm run places:collect-google` samples Nearby Search using curated Google Table A primary types relevant to social meetups, including dining, recreation, culture, sports, shopping, and nature. The complete collector filter is in `src/scripts/google-meetup-primary-types.ts` and is independent of the engine's current categories. Requests rotate through groups split into batches of at most 50 types, and through 96 interleaved grid points in an approximate central HCMC rectangle. For smaller targets, each request asks for at most ceil(target / number of batches) places (up to 20), to give groups a chance before the target is met. Places are deduplicated by Google place ID. Google may also return more specific primary types when a general primary type was requested. Circles restrict the search geographically, but the grid is not the official HCMC boundary. Results are ranked samples, not representative or complete. It outputs raw requested fields, `typeCounts`, `primaryTypeCounts`, filter groups and collection metadata. Missing price fields are normal; `priceLevel` is an enum and `priceRange` is Google's Money object, not a numeric price.

PowerShell example, from the backend directory:

```powershell
$env:GOOGLE_PLACES_API_KEY = 'YOUR_KEY'
$env:GOOGLE_PLACES_LIMIT = '100'        # 1–1000, default 100
$env:GOOGLE_PLACES_MAX_REQUESTS = '20'  # default 96; max 96 times number of batches
npm run places:collect-google
Remove-Item Env:GOOGLE_PLACES_API_KEY
```

Enable Places API (New) and billing for the key. Each grid point incurs a request; `priceRange`, `priceLevel`, rating and userRatingCount can trigger Enterprise billing. Check current SKU pricing and quotas before running. A request limit or limited results may cause fewer records than requested; `incomplete` indicates this. Errors stop collection, save the partial output, and return a nonzero exit code. No retries are made. Output defaults to `outputs/place-data/hcmc-google-places.json` (gitignored); use `npm run places:collect-google -- path/to/file.json` to select another path and avoid committing it.

Google restricts prefetching, storage, indexing and redistribution of Places content. A generated file is not automatically authorized: review the applicable agreement and [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) before collecting or retaining it. Place IDs are exempt from caching restrictions; do not assume the other fields share that exception. For a persistable dataset use the OSM collector above, subject to ODbL. Official type list: https://developers.google.com/maps/documentation/places/web-service/place-types .


## Recommendation improvement plan and observed Google sample (2026-11-27)

The existing input contract above describes implemented behavior. The engine evaluates budget internally in **E2 shadow**. Displayed ranking still uses the baseline. The phased plan and exit gates are in [Doc 13 section 8](13_implementation_plan.md#8-lộ-trình-cải-tiến-recommendation-2026-11-27); the current experiment evaluates every eligible candidate in shadow and requires verified per-person price evidence for a penalty. `priceLevel` is not a VND amount and no hard price filter is planned. Price signals must distinguish missing from zero, preserve the user's optional per-person budget semantics, and never claim the bill or expose another member's budget.

The locally inspected 2026-11-27 Google Nearby Search sample contains 1,000 unique IDs from 85 requests; 378 have both price fields. By overlapping `types`, price coverage is restaurant 238/332, cafe 129/177, bar 27/43, park 1/21, movie theater 0/4 and shopping mall 0/11. The movie and mall samples are too small to generalize. Of the 378 price ranges, 375 have both endpoints, three only a start; 223 are 1–100,000 VND. All present endpoint currencies are VND. These ranges are broad and are not precise per-person bills. The collection did not request `goodForGroups`, `reservable`, `parkingOptions`, or opening hours; their absence cannot establish provider coverage.

The grid and type-batched Nearby sample is ranked and nonrepresentative; the engine uses Text Search, and its actual candidate coverage must be measured separately. Do not promote these statistics to production thresholds. Field masks may alter SKU; compare against the current mask, which already requests rating and count. Provider terms and retention must be reviewed before retaining, sharing or deriving datasets; use synthetic or appropriately licensed fixtures and do not treat the local Google file as an application index. See [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) and [field tiers](https://developers.google.com/maps/documentation/places/web-service/data-fields).

## Admission and verification

Redis admits one request in flight per actor and up to eight concurrent audio parses across the deployment. New draft slots default to five per actor (`MEETUP_PREFERENCE_AI_MAX_ACTIVE_SESSIONS`) and count until absolute expiry. These guards are separate from provider turn quota and admission rate. Concurrent requests for one actor return 409, while saturated audio capacity returns 429. Actor and audio leases expire after 120 seconds so a crashed process cannot hold a slot indefinitely. A process stalled beyond that lease window can overlap its replacement.

The HTTP suite uses the real PostgreSQL and Redis adapters plus a controlled suggestion provider. It covers SQL rollback, pre-commit Redis failure, simultaneous PUT, receipt replay after draft deletion, preference/profile/membership freshness and vote/finalize contention. The Redis suite covers actor and audio capacity, session expiry, and release fencing. Run the relevant suites with dedicated test URLs `PREFERENCE_TEST_DATABASE_URL` and `PREFERENCE_TEST_REDIS_URL`.

`node -r dotenv/config -r ts-node/register src/scripts/preference-ai-benchmark.ts` validates two synthetic Vietnamese WAV fixtures and lists the planned scope without provider calls. Add `--live` to run Gemini. The updated benchmark covers 24 scenarios, 29 planned turns, three audio turns over two WAV files, and three multi-turn scenarios. Audio was synthesized with eSpeak NG from the adjoining transcripts using the Northern and Southern Vietnamese voices. Fixture text is synthetic. Live results report attempted and planned denominators, outcome classes and model/prompt version. This small dataset measures regression behavior and does not establish product quality.

The live sample on 01/12/2026 with `gemini-2.5-flash-lite` and prompt `v2` matched 7/17 turn labels. Both turns of the text correction passed. The two audio turns returned one rate limit and one invalid extraction. Provider rate limits affected nine turns overall. Keep the default AI flag off until the team has evidence supporting rollout.


## Preference collection rounds

The API closes preference and budget writes when a recommendation run starts. The organizer can reopen collection with the observed `expectedRound`. The previous preferences and budget remain available for editing. AI is personal to the authenticated actor. New suggestions and uncommitted confirmations return `409 PREFERENCE_COLLECTION_CLOSED` while locked. Once a new round is collecting, previous-round drafts return `409 PREFERENCE_DRAFT_STALE` if still retained in Redis. A draft created before the round migration has no round and needs to be recreated. The latest committed confirmation can replay while locked or in a later round if its payload matches. A superseded retry returns `409 PREFERENCE_DRAFT_STALE` if the old draft still matches Redis identity, `PREFERENCE_DRAFT_CONFLICT` if it is missing or expired, or `PREFERENCE_COLLECTION_CLOSED` while locked. Drafts created before migration 179234 need to be recreated. Profile fallback used by recommendations is snapshotted at run start. The private preference editor can still read the actor’s latest profile fallback. The displayed ranking remains independent of budget while E2 runs in shadow.

**Scheduling backend, Doc 13 sections 9.1–9.2.** Each new preference round in the scheduling flow has a response deadline. A time poll shares the first round's deadline at creation. While the time poll is open, the organizer can choose an official time and close both time voting and the preference round in one transaction. Once the official time is set, the organizer can close an open timed preference round on its own. A new draft or confirmation receives `PREFERENCE_COLLECTION_CLOSED_EARLY` while the round is closed early and unlocked. New manual writes and new AI confirmations respect the effective close under the meetup lock. An exact retry of a committed receipt still replays without a write. Reopening preserves preferences and starts a round with a new deadline. Keep time voting and preferences in separate UI sections with separate save actions, even on the same screen. Time voting is a manual selection of poll options and uses the time vote flow. AI Suggest is optional in the preferences section and proposes only activity tags/levels, personal budget, maximum travel time and travel mode. Review and confirmation save preferences only, even if the message mentions a meeting time. Poll creation stays off by default until the scheduling workflow ships. [Scheduling roadmap](13_implementation_plan.md#91-dữ-liệu-lịch-và-tương-thích)

**Collection cycles in Doc 13 section 9.3.** Reopening preferences within the same response cycle keeps the existing meetup input. Starting over with a new time poll starts a new response cycle for tags, budget, travel limit and travel mode. Its explicit meetup input starts empty. Tags can use the existing profile fallback. Budget and maximum travel time remain unset until provided, and routing uses the existing default mode when none is provided. Old drafts cannot update the new cycle. Committed confirmation retries remain scoped to their original action and never write to the new cycle. Time voting remains manual. [Phase 9.3 plan](13_implementation_plan.md#93-lưu-giờ-mới-cập-nhật-gợi-ý-và-bắt-đầu-lại)

## E0 evidence scope

The Nearby Search sample provides exploratory counts only. The E0 fixture runs the engine’s Text Search and Routes adapters against a controlled HTTP server and keeps the runtime field mask. It records logical requests and dispatched attempts/elements separately. Raw Google sample data is excluded from the E0 runtime, fixtures and exports. See the [E0 baseline report](recommendation_e0_baseline.md) for scope, sample limitations, and live Text Search coverage and billing status.

## E1a shortlist and hierarchical AI draft (pilot)

The local Nearby sample contains 1,000 places from 85 requests, with 107 distinct primary types. Counts below use primary type, so they differ from totals calculated using overlapping `types`. The sample informs the shortlist. Text Search coverage, SKU and local availability need their own evidence. [Google Places Table A](https://developers.google.com/maps/documentation/places/web-service/place-types#table-a) · [Text Search includedType](https://developers.google.com/maps/documentation/places/web-service/text-search#includedtype)

| Product choice | Provider types to try | Local primary-type count | E1 disposition |
|---|---|---:|---|
| Cà phê | `coffee_shop`, `cafe` | 147, 22 | Broaden retrieval in the existing group and match `coffee`. |
| Ăn uống → Quán mì / Quán lẩu / Nhà hàng gia đình | `noodle_shop`, `hot_pot_restaurant`, `family_restaurant` | 26, 14, 28 | Implement selectable children under `food`. Evaluate fallback to broad `restaurant`. |
| Trung tâm thương mại | `shopping_mall` | 10 | Add a pilot retrieval group and reuse existing `mall` preference. |
| Tráng miệng → Kem / Tiệm bánh | `ice_cream_shop`, `bakery`, optionally `dessert_shop` | 14, 4, 0 observed | Add a pilot group with bounded, targeted evaluation. |
| Văn hóa → Bảo tàng / Phòng tranh | `museum`, `art_gallery` | 2 museums, 11 art galleries | Use synthetic fixtures first and sample specific areas before promotion. |
| Vui chơi trong nhà → Bowling / Karaoke | `bowling_alley`, `karaoke` | 1, 0 observed | Use synthetic fixtures first and collect targeted Text Search evidence if approved. |

Keep existing cinema, park and bar choices. Prioritize categories with a clear meetup use case. A type missing from this sample can be added to a synthetic fixture based on the official list. A local listing count does not establish runtime eligibility or justify more calls. Reuse the current collector when targeted sampling is approved. Extend its type/area/request cap options only if needed.

Auth returns a single active catalog. A child tag is available while both the child and its parent are active. When active children exist, Gemini uses prompt `v4-travel-limit-hierarchy` with IDs, labels, aliases and parent IDs. The plain catalog uses `v4-travel-limit`. The public response remains schemaVersion 2 with additive fields. Manual pickers and AI use the same active `activityTagId` values. AI can propose multiple parents and children in one turn, retains untouched choices, and uses the child's tag when the sentence supports a specific choice. For broad input such as “muốn đi ăn”, proposing the parent is valid. Review and PUT remain mandatory. Catalog deactivation invalidates an uncommitted affected draft. Suggestion and confirmation telemetry record tag counts and whether the submitted tags were edited, without individual tag IDs or travel limits. Exact replay of the latest committed receipt keeps its existing behavior.

AI Suggest đề xuất tag, ngân sách và ngưỡng đi một chiều của actor. Model nhận draft hiện tại và trả thao tác `keep/set/clear` với số giây hoặc null. Domain kiểm tra schema, miền 1–10800 giây và evidence trong lời nói hoặc transcript khi đặt/xóa. Kiểm tra evidence xác nhận trích dẫn có trong lượt đó. User review ngữ nghĩa trước khi lưu.
Draft chưa có trường travel giữ ngưỡng đã lưu của actor khi tiếp tục phiên. Lượt chỉ sửa tag hoặc budget giữ thao tác travel trước đó. Suggest schemaVersion 2 thêm `maxTravelSeconds`, `travelLimitAction` và clarification `travel_limit`. PUT vẫn dùng omit để giữ, số giây để đặt và null để xóa. Receipt giữ payload hash và response đã commit. AI dùng config hiện tại và mặc định tắt. Shadow E1b chạy theo flag riêng. [Contract FE](fe-integration/fe-api-integration.md#review-ngưỡng-do-ai-đề-xuất) [Kế hoạch và gate](13_implementation_plan.md#831-bổ-sung-độ-phủ-taxonomy-và-ai-suggest-ngưỡng-di-chuyển)

Migration 179237 mở rộng catalog diverse thêm 16 activity tags. AI vẫn lấy danh mục đang active từ Auth và dùng chung activityTagId với nhập tay.

Doc 13 Mục 8.3.2 bỏ metadata rollout của activity tags. Draft chưa commit có thể stale nếu catalog active thực sự đổi. Chuyển schema bằng migration 179238 với cùng một catalog trả về giữ nguyên catalog fingerprint; exact replay của latest receipt và hợp đồng `maxTravelSeconds` giữ hành vi hiện tại. [Hợp nhất và deploy](13_implementation_plan.md#832-hợp-nhất-catalog-và-taxonomy)

## E2 budget shadow

Budget entry remains per participant in VND. PUT and AI confirmation preserve omit/clear/set and valid zero. The engine reads input from the locked preference round. With at least one budget among members with a valid location, the existing Text Search requests for all groups include `priceRange`. Every eligible candidate goes through the same assessment.

Google reports a place-level range, and the integration does not receive a per-person unit. A separately verified per-person lower bound or documented free admission can produce a signal. A venue price per hour, room or group, missing data, and conflicting observations stay `UNKNOWN` and receive zero penalty. A price below or equal to budget only means there is no evidence of overrun. The review and confirmation contract remains actor-only.

The engine evaluates automatically. The displayed ranking, vote and snapshot continue to follow baseline, with no public price warning in this phase. See [the expanded coverage survey and rollout gate](recommendation_budget_shadow_evidence.md#v2--đánh-giá-budget-cho-mọi-ứng-viên).


## E4 — Place attributes and vehicle review

E4a requests the group/booking or parking fields only on relevant Text Search profiles, behind the suitability shadow pilot. `goodForGroups` and `reservable` are venue attributes. They do not provide capacity or a booking confirmation. Parking only describes the listed parking options. The sampled Nearby file did not request these fields. Check coverage on samples that requested them. The new mask profile can incur the Enterprise + Atmosphere SKU. Normalized observations stay in run memory. [Google Places fields](https://developers.google.com/maps/documentation/places/web-service/data-fields)

Prompt `v5-travel-mode` adds optional draft operations for the actor's `TWO_WHEELER` or `DRIVE`. The model returns keep, set or clear with a quote for changes. The validator checks shape, supported values and evidence presence. User review resolves semantic uncertainty. Unrelated text/audio turns preserve the proposed mode. Old drafts lacking the operation default to keep. The edited PUT payload is authoritative, and omit preserves both existing preference and legacy receipt hash semantics. An explicit null clears the preference. A new run still defaults its route mode to `TWO_WHEELER` when null. Effective travel mode and the declared mode stay out of public recommendation payloads.

## Release handoff

The local release baseline keeps E2 budget shadow automatic, uses the saved vehicle for Routes, and leaves AI Suggest and E4 Places suitability opt-in. Actor-only preference read/write, review before PUT, collection lock and latest receipt still apply. Client requests may omit the new optional preferences. Budget shadow and group fit do not change the displayed ranking for this release. Keep the manual editor available where AI is off. See the [release profile and schema rollout order](13_implementation_plan.md#88-bàn-giao-và-release).
