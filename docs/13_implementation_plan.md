# Kế hoạch triển khai Backend — 13_implementation_plan

> Ngày lập: 27/10/2026; cập nhật kế hoạch cải tiến recommendation ngày 27/11/2026
>
> Phạm vi nguồn: workbook `MeetUp_Product_Backlog_Function_Points.xlsx` và tài liệu hiện có trong dự án
>
> Trạng thái: kế hoạch triển khai. Mục 7 ghi baseline và quyết định lịch sử; Mục 8 là kế hoạch cải tiến được thống nhất ngày 27/11/2026, ưu tiên khi mô tả phạm vi tương lai. Các mục có dấu hoàn thành chỉ phản ánh phạm vi tại thời điểm nghiệm thu; không chứng minh extension đã triển khai. Các ngưỡng benchmark còn mở không tự hard-code cho production.

## Mục lục

1. [Mục tiêu và phạm vi](#1-mục-tiêu-và-phạm-vi)
2. [Tóm tắt đầu vào](#2-tóm-tắt-đầu-vào)
3. [Giả định và rủi ro](#3-giả-định-và-rủi-ro)
4. [Đồ thị phụ thuộc](#4-đồ-thị-phụ-thuộc)
5. [Các giai đoạn thực hiện](#5-các-giai-đoạn-thực-hiện)
6. [Bảng đối chiếu function → bước](#6-bảng-đối-chiếu-function--bước)
7. [Quyết định đã chốt và câu hỏi còn mở](#7-quyết-định-đã-chốt-và-câu-hỏi-còn-mở)
8. [Lộ trình cải tiến recommendation 2026-11-27](#8-lộ-trình-cải-tiến-recommendation-2026-11-27)
9. [Lịch hẹn và bình chọn giờ sau cải tiến engine](#9-gói-mở-rộng-meetup-sau-cải-tiến-engine)

## 1. Mục tiêu và phạm vi

### 1.1. Mục tiêu

Kế hoạch này sắp xếp toàn bộ 34 function trong tab **Chức năng BE** theo phụ thuộc kỹ thuật và nghiệp vụ. Mỗi bước nêu rõ việc cần làm, đầu vào, đầu ra và điều kiện hoàn thành để developer có thể bắt đầu và reviewer có thể quyết định đạt hay không đạt. [Nguồn: `MeetUp_Product_Backlog_Function_Points.xlsx` — sheet `Chức năng BE`, BE-01 đến BE-34]

Kế hoạch bắt đầu từ trạng thái hiện tại của workbook:

- 17 function đã thực hiện: BE-01 đến BE-09, BE-13 đến BE-17, BE-22, BE-23 và BE-28.
- 17 function chưa thực hiện: BE-10 đến BE-12, BE-18 đến BE-21, BE-24 đến BE-27 và BE-29 đến BE-34.
- Mọi phần của recommendation engine, gồm online pipeline, offline evaluation và learning-to-rank, do **Dev Backend 2** phụ trách. [Nguồn: workbook — sheet `Chức năng BE`, cột `Phụ trách` và `Trạng thái`; sheet `Phân công BE`]

Các function đã thực hiện không bị mặc định là “đạt”. Bước 0 kiểm chứng contract và tiêu chí trong nguồn trước khi function phụ thuộc được bắt đầu.

### 1.2. Trong phạm vi

- Xác thực, profile, friendship, privacy, realtime location, Socket, FCM, meetup, preference, vote, chat, history, favorite và admin account theo đúng function trong sheet. [Nguồn: workbook — `Chức năng BE`, BE-01 đến BE-12, BE-18 đến BE-20]
- Candidate-only endpoint hiện có và recommendation engine hoàn chỉnh: run/context, candidate pipeline, Route Matrix, feature/utility, fairness ranking, temporal/opening context, traffic/mobility, weather, explanation, persistence và result API. [Nguồn: workbook — `Chức năng BE`, BE-13 đến BE-17, BE-22, BE-23, BE-28 đến BE-30; `12_meetup_group_recommendation_engine.md` — Mục 4–8, 11, 15]
- Impression/feedback, observability/replay, offline dataset/evaluation và LTR lifecycle. [Nguồn: workbook — `Chức năng BE`, BE-21, BE-24 đến BE-26; Doc 12 — Mục 9–10, 14]
- AI explanation tùy chọn và nearby friend detection theo phạm vi đã ghi trong sheet. [Nguồn: workbook — `Chức năng BE`, BE-18, BE-27]
- Closing-soon soft ranking, viewer-aware result, link mời meetup và QR kết bạn hybrid. [Nguồn: workbook — `Chức năng BE`, BE-31 đến BE-34; Doc 02 — BR-22 đến BR-26]
- Input mở rộng meetup: per-member budget được lưu/chuyển vào context, AI draft text/audio có xác nhận và dataset OSM tại TP.HCM; baseline chưa thay scoring. Budget ranking, ngưỡng di chuyển và các extension được lập kế hoạch tại Mục 8. [Nguồn: `22_places_budget_ai_preferences.md`]

### 1.3. Ngoài phạm vi

- Function không có trong sheet; microservice, Kafka hoặc RabbitMQ. [Nguồn: `09_cong_nghe_su_dung.md` — Mục 1, 10]
- Baseline hiện hành không có budget filter, `priceLevel` hoặc budget penalty trong rank. Mục 8 mở thử nghiệm soft budget signal theo `priceRange`; không mở hard budget filter hoặc quy đổi `priceLevel` tùy tiện.
- GPS history, multi-stop routing, calendar/FreeBusy, reinforcement learning và real-time model update. [Nguồn: Doc 12 — Mục 1.5]
- Trong baseline: chưa có future-traffic second pass. Mục 8 mở thử nghiệm second pass có gate; travel mode ngoài `TWO_WHEELER`/`DRIVE`, multi-place-provider retrieval trong cùng một run và diversity re-ranking vẫn ngoài phạm vi. [Nguồn: Doc 12 — Mục 1.5, 4.5, 8.4, 13, 16.2]
- Admin report handling, admin metrics UI và admin health UI không được đưa vào BE-19 vì sheet chỉ giao khóa/mở khóa tài khoản và audit. [Nguồn: workbook — `Chức năng BE`, BE-19; đối chiếu `07_usecase_admin.puml`]

## 2. Tóm tắt đầu vào

### 2.1. Cấu trúc workbook

Tab `Chức năng BE` có 10 cột:

| Cột                      | Ý nghĩa dùng trong plan                                       |
| ------------------------ | ------------------------------------------------------------- |
| `Mã`                     | ID duy nhất của function, từ BE-01 đến BE-34.                 |
| `Chức năng Backend`      | Tên function dùng nguyên văn trong plan.                      |
| `API/Event/Worker chính` | Bề mặt tích hợp phải được triển khai hoặc kiểm chứng.         |
| `Phạm vi`                | `Core` hoặc `Planned`.                                        |
| `Điểm BE`                | Độ lớn tương đối đã chốt trong workbook; không đổi thành giờ. |
| `Phụ trách`              | Dev Backend 1 hoặc Dev Backend 2.                             |
| `Sprint`                 | Thứ tự mục tiêu S1 đến S7+. Không phải cam kết ngày.          |
| `Phụ thuộc`              | Cạnh trong đồ thị phụ thuộc.                                  |
| `Tiêu chí hoàn thành`    | Nguồn chính để viết exit gate.                                |
| `Trạng thái`             | `Đã thực hiện`, `Đang triển khai` hoặc `Chưa thực hiện`.      |

[Nguồn: workbook — sheet `Chức năng BE`, hàng tiêu đề và BE-01 đến BE-34]

### 2.2. Thống kê function

| Nhóm           | Số function | Điểm BE | ID                                                              |
| -------------- | ----------: | ------: | --------------------------------------------------------------- |
| Core           |          19 |     173 | BE-01–BE-10, BE-13–BE-17, BE-22–BE-23, BE-28, BE-32             |
| Planned        |          15 |     120 | BE-11–BE-12, BE-18–BE-21, BE-24–BE-27, BE-29–BE-31, BE-33–BE-34 |
| Đã thực hiện   |          17 |     157 | BE-01–BE-09, BE-13–BE-17, BE-22–BE-23, BE-28                    |
| Đang triển khai |           3 |      14 | BE-11, BE-19, BE-20                                               |
| Chưa thực hiện |          14 |     122 | BE-10, BE-12, BE-18, BE-21, BE-24–BE-27, BE-29–BE-34            |
| Dev Backend 1  |          13 |      88 | BE-01–BE-04, BE-08–BE-12, BE-19–BE-20, BE-33–BE-34              |
| Dev Backend 2  |          21 |     205 | BE-05–BE-07, BE-13–BE-18, BE-21–BE-32                           |
| **Tổng**       |      **34** | **293** | BE-01–BE-34                                                     |

[Nguồn: workbook — sheet `Chức năng BE`; sheet `Tổng quan BE`]

Phân bố theo sprint: S1 có 3 function; S2 có 4; S3 có 3; S4 có 7; S5 có 11; S6 có 4; S7 có 1; S7+ có 1. [Nguồn: workbook — `Chức năng BE`, cột `Sprint`]

### 2.3. Nguồn tài liệu và quy tắc rút ra

| Nguồn                                            | Nội dung dùng trong plan                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`, `docs/README.md`                    | Lệnh build/test/migration; phạm vi và chỉ mục tài liệu.                                                                                 |
| `01_danh_gia_pham_vi.md`                         | Phạm vi Core/Planned, privacy, TTL 5 phút và mục tiêu chất lượng.                                                                       |
| `02_nghiep_vu_va_dac_ta.md`                      | Actor, meetup lifecycle, business rules, preference và vote. Công thức recommendation tại đây được chính tài liệu đánh dấu là tạm thời. |
| `03_usecase_users.puml`, `07_usecase_admin.puml` | Quan hệ use case người dùng và admin.                                                                                                   |
| `04_product_backlog.md`                          | Owner, Definition of Done chung và backlog nghiệp vụ.                                                                                   |
| `05_ke_hoach_kiem_thu.md`                        | Scenario bắt buộc về privacy, TTL, vote, recommendation, AI và nearby.                                                                  |
| `06_database_schema.dbml`                        | Schema hiện tại; là nguồn phát hiện drift với engine mới.                                                                               |
| `08_huong_dan_cau_truc_ddd.md`                   | Layering, bounded context, port/event, error mapping, test và migration rule.                                                           |
| `09_cong_nghe_su_dung.md`                        | Stack đã chốt: NestJS, PostgreSQL/PostGIS, Redis, BullMQ, Socket.IO, FCM, Google Places/Routes, Jest/Supertest/Testcontainers.          |
| `docs/outbox_event/notifications_api.md`         | Device token encryption, outbox, retry và notification payload.                                                                         |
| `11_backend_integration_handoff.md`              | Contract giao thoa, BE-13 hiện tại, event và error code.                                                                                |
| `12_meetup_group_recommendation_engine.md`       | Nguồn thiết kế đích cho recommendation online, offline và LTR.                                                                          |
| `docs/friends/friends_api.md`                    | Contract BE-03, QR hybrid và concurrency.                                                                                               |
| `docs/outbox_event/realtime_event_contracts.md`  | Event versioning, room authorization, outbox và idempotency.                                                                            |
| `Source/11_location_privacy_api.md`              | Privacy mode, projection và kiểm tra quyền trên từng request.                                                                           |
| `Source/12_audit_remediation.md`                 | OAuth/profile transaction và các điểm audit đã sửa.                                                                                     |
| `Source/13_backend2_roadmap.md`                  | Roadmap cũ; chỉ dùng để phát hiện mâu thuẫn với workbook mới và Doc 12.                                                                 |

### 2.4. Ràng buộc kiến trúc đã chốt

- Backend là NestJS modular monolith. Dependency đi từ `presentation -> application -> domain`; infrastructure hiện thực port và domain không phụ thuộc NestJS/TypeORM/SDK ngoài. [Nguồn: `08_huong_dan_cau_truc_ddd.md` — Mục 2–4]
- Context không đọc repository hoặc bảng của context khác. Tích hợp bằng public application port hoặc integration event có version. Không dùng `forwardRef` để che vòng phụ thuộc. [Nguồn: DDD doc — Mục 6, 11; `11_backend_integration_handoff.md` — Mục 2]
- PostgreSQL/PostGIS lưu dữ liệu bền; Redis lưu latest location/presence/cooldown có TTL. Không lưu GPS history. [Nguồn: `09_cong_nghe_su_dung.md` — Mục 3–4; `06_database_schema.dbml` — Redis keys]
- Side effect Socket/FCM được phát sau commit qua outbox; consumer phải idempotent. [Nguồn: `docs/outbox_event/notifications_api.md` — Mục 5–6; realtime contracts — Mục 3]
- Error mapping: 400 validation, 401 authentication, 403 authorization, 404 not found, 409 conflict, 502/503 external dependency. [Nguồn: DDD doc — Mục 8]
- Migration là append-only; schema DBML phải được cập nhật cùng migration. [Nguồn: DDD doc — Mục 7, 12; `11_backend_integration_handoff.md` — Mục 3]
- Recommendation dùng một active place provider và một route provider cho mỗi run; provider được che sau adapter. [Nguồn: Doc 12 — Mục 4.5, 13]
- Vote chỉ xảy ra sau recommendation và không rerank cùng run. [Nguồn: workbook — BE-10; Doc 12 — Mục 3, 9]
- Travel mode mặc định là `TWO_WHEELER`; `avoid` là soft penalty. [Nguồn: workbook — `Giới thiệu`, BE-16–BE-17; Doc 12 — Mục 3, 7]
- `scheduledAt` là temporal snapshot của run; opening/weather được đánh giá tại thời điểm này. API trả `etaSeconds` cho từng member–candidate; không suy diễn/lưu giờ khởi hành hoặc tích hợp calendar. [Nguồn: workbook — BE-28, BE-30; Doc 12 — Mục 3, 5.2 Bước 2, 5–7]
- Traffic được điều khiển bằng config deployment `ROUTES_ROUTING_PREFERENCE`; chỉ `TRAFFIC_UNAWARE`/`TRAFFIC_AWARE`, không truyền `scheduledAt` làm `departureTime`. [Nguồn: workbook — BE-29; Doc 12 — Mục 5.2 Bước 7, 13]
- `CLOSING_SOON` là shared soft ranking signal: candidate còn mở không bị loại, nhưng risk/penalty có version làm score xấu đi. [Nguồn: workbook — BE-31; Doc 12 — Mục 5.2 Bước 5, 7.8]
- Result API là viewer-aware: mọi participant thấy ETA, chỉ actor thấy preference/utility của mình; group/least-misery utility không thuộc public DTO. [Nguồn: workbook — BE-32; Doc 12 — Mục 6.7, 11.2, 12.3]
- Link mời meetup lưu token hash bền vững; QR hồ sơ lưu public handle; QR tạm thời dùng Redis TTL. Không lưu bitmap QR. [Nguồn: workbook — BE-33–BE-34; Doc 02 — BR-25–BR-26]

## 3. Giả định và rủi ro

### 3.1. Giả định đang dùng

| Giả định                                                                                             | Ảnh hưởng                                                                                                |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Workbook backend là inventory hiện hành cho ID, tên, owner, sprint, điểm và trạng thái.              | Không dùng ID/điểm cũ trong `13_backend2_roadmap.md`. Quy tắc canonical đã được chốt tại Mục 7.1.        |
| **[Giả định]** Function có trạng thái `Đã thực hiện` được kiểm chứng trước, không viết lại mặc định. | Bước 0 tạo baseline; chỉ sửa khi test hoặc contract chứng minh có gap.                                   |
| **[Giả định]** Sprint biểu diễn thứ tự ưu tiên, không phải deadline.                                 | Không quy đổi điểm BE thành giờ hoặc ngày.                                                               |
| **[Giả định]** Lệnh kiểm chứng chạy từ `Source/Meet-Up-Mobile-App-BE`.                               | Mọi exit gate dùng script đã công bố trong README/package scripts.                                       |
| **[Giả định]** Mỗi PR là một vertical slice hoặc một thay đổi contract rõ ràng.                      | Giảm conflict; phù hợp hướng dẫn PR hiện có. [Nguồn: DDD doc — Mục 12; `13_backend2_roadmap.md` — Mục 5] |

### 3.2. Rủi ro và cách giảm thiểu

| Rủi ro                                                                                                                                                   | Function bị ảnh hưởng                   | Cách giảm thiểu trong plan                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Schema/roadmap cũ còn `exact/batch/cluster` và score thấp hơn tốt hơn; Doc 12 dùng route batching hai chiều, utility cao hơn tốt hơn và fairness ranker. | BE-14–BE-17, BE-22–BE-23                | Dùng Route Matrix đầy đủ, batch hai chiều và `rankingStrategy`; migration append-only thay thế model cũ theo Mục 7.1.                                                         |
| Endpoint BE-13 không thống nhất GET/POST và search center không thống nhất trung bình/medoid.                                                            | BE-13–BE-15                             | Giữ BE-13 dưới POST candidate-only; engine dùng medoid. Contract deprecation/internalization thực hiện theo Mục 7.1.                                                          |
| Provider Places/Routes có quota, chi phí, timeout và lỗi từng element.                                                                                   | BE-13, BE-15–BE-16, BE-21               | Adapter contract, timeout/retry có giới hạn, element accounting, circuit breaker metric và test stub. [Nguồn: Doc 12 — Mục 12.1–12.2]                                         |
| Opening tương lai có timezone/special-day/missing data; regular hours không bảo đảm ngày lễ.                                                             | BE-28                                   | `OPEN/CLOSED/UNKNOWN`, chỉ filter `CLOSED`, lưu evidence/version và test timezone/overnight/24h. [Nguồn: Doc 12 — Mục 5.2 Bước 5, 13, 16]                                     |
| Traffic-aware có thể tăng latency/cost hoặc fallback không đồng nhất giữa batch.                                                                         | BE-29                                   | Validate config lúc boot; khi fallback phải chạy lại toàn matrix và snapshot effective preference. Không thêm congestion utility. [Nguồn: Doc 12 — Mục 5.2 Bước 7, 12.1–12.2] |
| Weather provider/taxonomy/threshold chưa được chốt có thể loại nhầm candidate.                                                                           | BE-30                                   | Production mặc định `OFF`; chỉ filter forecast `AVAILABLE` + `OUTDOOR` + threshold versioned; relax nếu rỗng. [Nguồn: Doc 12 — Mục 5.2 Bước 6, 13, 16.2]                      |
| Closing-soon penalty quá mạnh/yếu làm méo ETA/fairness hoặc không đủ ảnh hưởng rank.                                                                     | BE-31                                   | Giữ `U_base`, persist `U_rank`/risk riêng, version window/weight, dev baseline 5.400 giây/0,15 và bắt buộc offline evaluation trước production.                               |
| Public response làm lộ preference/utility người khác, đặc biệt qua aggregate ở nhóm nhỏ.                                                                 | BE-32                                   | Actor-aware presenter; mọi người chỉ thấy ETA; organizer không ngoại lệ; không trả group/least-misery utility; test response theo hai actor.                                  |
| Token link/QR bị log, đoán, replay hoặc dùng sau revoke.                                                                                                 | BE-33–BE-34                             | Opaque entropy cao, chỉ lưu hash khi bền vững, Redis TTL cho phiên tạm, rate limit, no-store/redaction, revoke/rotate và E2E negative cases.                                  |
| LTR thiếu dữ liệu, label và fairness formula promotion.                                                                                                  | BE-24–BE-26                             | Time split, impressed-set evaluation, shadow trước A/B, fallback `fair-pareto-v1`; không promote khi contract chưa chốt. [Nguồn: Doc 12 — Mục 9–10, 14.5]                     |
| Dữ liệu vị trí/token bị lộ qua log, event hoặc dataset.                                                                                                  | BE-04–BE-07, BE-18, BE-21, BE-24–BE-26  | Per-request authorization, redaction test, pseudonymous offline export và không lưu origin coordinate lâu dài. [Nguồn: location privacy API; Doc 12 — Mục 12.3]               |
| Acceptance criteria còn thiếu cho một số hành vi phụ.                                                                                                    | BE-11, BE-12, BE-19, BE-21, BE-25–BE-27 | Exit gate chỉ bắt buộc phần có nguồn; tiêu chí đề xuất được gắn **[Thiếu tiêu chí trong nguồn]** để Product/Tech Lead duyệt.                                                  |

## 4. Đồ thị phụ thuộc

### 4.1. Dependency graph theo workbook

```mermaid
flowchart LR
    BE01[BE-01 Auth] --> BE02[BE-02 Profile]
    BE01 --> BE03[BE-03 Friends]
    BE01 --> BE04[BE-04 Privacy]
    BE01 --> BE06[BE-06 Socket]
    BE01 --> BE07[BE-07 FCM]
    BE01 --> BE19[BE-19 Admin]

    BE03 --> BE08[BE-08 Meetup]
    BE08 --> BE09[BE-09 Meetup preference]
    BE08 --> BE13[BE-13 Candidate-only]
    BE08 --> BE11[BE-11 Chat]
    BE08 --> BE20[BE-20 Favorite]

    BE04 --> BE05[BE-05 Location]
    BE04 --> BE18[BE-18 Nearby]
    BE05 --> BE14[BE-14 Run/context]
    BE05 --> BE16[BE-16 Route Matrix]
    BE05 --> BE18
    BE07 --> BE18

    BE09 --> BE14
    BE09 --> BE17[BE-17 Utility]
    BE13 --> BE14
    BE13 --> BE15[BE-15 Candidate pipeline]
    BE13 --> BE20
    BE14 --> BE15
    BE15 --> BE16
    BE16 --> BE17
    BE17 --> BE22[BE-22 Ranking]
    BE14 --> BE28[BE-28 Temporal/opening]
    BE15 --> BE28
    BE16 --> BE28
    BE22 --> BE28
    BE28 --> BE23[BE-23 Result API]
    BE16 --> BE29[BE-29 Traffic/mobility]
    BE23 --> BE29
    BE15 --> BE30[BE-30 Weather]
    BE23 --> BE30
    BE28 --> BE30
    BE22 --> BE31[BE-31 Closing-soon penalty]
    BE23 --> BE31
    BE28 --> BE31
    BE08 --> BE32[BE-32 Viewer-aware result]
    BE23 --> BE32
    BE31 --> BE32

    BE06 --> BE10[BE-10 Vote/finalize]
    BE08 --> BE10
    BE32 --> BE10
    BE10 --> BE12[BE-12 History]

    BE10 --> BE24[BE-24 Feedback]
    BE20 --> BE24
    BE23 --> BE24
    BE32 --> BE24

    BE14 --> BE21[BE-21 Observability/replay]
    BE15 --> BE21
    BE16 --> BE21
    BE17 --> BE21
    BE22 --> BE21
    BE23 --> BE21
    BE24 --> BE21
    BE28 --> BE21
    BE29 --> BE21
    BE30 --> BE21
    BE31 --> BE21

    BE08 --> BE33[BE-33 Meetup invite links]
    BE01 --> BE33
    BE03 --> BE34[BE-34 Friend QR hybrid]
    BE01 --> BE34

    BE21 --> BE25[BE-25 Offline evaluation]
    BE23 --> BE25
    BE24 --> BE25
    BE23 --> BE27[BE-27 AI explanation]

    BE21 --> BE26[BE-26 LTR]
    BE24 --> BE26
    BE25 --> BE26
```

[Nguồn: workbook — sheet `Chức năng BE`, cột `Phụ thuộc`]

### 4.2. Thứ tự triển khai và nhánh song song

```text
Bước 0: kiểm chứng BE-01..09, BE-13
  ├─ Bước 1: BE-14, BE-15 (đã hoàn tất)
  │    └─ Bước 2: BE-16, BE-17, BE-22 (đã hoàn tất)
  │         └─ Bước 2A: BE-28 temporal/opening
  │              └─ Bước 3: BE-23 result API
  │                   ├─ Bước 3A: BE-29 traffic/mobility, BE-30 weather
  │                   ├─ Bước 3B: BE-31 closing-soon, BE-32 viewer-aware result
  │                   │    └─ Bước 4: BE-10, BE-11, BE-12, BE-20
  │                   │    └─ Bước 5: BE-24, BE-21
  │                   │         └─ Bước 7: BE-25 ──> Bước 8: BE-26
  │                   └─ Bước 6: BE-27
  └─ Bước 6 độc lập sau baseline: BE-18, BE-19
  └─ Bước 4A độc lập sau baseline: BE-33 meetup invite links, BE-34 friend QR hybrid
```

BE-11, BE-20, BE-33 và BE-34 có thể bắt đầu ngay sau Bước 0. BE-18 và BE-19 cũng không cần chờ recommendation core. BE-10 phải chờ BE-32 để không phát hành vote UI với contract làm lộ utility. Thứ tự đặt sau Core chỉ phản ánh phạm vi `Planned`, không phải mọi nhánh đều phụ thuộc kỹ thuật. [Nguồn: workbook — BE-11, BE-18–BE-20, BE-32–BE-34, cột `Phạm vi`, `Sprint`, `Phụ thuộc`]

## 5. Các giai đoạn thực hiện

### 5.1. Bước 0 — Khóa baseline cho function đã thực hiện

**Trạng thái: ✅ Hoàn tất (27/10/2026).** Evidence chi tiết: [`baseline-verification.md`](baseline-verification.md).

**Mục tiêu.** Chứng minh 10 function đang ghi `Đã thực hiện` đáp ứng contract nguồn và cung cấp đầu vào ổn định cho phần còn lại. Không mở rộng scope. [Nguồn: workbook — BE-01–BE-09, BE-13]

**Function thuộc bước**

| ID    | Function                               | Owner         |
| ----- | -------------------------------------- | ------------- |
| BE-01 | Xác thực và phiên đăng nhập            | Dev Backend 1 |
| BE-02 | Hồ sơ và sở thích profile              | Dev Backend 1 |
| BE-03 | Kết bạn                                | Dev Backend 1 |
| BE-04 | Quyền riêng tư vị trí                  | Dev Backend 1 |
| BE-05 | Nhận và lưu vị trí realtime            | Dev Backend 2 |
| BE-06 | Nền tảng Socket và presence            | Dev Backend 2 |
| BE-07 | Thiết bị và nền tảng FCM               | Dev Backend 2 |
| BE-08 | Vòng đời Meetup và thành viên          | Dev Backend 1 |
| BE-09 | Sở thích tạm thời meetup               | Dev Backend 1 |
| BE-13 | Lấy địa điểm ứng viên (candidate-only) | Dev Backend 2 |

**Checklist triển khai/kiểm chứng**

- [x] BE-01: access/refresh flow, refresh reuse detection và locked account không đăng nhập — `session-flows.use-case.spec.ts` pass. [Nguồn: workbook — BE-01; `12_audit_remediation.md` — Mục 1]
- [x] BE-02: profile preference chỉ prefill; không ghi đè preference đã nhập trong meetup — evidence trong `baseline-verification.md`. [Nguồn: workbook — BE-02; `02_nghiep_vu_va_dac_ta.md` — BR-14 đến BR-16]
- [x] BE-03: canonical friend pair, không self-friend, không duplicate và concurrency protection — unit/E2E pass; unique pair + lock được đối chiếu tại repository/migration. [Nguồn: workbook — BE-03; `docs/friends/friends_api.md` — Mục 3–7]
- [x] BE-04: bốn privacy mode và authorization mỗi lần đọc/publish, không cache — `location-access.service.spec.ts` và `privacy.e2e-spec.ts` pass. [Nguồn: workbook — BE-04; `11_location_privacy_api.md` — Mục 3–6]
- [x] BE-05: location hữu hạn, timestamp/accuracy, privacy, Redis TTL 5 phút và không GPS history — `publish-location.use-case.spec.ts` và `redis-location.adapter.spec.ts` pass. [Nguồn: workbook — BE-05; realtime contracts — Mục 5; DBML — Redis keys]
- [x] BE-06: JWT handshake, room authorization, presence TTL và shared publisher contract — `location.gateway.spec.ts`, `realtime-publisher.adapter.spec.ts` pass. [Nguồn: workbook — BE-06; realtime contracts — Mục 4–6]
- [x] BE-07: AES-256-GCM, HMAC fingerprint, outbox worker/retry và revoke token invalid — notification/outbox specs pass. [Nguồn: workbook — BE-07; `docs/outbox_event/notifications_api.md` — Mục 2–6]
- [x] BE-08: meetup lifecycle/member invariants; `recommendationMode` không còn ở public BE-08 DTO/OpenAPI/response — `meetups.e2e-spec.ts` pass. [Nguồn: workbook — BE-08; `02_nghiep_vu_va_dac_ta.md` — BR-06 đến BR-13]
- [x] BE-09: meetup preference thay profile theo tag, profile fallback khi thiếu và giữ `avoid` phạt mềm — meetup preference specs pass. [Nguồn: workbook — BE-09; Doc 12 — Mục 5.2 Bước 2, 7.2]
- [x] BE-13: candidate-only `POST`, Google Places adapter, authorization/state/error; không dùng provider order làm rank — `recommendations.e2e-spec.ts` pass. [Nguồn: workbook — BE-13; `11_backend_integration_handoff.md` — Mục 8; Doc 12 — Mục 5.3]
- [x] Báo cáo baseline theo 10 BE ID: [`baseline-verification.md`](baseline-verification.md).

**Đầu vào cần có**

- Code/migration hiện tại; PostgreSQL, Redis và test config.
- Contract trong friends API, privacy API, realtime contracts, notifications API và handoff.

**Đầu ra/deliverable**

- Báo cáo baseline theo 10 BE ID.
- Test thiếu được bổ sung; fix regression nếu có.
- Public port/event/DTO được khóa version để Bước 1–6 dùng.
- Khóa BE-13 là endpoint candidate-only `POST`; không dùng raw provider order cho mobile production sau khi BE-23 hoàn tất. [Nguồn: Mục 7.1, Q3]

**Phụ thuộc và song song**

- Không phụ thuộc bước trong plan.
- Có thể chạy song song theo ba nhánh: BE-01–03; BE-04–07; BE-08–09/13.

**Độ phức tạp: L.** Có 10 function, nhiều boundary PostgreSQL/Redis/Socket/FCM/Google và contract giao thoa.

**Exit gate**

Điều kiện bắt buộc:

- [x] Test chứng minh từng acceptance criterion trong workbook cho BE-01–BE-09 và BE-13 — mapping test-by-test trong [`baseline-verification.md`](baseline-verification.md).
- [x] Privacy test cho `off`, `friends`, `selected_friends`, `meetup_only`; unauthorized request không nhận exact location — `location-access.service.spec.ts`, `privacy.e2e-spec.ts` pass.
- [x] TTL test chứng minh latest location có TTL 5 phút — `redis-location.adapter.spec.ts` assert Redis `set(..., 300)`; `publish-location.use-case.spec.ts` pass.
- [x] Socket room từ chối non-member; notification retry không rollback business transaction — `location.gateway.spec.ts`, `outbox-worker.service.spec.ts` pass.
- [x] BE-13 trả đúng năm nhóm lỗi đã tài liệu hóa: `MEETUP_NOT_FOUND` 404, `MEETUP_FORBIDDEN` 403, `MEETUP_INSUFFICIENT_PARTICIPANTS` 400, `RECOMMENDATION_INSUFFICIENT_LOCATIONS` 400, `PLACE_SEARCH_UNAVAILABLE` 503 — `recommendations.e2e-spec.ts` pass. [Nguồn: handoff — Mục 8]
- [x] `npm run lint`, `npm test`, `npm run test:e2e`, `npm run build` đều exit code 0 — lint/build exit 0; unit 34/149 pass; E2E 5/47 pass. [Nguồn: backend README; DDD doc — Mục 9, 12]

Cách kiểm chứng:

```bash
npm run lint
npm test
npm run test:e2e
npm run build
```

Reviewer đối chiếu report với từng BE ID và xem kết quả test trong CI. Nếu có migration bổ sung, chạy `npm run migration:run`, `npm run migration:revert`, rồi `npm run migration:run` trên database dùng cho test. [Nguồn: backend README — Scripts; DDD doc — Mục 7]

Tiêu chí không đạt:

- Bất kỳ command nào lỗi; thiếu test cho tiêu chí sheet; public contract chưa version; truy cập location bỏ qua permission; BE-13 chưa xác định contract hiện hành.

Người xác nhận: owner theo sheet thực hiện; backend còn lại review PR. Thay đổi cross-context phải được cả hai owner chấp nhận contract trước khi merge. [Nguồn: workbook — sheet `Hướng dẫn`; DDD doc — Mục 12]

**Deliverable thực tế.** `docs/baseline-verification.md`; regression specs `session-flows.use-case.spec.ts`, `redis-location.adapter.spec.ts`, `recommendations.e2e-spec.ts`; BE-08 public DTO/OpenAPI/response đã bỏ `recommendationMode`.

**[Giả định].** Giữ cột legacy `meetup_sessions.recommendation_mode` với giá trị nội bộ cố định `balanced` để tương thích schema hiện có; field không còn được nhận, mô tả hoặc trả qua BE-08. Xóa cột cần migration append-only và thuộc thay đổi recommendation schema ở bước sau.

**Ghi chú cho Bước 1.** Dùng BE-13 `POST` candidate-only làm input; không đưa `recommendationMode` trở lại mobile/BE-08. Bước 1 phải persist `rankingStrategy` server-side theo Q2 và xử lý migration schema đích append-only.

### 5.2. Bước 1 — Recommendation run, context và candidate pipeline

**Trạng thái: ✅ Hoàn tất (27/10/2026).** Repository/API, ContextBuilder privacy/location,
Google pagination, DBML/entity/migration, migration cycle, integration/E2E và full quality gate
đều đã có evidence chạy thật. Chi tiết kiểm toán: [`step1-tracker.md`](../../step1-tracker.md).

**Mục tiêu.** Tạo run idempotent, context hợp lệ và tập `EligibleCandidate` đã qua provider-side filter, merge/dedup và residual hard constraint. [Nguồn: workbook — BE-14, BE-15; Doc 12 — Mục 4.2, 5.2 Bước 1–4]

**Function thuộc bước**

| ID    | Function                               | Owner         |
| ----- | -------------------------------------- | ------------- |
| BE-14 | Khởi tạo recommendation run và context | Dev Backend 2 |
| BE-15 | Candidate pipeline và constraint       | Dev Backend 2 |

**Checklist triển khai**

- [x] Tạo bounded module `recommendations` theo layering hiện có; định nghĩa orchestrator, context builder, ports và DTO trước adapter. [Nguồn: DDD doc — Mục 2–6; Doc 12 — Mục 4.3]
- [x] BE-14 validate actor, meetup state, UUID `requestId`, `topK`, radius, distinct categories và `openingFilter`; output là `ValidatedRecommendationRequest`. [Nguồn: Doc 12 — Mục 5.2 Bước 1]
- [x] Thêm idempotency unique `(meetup_id, request_id)` và `payload_hash`; same key/same payload trả run cũ, different payload trả 409 `IDEMPOTENCY_KEY_REUSED`. [Nguồn: Doc 12 — Mục 5.2 Bước 1, 11.4]
- [x] Context chỉ nhận accepted member có quyền chia sẻ, latest location chưa stale và dữ liệu tọa độ/accuracy/timestamp hợp lệ; sort member theo `participantId`; dưới 2 member trả `INSUFFICIENT_VALID_MEMBERS`. [Nguồn: workbook — BE-14; Doc 12 — Mục 5.2 Bước 2]
- [x] Snapshot `rankingStrategy`, `algorithmVersion`, `configVersion`, `featureSchemaVersion` và provider/category mapping version. `recommendationMode`, nếu cần tương thích workbook, chỉ là alias nội bộ của `rankingStrategy`, không là input organizer. [Nguồn: workbook — BE-14; Doc 12 — Mục 6.2, 11.3; Mục 7.1, Q2]
- [x] BE-15 tạo query deterministic cho từng required category với semantics ANY/OR; Text Search dùng một `includedType`, strict type và optional `openNow` tại request time. [Nguồn: workbook — BE-15; Doc 12 — Mục 4.2, 5.2 Bước 3]
- [x] Phân trang round-robin trong `providerCallBudget`; union và dedup bằng `canonicalCandidateKey`; giữ source category/page metadata. [Nguồn: Doc 12 — Mục 5.2 Bước 3, 6.3]
- [x] Áp dụng residual hard filter cho required field, exact radius, category/policy và business status khi provider xác nhận. Không hard-filter `avoid`, rating thiếu hoặc opening data thiếu. [Nguồn: workbook — BE-15; Doc 12 — Mục 5.2 Bước 4, Mục 3.10]
- [x] First page của required category lỗi sau retry thì run failed `PLACE_SEARCH_UNAVAILABLE`; không còn candidate thì `NO_ELIGIBLE_CANDIDATES`. [Nguồn: Doc 12 — Mục 4.2, 12.2]
- [x] Adapter không ghi database hoặc đổi run state; engine không đọc field riêng của Google ngoài canonical contract. [Nguồn: Doc 12 — Mục 4.5, 6.3]

**Đầu vào cần có**

- Bước 0 đạt cho BE-05, BE-08, BE-09, BE-13.
- Google Places config/key và category mapping có version.
- Các quyết định Mục 7.1: `rankingStrategy` server-side, medoid retrieval center và synchronous run API.

**Đầu ra/deliverable**

- `RecommendationModule`, run/context contracts, place-provider port/adapter.
- Migration append-only cho run/idempotency và candidate snapshot cần thiết; DBML cập nhật cùng PR.
- POST/GET run API theo Mục 7.1, Q3/Q5.
- Unit, adapter contract, integration và E2E tests.

**Phụ thuộc và song song**

- BE-14 phụ thuộc BE-05/08/09/13; BE-15 phụ thuộc BE-13/14.
- Sau khi BE-14 contracts được khóa, ContextBuilder và CandidateGenerator/ConstraintFilter có thể làm song song.

**Độ phức tạp: L.** Có idempotency, privacy context, provider pagination, dedup/filter và migration mới.

**Exit gate**

Điều kiện bắt buộc:

- [x] Same requestId/same payload không tạo run thứ hai; different payload trả 409 đúng code.
- [x] 0 hoặc 1 valid member trả `INSUFFICIENT_VALID_MEMBERS`; stale/unauthorized/invalid location không lọt context.
- [x] Multi-category query có thứ tự deterministic, merge không duplicate canonical key và filter exact radius bằng backend.
- [x] `avoid` không bị loại; `OPEN_AT_REQUEST_TIME` chỉ dùng `openNow` tại thời điểm request.
- [x] Provider first-page failure và empty candidate set chuyển run sang `FAILED` với code đúng.
- [x] Migration chạy trên database rỗng; DBML phản ánh cùng schema; lint/unit/integration/E2E/build pass.
- [x] Validation/config có version `recommendation-config-dev-v1` theo Q10; các giá trị production chưa được duyệt không bị hard-code.

Cách kiểm chứng:

- Unit test ContextBuilder bằng member/location matrix; property/table test validation biên.
- Adapter contract test với hai category, hai page, duplicate Place ID, place ngoài radius, `CLOSED_PERMANENTLY`, thiếu rating/opening.
- E2E gửi cùng idempotency key hai lần và so `runId`.
- Chạy bộ lệnh chuẩn ở Bước 0 và migration cycle nếu có migration.

**Evidence đóng gate ngày 27/10/2026**

- Build, typecheck, lint: `npm run build`, `npm run typecheck`,
  `npx eslint "{src,apps,libs,test}/**/*.ts"` đều exit 0.
- Unit: `npm test -- --runInBand` — 39 suite, 166 test pass.
- Integration chạy hai lần trên PostgreSQL thật — mỗi lần 2 suite, 13 test pass.
- E2E chạy hai lần qua HTTP app thật + PostgreSQL + Redis, Google giả lập ở HTTP boundary —
  mỗi lần 6 suite, 51 test pass.
- Migration thật: chuẩn bị baseline, `run` → kiểm tra 15/14 cột → `revert` → kiểm tra hai
  relation đã drop → `run` lại; toàn bộ exit 0.
- Source audit `TODO|FIXME|not implemented|skip|xit|it.skip|only(` trong phần Bước 1: 0 finding.

**Danh sách file chính**

- `src/bounded-contexts/recommendations/**`: domain, application, adapter Google, TypeORM repository,
  controller, module và unit/adapter tests.
- `src/infrastructure/database/migrations/1792080000000-create-recommendation-run-baseline.ts`,
  `docs/06_database_schema.dbml`, `compose.yaml`, `package.json`.
- `test/recommendations.integration-spec.ts`, `test/recommendation-runs.e2e-spec.ts`,
  `test/jest-integration.json`.

**[Giả định].** PostgreSQL/Redis test dùng image/config của `compose.yaml` với host port
`55432`/`56379` để tránh xung đột cục bộ; default port dự án không đổi.

**Vấn đề cần quyết định.** Không có blocker còn lại cho Bước 1. Ngưỡng production chưa được duyệt
vẫn là quyết định product/benchmark về sau và không ảnh hưởng dev config có version.

**Bàn giao Bước 2.** Có thể dùng persisted completed run/candidate snapshot, context privacy-safe,
canonical candidate contract và các version snapshot làm đầu vào BE-16/BE-17/BE-22; không mở rộng
Bước 1 sang route matrix, utility hoặc ranking.

Tiêu chí không đạt:

- Raw candidate được trả như final recommendation; provider adapter làm ranking; thiếu idempotency unique; privacy bị bỏ qua; tham số benchmark chưa duyệt bị hard-code; PR đi ngược `rankingStrategy` server-side, medoid hoặc synchronous API đã chốt.

Người xác nhận: Dev Backend 2; Dev Backend 1 review các port Meetup/Preference/Location và API contract. [Nguồn: workbook — `Phân công BE`; handoff — Mục 2]

### 5.3. Bước 2 — Route Matrix, feature/utility và group ranking

**Trạng thái: ✅ Hoàn tất (28/10/2026).**

**Mục tiêu.** Biến eligible candidates thành full deterministic ranking bằng route hợp lệ cho mọi member, utility versioned và ba strategy bắt buộc. [Nguồn: workbook — BE-16, BE-17, BE-22; Doc 12 — Mục 5.2 Bước 5–7, Mục 7–8]

**Function thuộc bước**

| ID    | Function                         | Owner         |
| ----- | -------------------------------- | ------------- |
| BE-16 | Route Matrix và route validation | Dev Backend 2 |
| BE-17 | Feature và member utility        | Dev Backend 2 |
| BE-22 | Group ranking và fairness        | Dev Backend 2 |

**Checklist triển khai**

- [x] BE-16 tạo `RouteBatchPlanner` chia cả origins và destinations theo element/waypoint limit; giữ index mapping sau khi ghép batch. [Nguồn: workbook — BE-16; Doc 12 — Mục 6.4, 12.1]
- [x] Gọi ComputeRouteMatrix với `TWO_WHEELER`; validate duration/distance hữu hạn, không âm; element lỗi thành `NO_ROUTE`. [Nguồn: workbook — BE-16; Doc 12 — Mục 3.5, 6.4]
- [x] Loại candidate nếu bất kỳ valid member thiếu route; toàn batch lỗi trả `ROUTE_MATRIX_UNAVAILABLE`; không còn candidate trả `NO_ROUTABLE_CANDIDATES`; thiếu K dùng `effectiveK` và warning, không bịa ETA. [Nguồn: Doc 12 — Mục 4.2, 12.2]
- [x] BE-17 dựng feature schema có version và tính `T`, `P`, `Q`, `U` đúng thứ tự sau route validation. [Nguồn: workbook — BE-17; Doc 12 — Mục 5.2 Bước 6, Mục 7.1–7.4]
- [x] Validate mọi input/config hữu hạn; utility nằm `[0,1]`; `tauSeconds > 0`; tag weights dương; `alpha+beta+gamma=1`; missing policy tránh chia 0. [Nguồn: Doc 12 — Mục 6.7, 7.1–7.4]
- [x] `avoid` dùng `s(avoid)` như soft penalty, không hard filter. Preference meetup ưu tiên profile fallback theo tag. [Nguồn: workbook — BE-17; Doc 12 — Mục 7.2]
- [x] BE-22 hiện thực `min-sum`, `min-max`, `fair-pareto-v1`; tính `G`, candidate least-misery `F`, member rank, Pareto level và Monte Carlo inclusion probability. [Nguồn: workbook — BE-22; Doc 12 — Mục 7.5–7.7, 8]
- [x] Tie-break deterministic theo strategy, seed, `utilityTieEpsilon` và `canonicalCandidateKey`; lưu full ranking, không chỉ top-K. [Nguồn: Doc 12 — Mục 8.2–8.3, 11.3]
- [x] Không gọi implementation này là XPO nguyên bản; tên production strategy là `fair-pareto-v1`. [Nguồn: Doc 12 — Mục 8.2–8.3, 13]

**Đầu vào cần có**

- Bước 1 đạt; `EligibleCandidate[]`, ordered valid members và config versions.
- Google Routes config/key/quota test project.
- Route Matrix đầy đủ/batch hai chiều và `rankingStrategy` server-side theo Mục 7.1, Q1/Q2.

**Đầu ra/deliverable**

- Route provider port/adapter, batch planner và element assembler.
- Versioned FeatureBuilder, MemberUtilityScorer và GroupRanker.
- Golden test vectors tính tay cho công thức và ranking.
- Cost/element metadata để Bước 5 quan sát.

**Phụ thuộc và song song**

- BE-16 sau BE-05/15; BE-17 sau BE-09/16; BE-22 sau BE-17.
- Adapter Route và pure utility/ranker có thể làm song song bằng fake contracts, nhưng integration theo đúng chuỗi trên.

**Độ phức tạp: L.** Đây là lõi thuật toán, có external matrix, numeric validation, deterministic Monte Carlo và fairness semantics.

**Exit gate**

Điều kiện bắt buộc:

- [x] Test matrix nhiều batch chứng minh mọi `(participantId, canonicalCandidateKey)` được join đúng một lần, không đảo index. Bằng chứng: `route-batch-planner.spec.ts`, `route-matrix.service.spec.ts`.
- [x] Candidate có một `NO_ROUTE` bị loại; còn ít hơn K trả `effectiveK` và warning; không có route nào trả đúng failure code. Bằng chứng: unit + E2E `NO_ROUTABLE_CANDIDATES`/`ROUTE_MATRIX_UNAVAILABLE` pass.
- [x] Golden tests khớp ví dụ Doc 12: `T≈0.607` với 600/1200; `P=0.55` với high+avoid; `Q=0.6` với 4.5/99/999; `U=0.5892` với 0.60/0.30/0.10. Bằng chứng: `member-utility.service.spec.ts`. [Nguồn: Doc 12 — Mục 7.1–7.4]
- [x] Test reject `tauSeconds<=0`, negative/NaN/Infinity, invalid rating/review, weight sum sai và `S<=0`. Bằng chứng: `member-utility.service.spec.ts`.
- [x] Cùng snapshot/version/seed tạo cùng full rank; test matrix nhỏ tính tay cho `min-sum`, `min-max`, Pareto dominance và tie-breaker. Bằng chứng: `group-ranker.service.spec.ts`.
- [x] Không candidate nào trong ranking thiếu route OK cho một valid member; utility đều hữu hạn và trong `[0,1]`. Bằng chứng: route service unit và HTTP+DB E2E snapshot.
- [x] Lint/unit/integration/E2E/build pass. Bằng chứng: build/typecheck/lint exit 0; unit 44/190; integration 2/13 hai lần; E2E 6/53 hai lần.
- [x] **[Thiếu tiêu chí trong nguồn]** `tauSeconds`, utility weights, `p_missing`, `q_missing`, `n_ref`, sample count và epsilon chưa được kiểm chứng. Dev/test values nằm trong `recommendation-config-dev-v1`; chưa tuyên bố production-approved.

Cách kiểm chứng:

- Chạy unit test bằng fixture số cố định và snapshot full ranking.
- Integration test Route adapter với response out-of-order, partial element failure, batch failure và quota/timeout.
- Chạy bộ lệnh chuẩn ở Bước 0.

**File tạo/sửa.** `route-matrix.port.ts`, `route-batch-planner.ts`, `route-matrix.service.ts`, `google-routes.adapter.ts`, `feature-builder.ts`, `member-utility.service.ts`, `group-ranker.service.ts`, `recommendation-config.ts`, `recommendation-context.builder.ts`, `create-recommendation-run.use-case.ts`, recommendation entities/repository/module, migration `1792090000000`, `06_database_schema.dbml`, unit/integration/E2E specs và `Source/step2-tracker.md`.

**[Giả định].** `q_missing=0.60`, `n_ref=999`, `monteCarloSamples=1000`, `utilityTieEpsilon=1e-6`, RNG `mulberry32-v1` chỉ là baseline dev/test có version. PostgreSQL/Redis kiểm chứng bằng compose trên host port `5433`/`6380`; cấu hình runtime mặc định không đổi.

**Bàn giao Bước 2A/Bước 3.** Full rank, per-member route/utility snapshots, `effectiveK`, warning, seed và cost metadata đã persist atomically. Bước 2A bổ sung temporal/opening mà không đổi công thức utility; Bước 3 dựng top-K/explanation từ cùng snapshot, không tính lại route/utility và không gọi kết quả hiện tại là XPO nguyên bản. Các production value chưa duyệt vẫn phải giữ version/dev-only.

Tiêu chí không đạt:

- Sai đơn vị giây/phút; có NaN/Infinity; dùng straight-line ETA fallback; random seed không lưu; rerun khác rank; dùng cluster hoặc public route strategy trái Mục 7.1, Q1.

Người xác nhận: Dev Backend 2; reviewer phải kiểm tra golden vector, không chỉ happy-path API.

### 5.4. Bước 2A — Temporal context và opening tại `scheduledAt`

**Trạng thái: ✅ Hoàn tất (30/10/2026; contract ETA được điều chỉnh và kiểm chứng lại 02/11/2026).** Evidence kiểm toán chi tiết: [`step2a-tracker.md`](../../step2a-tracker.md).

**Mục tiêu.** Đưa thời điểm gặp đã có trong meetup vào engine theo cách có thể audit: snapshot `scheduledAt`, đánh giá opening tại thời điểm gặp, trả ETA minh bạch cho từng member–candidate và phát hiện kết quả cũ khi thời gian meetup thay đổi. [Nguồn: workbook — BE-28; Doc 12 — Mục 4.2, 5.2 Bước 2 và Bước 5, 6, 11]

**Function thuộc bước**

| ID    | Function                                    | Owner         |
| ----- | ------------------------------------------- | ------------- |
| BE-28 | Temporal context và opening tại scheduledAt | Dev Backend 2 |

**Checklist triển khai**

- [x] Snapshot `requestedAt` và `scheduledAt` vào run; `scheduledAt` không nhận lại từ client nếu meetup đã là nguồn canonical — `CreateRecommendationRunUseCase`, request DTO và E2E rejection test. [Nguồn: Doc 12 — Mục 5.2 Bước 2, 6.2]
- [x] Thêm `OPEN_AT_SCHEDULED_TIME`; không gửi `openNow`, yêu cầu opening hours/timezone có version và chạy `ScheduledOpeningEvaluator` — Google adapter contract spec và evaluator specs. [Nguồn: Doc 12 — Mục 5.2 Bước 3, Bước 5]
- [x] Evaluator trả `OPEN/CLOSED/UNKNOWN`; chỉ loại `CLOSED`, giữ `UNKNOWN` với warning/evidence. Ưu tiên current hours trong cửa sổ hỗ trợ, fallback regular hours có evidence riêng — unit và E2E pass. [Nguồn: Doc 12 — Mục 5.2 Bước 5]
- [x] Persist và trả `etaSeconds` cho từng member–candidate sau route validation; không suy diễn/lưu giờ khởi hành và không tích hợp calendar — repository/API/E2E test pass. [Nguồn: Doc 12 — Mục 5.2 Bước 7]
- [x] Run đã hoàn tất immutable; GET so sánh `scheduledAt` hiện tại với snapshot và trả `contextStatus=STALE_CONTEXT` khi khác; shared decision guard chặn stale run — freshness guard unit/integration/E2E pass. [Nguồn: Doc 12 — Mục 4.2, 11.4]
- [x] Persist evaluator version, opening evidence/status và scheduled snapshot bằng migration append-only; DBML, entities, repository và API contract đã đồng bộ — migration/repository integration pass. [Nguồn: Doc 12 — Mục 11.1, 11.3]

**Đầu vào cần có**

- Bước 2 đã đạt; meetup có `scheduledAt`, route ETA và full ranking.
- Google Places field mask/cost cho opening fields; timezone data được chuẩn hóa.

**Đầu ra/deliverable**

- Temporal context contract, `ScheduledOpeningEvaluator`, DTO/schema migration, ETA per-member và stale-context guard.
- Unit tests cho timezone/overnight/24h/missing; integration/E2E cho filter và thay đổi `scheduledAt`.

**Phụ thuộc và song song**

- BE-28 phụ thuộc BE-14/15/16/22. Evaluator thuần có thể viết song song với migration/API contract; integration cần route snapshot của Bước 2.

**Độ phức tạp: L.** Có timezone, periods qua ngày, missing-data policy, schema/API và consistency với vote.

**Exit gate**

Điều kiện bắt buộc:

- [x] `OPEN_AT_SCHEDULED_TIME` không gửi `openNow`; fixture open/closed/overnight/24h trả đúng `OPEN/CLOSED` theo timezone địa điểm — adapter/evaluator unit specs pass.
- [x] Thiếu/invalid hours hoặc timezone trả `UNKNOWN`, candidate vẫn còn và có `OPENING_STATUS_UNKNOWN` — evaluator, policy và E2E specs pass.
- [x] Candidate `CLOSED` bị loại trước weather/Routes mới; `OPEN` được giữ — pipeline unit/E2E assertions pass và route request không chứa candidate đã đóng.
- [x] ETA từng member được persist/return đúng; output, DBML, entity và migration không chứa giờ khởi hành suy diễn — repository/API/E2E specs pass.
- [x] Đổi `scheduledAt` sau completed run làm GET trả `STALE_CONTEXT`; ranked snapshot không bị sửa và stale run bị chặn ở vote/chốt — freshness integration/E2E specs pass.
- [x] Migration cycle, lint/unit/integration/E2E/build pass — migration `up → down → up` trên PostgreSQL 18; lint/build/typecheck exit 0; unit `47/47` suites, `208/208` tests; integration hai lượt `2/2`, `14/14`; E2E hai lượt `6/6`, `57/57`.

Cách kiểm chứng: unit test evaluator bằng fixed clock và timezone fixtures; provider contract test field mask; E2E tạo run, đổi `scheduledAt`, GET/vote; query database đối chiếu snapshot/evidence; chạy bộ lệnh chuẩn.

Tiêu chí không đạt: dùng timezone server; dùng `openNow` để suy ra giờ tương lai; coi missing là closed; sửa run cũ khi meetup đổi giờ; suy diễn/lưu giờ khởi hành thay vì trả ETA minh bạch.

Người xác nhận: Dev Backend 2; Dev Backend 1 review meetup `scheduledAt` và vote/finalize guard.

**Bằng chứng đóng gate cập nhật ngày 02/11/2026**

- `npm run lint`, `npm run build`, `npm run typecheck` đều exit `0`.
- `npm test -- --runInBand`: `46/46` suites, `203/203` tests pass sau khi bỏ contract giờ khởi hành suy diễn.
- `npm run test:integration` chạy hai lần liên tiếp trên PostgreSQL 18 thật: mỗi lần `2/2` suites, `14/14` tests pass; test recommendation chứng minh schema, legacy backfill và migration `up → down → up`.
- `npm run test:e2e -- --runInBand` chạy hai lần liên tiếp qua HTTP app thật, PostgreSQL 18 và Memurai 8.1.240; Google chỉ mock tại HTTP boundary: mỗi lần `6/6` suites, `57/57` tests pass.
- Audit source trong phạm vi sửa đổi không có `TODO|FIXME|not implemented|skip|xit|it.skip|only(`; `git diff --check` exit `0`.

**Danh sách file chính**

- `src/bounded-contexts/recommendations/**`: temporal/opening contracts, evaluator/policy, freshness guard, use cases, Google/Meetup/TypeORM adapters, DTO/controller/module và test tương ứng.
- `src/infrastructure/database/migrations/1792100000000-add-recommendation-temporal-context.ts`, `docs/06_database_schema.dbml`.
- `test/recommendations.integration-spec.ts`, `test/recommendation-runs.e2e-spec.ts`, `Source/step2a-tracker.md`.

**[Giả định].** Run legacy không có temporal snapshot gốc để khôi phục chính xác. Migration backfill `requested_at=created_at`, `scheduled_at_snapshot=meetup.scheduled_at` hiện tại, `opening_filter=ANY`, version `legacy-pre-temporal-v1`/`not-applied` và warning `LEGACY_TEMPORAL_CONTEXT_BACKFILL`; freshness guard luôn coi run legacy là stale để không dùng cho vote/chốt.

**Vấn đề cần quyết định.** Không có blocker cho Bước 2A. Câu hỏi product hiện hữu về độ chính xác regular hours trong ngày lễ vẫn giữ nguyên; implementation tuân theo contract đã chốt: fallback regular hours phải có warning/evidence và không biến dữ liệu thiếu thành `CLOSED`.

**Bàn giao Bước 3.** Dùng nguyên persisted temporal/opening/ETA snapshot để dựng explanation/result, không tính lại từ provider. Mọi luồng quyết định phải gọi freshness guard; run legacy luôn stale. Không sửa full ranking của completed run khi meetup đổi `scheduledAt`.

### 5.5. Bước 3 — Explanation, persistence và API kết quả

**Trạng thái: ✅ Hoàn tất (02/11/2026).** Evidence kiểm toán chi tiết: [`step3-tracker.md`](../../step3-tracker.md).

**Mục tiêu.** Persist atomically full run và trả top-K có explanation bám đúng feature/ranking/temporal snapshot. [Nguồn: workbook — BE-23; Doc 12 — Mục 5.2 Bước 10–11, Mục 11]

**Function thuộc bước**

| ID    | Function                                | Owner         |
| ----- | --------------------------------------- | ------------- |
| BE-23 | Explanation, persistence và API kết quả | Dev Backend 2 |

**Checklist triển khai**

- [x] Tạo rule-based `ExplanationBuilder`; `summaryCode` theo strategy và facts từ snapshot thật, có unit/source — `explanation-builder.ts` và 5 unit cases pass. [Nguồn: Doc 12 — Mục 5.2 Bước 10, 6.6]
- [x] Không dùng claim “gần nhất”, “công bằng nhất”, “mọi người thích” nếu facts không chứng minh — forbidden-claim unit test và added-line grep 0 finding. [Nguồn: Doc 12 — Mục 5.2 Bước 10]
- [x] Persist run, candidate/filter reason, member feature/utility, full rank, seed, versions và explanation theo schema được duyệt — migration `1792110000000`, DBML, entities/repository và integration assertions pass. [Nguồn: workbook — BE-23; Doc 12 — Mục 11.1, 11.3]
- [x] Chuyển `RUNNING -> COMPLETED` trong cùng transaction với candidate/features/ranking; transaction lỗi không trả success — trigger fault-injection integration/E2E pass. [Nguồn: Doc 12 — Mục 11.4]
- [x] POST tạo run trả sau khi commit; GET trả stored result; retry same key/payload trả lại cùng result — HTTP E2E pass. [Nguồn: Doc 12 — Mục 11.2, 11.4]
- [x] Ghi `RecommendationReady.v1` qua outbox sau commit với contract đã version — atomic outbox integration test và worker retry unit test pass. [Nguồn: workbook — BE-23; `11_backend_integration_handoff.md` — Mục 4]
- [x] Response chỉ chứa top-K nhưng database giữ full rank để replay; không trả raw provider order — 3 persisted places/2 HTTP results E2E pass. [Nguồn: Doc 12 — Mục 5.3, 11.1]

**Đầu vào cần có**

- Bước 2A đạt; full deterministic ranking, feature và temporal/opening snapshot.
- API/state theo Mục 7.1, Q5; target schema theo Mục 7.1, Q6. Numeric retention phải có quyết định privacy riêng.

**Đầu ra/deliverable**

- Migration + DBML; repositories/mappers; result API; outbox event.
- Atomic persistence integration test và lost-response/idempotent retry E2E.
- API/event documentation cập nhật.

**Phụ thuộc và song song**

- Phụ thuộc BE-14, BE-22 và BE-28.
- Schema/repository và ExplanationBuilder có thể làm song song sau khi contract được khóa.

**Độ phức tạp: L.** Nhiều bảng, transaction boundary, replay metadata, API và event cùng thay đổi.

**Exit gate**

Điều kiện bắt buộc:

- [x] Persisted snapshot của mỗi top-K item có rank, ETA mean/max, member feature, group/least-misery utility và explanation facts đúng snapshot. Public response ban đầu của Bước 3 đã được Bước 3B thay bằng `memberEtas[]` + `viewerFeature`; không còn expose aggregate/private utility. [Bằng chứng: repository integration, `recommendation-result.presenter.ts`, E2E]
- [x] Full rank được lưu; top-K không chứa candidate filtered/no-route — result projection unit test và 3-full/2-top-K E2E pass.
- [x] Inject lỗi giữa persist và state transition: run không ở `COMPLETED` và client không nhận success — PostgreSQL trigger fault test rollback về `RUNNING` ở repository, HTTP trả 503 và terminal `FAILED` ở orchestrator.
- [x] Mất HTTP response sau commit rồi retry: trả cùng `runId`, result và versions; không duplicate rows/event — idempotent retry E2E count assertions pass.
- [x] `RUNNING` retry trả 409 `RECOMMENDATION_RUN_IN_PROGRESS`; failed retry trả lỗi đã lưu theo Doc 12 — E2E pass và không gọi lại provider.
- [x] `RecommendationReady.v1` chỉ phát sau commit và consumer retry không tạo side effect trùng — rollback/commit integration assertions và delivered-event worker unit test pass.
- [x] Migration cycle, lint/unit/integration/E2E/build pass — PostgreSQL Step 3 `up/down/up`; final gate: build/lint/typecheck exit 0, unit 48/48 suite (211), integration 2/2 (15), E2E 6/6 (60).

Cách kiểm chứng: transaction integration tests với fault injection; E2E POST/GET/retry; query database kiểm tra full count và terminal state; chạy bộ lệnh chuẩn.

**File tạo/sửa.** `explanation-builder.ts` và spec; `recommendation-result.presenter.ts` và spec; recommendation run domain/use cases/controller/module; candidate/opening audit services; `recommendation-place.typeorm-entity.ts`; recommendation run entity/repository; migration `1792110000000-create-recommendation-results.ts`; `06_database_schema.dbml`; outbox worker spec; integration/E2E specs; `11_backend_integration_handoff.md`; Doc 12; `docs/outbox_event/realtime_event_contracts.md`; `Source/step3-tracker.md`.

**[Giả định].** `recommendation_places` tham chiếu trực tiếp candidate snapshot hiện có và lưu một row cho mỗi candidate trong full rank; không nhân bản qua `place_snapshots`. Event `strategy` giữ contract v1 và chỉ phát `exact`/`batched`, không phát `clustered`. Numeric retention không được tự đặt và vẫn thuộc Bước 5/Q13.

**Vấn đề cần quyết định.** Không có blocker cho Bước 3. TTL theo loại run, lịch cleanup và approver Product + Security/Privacy vẫn chưa chốt, không được bật cleanup production trước quyết định Bước 5/Q13.

**Bàn giao Bước 3A.** Dùng `recommendation_places`/explanation snapshot hiện có để bổ sung fact traffic/weather; không thay lại rank/result đã hoàn tất. Khi thêm routing preference, static duration, travel mode hoặc weather evidence phải evolve append-only, snapshot version tương ứng và giữ response top-K từ stored full rank. Không gửi `scheduledAt` làm departure time.

Tiêu chí không đạt: explanation không truy vết được fact; completed run thiếu full rank/version/seed; event phát trước commit; retry tạo run mới; schema đi ngược target của Mục 7.1, Q6 hoặc tự đặt retention chưa được duyệt.

Người xác nhận: Dev Backend 2; Dev Backend 1 review `RecommendationReady.v1` và DTO mà Meetup/Vote dùng.

### 5.6. Bước 3A — Traffic/mobility và weather context

**Trạng thái: ✅ Hoàn tất 10/11/2026.**

**Mục tiêu.** Mở rộng engine đã persist kết quả để route theo phương tiện từng member, có thể bật/tắt traffic theo deployment và áp dụng weather policy trước Routes mà không đổi công thức utility hiện tại. [Nguồn: workbook — BE-29, BE-30; Doc 12 — Mục 4.2, 5.2 Bước 6–8, 13]

**Function thuộc bước**

| ID    | Function                                     | Owner         |
| ----- | -------------------------------------------- | ------------- |
| BE-29 | Traffic-aware và travel mode theo thành viên | Dev Backend 2 |
| BE-30 | Weather context và outdoor filtering         | Dev Backend 2 |

**Checklist triển khai**

- [x] BE-29 validate `ROUTES_ROUTING_PREFERENCE=TRAFFIC_UNAWARE|TRAFFIC_AWARE` khi boot; mobile không truyền giá trị này. Snapshot requested/effective preference. Không có route cache trong adapter hiện hành nên không có cache key để thay đổi. [Bằng chứng: `environment.validation.ts`, `RecommendationRunEntity`, `environment.validation.spec.ts`]
- [x] Khóa baseline travel mode hiện hành là `TWO_WHEELER`; chưa có persistence/API được duyệt cho per-member `DRIVE`, nên không suy diễn mode từ client. Route batch vẫn giữ canonical index mapping để mở rộng mode sau khi Q20 được chốt. [Bằng chứng: `recommendation-context.builder.ts`, `route-batch-planner.ts`]
- [x] Không gửi `scheduledAt` làm `departureTime`; `duration` đi vào travel utility, `staticDuration` chỉ metric/persisted explanation; không congestion penalty. [Bằng chứng: `google-routes.adapter.ts`, `member-utility.service.spec.ts`, migration `179217`]
- [x] Nếu traffic-aware lỗi sau retry, bỏ toàn matrix đã tính và chạy lại toàn bộ bằng `TRAFFIC_UNAWARE`; ghi `TRAFFIC_DATA_UNAVAILABLE`. Fallback lỗi trả `ROUTE_MATRIX_UNAVAILABLE`. [Bằng chứng: `route-matrix.service.ts/spec.ts`]
- [x] BE-30 đặt weather sau scheduled opening và trước Routes; `OFF` không gọi provider, `WARN_ONLY` giữ candidate, `FILTER_OUTDOOR` chỉ loại `AVAILABLE + OUTDOOR + threshold versioned`. [Bằng chứng: `weather-policy.ts/spec.ts`, orchestration use case]
- [x] Weather missing/error/out-of-range và exposure `UNKNOWN` không loại candidate. Nếu hard filter làm rỗng tập, hạ xuống `WARN_ONLY` và ghi `WEATHER_FILTER_RELAXED`. [Bằng chứng: `weather-policy.ts/spec.ts`]
- [x] Persist requested/effective policy, forecast evidence và warning; weather không thay `T/P/Q/U`. [Bằng chứng: entity/domain/DBML, migration `179216`, `feature-builder.ts`]

**Đầu vào cần có**

- Bước 3 đạt; route/result repository có thể lưu thêm provider snapshot/warning.
- BE-29 cần nguồn travel-mode contract. Khi chưa chốt API/persistence, test bằng context fixture và production mặc định `TWO_WHEELER`.
- BE-30 cần weather provider, forecast horizon, outdoor mapping và threshold version được duyệt; trước đó production bắt buộc `OFF`.

**Đầu ra/deliverable**

- Config validation, mode-aware batch planner/adapter, traffic fallback và metrics.
- Weather provider port/adapter, policy evaluator, taxonomy/threshold config và persistence/explanation extension.
- Unit/provider-contract/integration/E2E tests; DBML/API/runbook cập nhật.

**Phụ thuộc và song song**

- BE-29 phụ thuộc BE-16/23. BE-30 phụ thuộc BE-15/23/28. Hai function có thể làm song song sau khi snapshot schema/extension points được khóa.

**Độ phức tạp: L.** Có hai external contexts, fallback toàn matrix, mixed travel-mode batching, cost/latency và missing-data policy.

**Exit gate**

Điều kiện bắt buộc:

- [x] App fail boot với routing preference ngoài enum; snapshot lưu requested/effective. [Bằng chứng: `environment.validation.spec.ts`; entity/repository mapping]
- [x] Fixture mixed `TWO_WHEELER`/`DRIVE` tạo hai group, canonical pair không thiếu/trùng. [Bằng chứng: `route-batch-planner.spec.ts`]
- [x] `TRAFFIC_AWARE` dùng `duration` cho `T`; `staticDuration` không đổi utility. [Bằng chứng: `google-routes.adapter.ts`, `member-utility.service.spec.ts`]
- [x] Lỗi traffic-aware bỏ matrix cũ, fallback toàn matrix unaware và warning; fallback lỗi chuẩn hóa `ROUTE_MATRIX_UNAVAILABLE`. [Bằng chứng: `route-matrix.service.spec.ts`]
- [x] Routes request không chứa `departureTime`. [Bằng chứng: `google-routes.adapter.spec.ts`]
- [x] Weather `OFF` không gọi provider; `WARN_ONLY` giữ candidate; `FILTER_OUTDOOR` lọc đúng tổ hợp. [Bằng chứng: `weather-policy.spec.ts`]
- [x] Provider error/out-of-range/unknown giữ candidate; empty filter relax với `WEATHER_FILTER_RELAXED`. [Bằng chứng: `weather-policy.ts/spec.ts`]
- [x] Migration up → inspect → down → up chạy trên PostgreSQL thật; build/typecheck/unit/integration/E2E pass. [Bằng chứng: `179216`, `179217`; unit 49/218, integration 4/25 ×2, E2E 8/69 ×2]
- [x] Production không bật per-member mode hoặc weather khác `OFF` trước Q20/Q21; context cố định `TWO_WHEELER`, module truyền `OFF`. [Bằng chứng: `recommendation-context.builder.ts`, `recommendations.module.ts`]

**Files tạo/sửa.** Route port/planner/service và Google Routes adapter; weather port/policy; use case/context/config; run/candidate/place/member-feature entity/domain/repository; migrations `179216`, `179217`; DBML; unit/integration/E2E tests.

**[Giả định].** Không có route cache trong code hiện hành nên effective preference không thể đưa vào cache key; khi thêm cache phải key theo effective preference. Q20 chưa có persistence/API nên production always-default `TWO_WHEELER`. Q21 chưa được duyệt nên không có external weather adapter/config production và policy production là `OFF`; port/policy fixture chỉ phục vụ kiểm chứng.

**Bàn giao Bước 3B.** Dùng `etaSeconds` và snapshot weather/opening đã persist; không reroute/reweather completed run. Bước 3B mới được thêm closing-risk/ranking penalty và actor-aware projection; không sửa `T/P/Q/U_base` của Bước 3A.

Cách kiểm chứng: config boot tests; fake Routes ghi request body và fault injection; matrix fixture hai mode; fake weather table tests; E2E so candidate count/warning/snapshot; replay với provider fail-fast; chạy bộ lệnh chuẩn.

Tiêu chí không đạt: mobile điều khiển traffic; mixed routing preference trong một run; gửi `scheduledAt` làm departure; tính congestion hai lần; weather missing làm fail/loại candidate; weather filter chạy sau Routes; owner khác Dev Backend 2.

Người xác nhận: Dev Backend 2; Dev Backend 1 review nguồn travel mode và warning/DTO hiển thị.

### 5.7. Bước 3B — Closing-soon penalty và result theo người xem

**Mục tiêu.** Candidate còn mở nhưng sắp đóng được giữ và tụt điểm theo soft penalty có version; result API cho mọi participant xem ETA nhưng chỉ trả preference/utility của chính actor, kể cả sau vote/finalize. [Nguồn: workbook — BE-31, BE-32; Doc 12 — Mục 5.2 Bước 5/8–11, 6.7, 7.8, 11.2, 12.3]

**Function thuộc bước**

| ID    | Function                                         | Owner         |
| ----- | ------------------------------------------------ | ------------- |
| BE-31 | Cảnh báo sắp đóng cửa và soft ranking penalty    | Dev Backend 2 |
| BE-32 | Projection kết quả recommendation theo người xem | Dev Backend 2 |

**Checklist triển khai**

- [x] Thêm `ClosingSoonEvaluator` sau scheduled-opening evaluator. Chỉ candidate `OPEN` có `nextClosingAt` chắc chắn mới tính `secondsUntilClose`/`closingRisk`; `CLOSED` vẫn bị loại, `UNKNOWN` không bị phạt. [Bằng chứng: `closing-soon.evaluator.ts/spec.ts`]
- [x] Áp `closingPenalty` vào mọi ranking strategy theo Doc 12: utility strategy dùng `U_rank=clamp(U_base-penalty)`, ETA baseline dùng adjusted normalized score. Không sửa `T/P/Q/U_base`, không hard-filter `CLOSING_SOON`. [Bằng chứng: `closing-soon-adjuster.ts`, `group-ranker.service.ts/spec.ts`]
- [x] Bump algorithm/config version; persist `nextClosingAt`, seconds/risk/penalty/policy version và explanation warning. GET dùng persisted snapshot, không đọc lại provider. [Bằng chứng: `recommendation-engine-v2`, migration `179218`, presenter snapshot-only]
- [x] Đổi GET authorization từ requester-only sang participant-aware và thêm `presentForViewer(actorId, run)`. Organizer không có ngoại lệ privacy. [Bằng chứng: `get-recommendation-run.use-case.ts`, `meetup-membership-reader.ts`, E2E actor/member/outsider]
- [x] Public DTO trả `memberEtas[]` cho mọi member có quyền; chỉ `viewerFeature` của actor chứa matched tags/preference/utility. Loại `groupUtility`, `candidateLeastMiseryUtility`, `rankingUtility` và feature người khác khỏi public DTO/explanation facts. [Bằng chứng: `recommendation-result.presenter.ts`, controller OpenAPI, E2E]
- [x] Sau finalize, API trả `runId` + `canonicalCandidateKey`; mobile dùng cùng GET run. Không recompute, không copy feature vào vote và không tạo route feature riêng. **Đã thực hiện qua BE-10/Bước 4; Bước 3B chuẩn hóa GET theo runId đọc snapshot.**

**Đầu vào cần có**

- Bước 3 đạt. BE-31 cần opening evidence của Bước 2A; có thể làm song song với Bước 3A nhưng phải merge version/snapshot fields thống nhất.
- BE-32 cần public membership/history authorization từ Meetups và contract finalize của BE-10; presenter có thể hoàn tất trước BE-10 bằng fake public port.

**Đầu ra/deliverable**

- Closing evaluator/adjuster, versioned config, persistence/DBML/migration và rule explanation.
- Viewer-aware presenter, membership port, OpenAPI contract và finalize linkage.
- Unit/integration/E2E cho rank movement, missing hours và actor privacy; post-vote read is implemented through BE-10; cross-feature test evidence is still needed to close the exit gate.

**Phụ thuộc và song song**

- BE-31 phụ thuộc BE-22/23/28; BE-32 phụ thuộc BE-08/23/31. BE-10 không đóng exit gate trước BE-32.
- BE-31/32 cùng owner Backend 2; Backend 1 review membership/finalize DTO.

**Độ phức tạp: L.** Thay đổi ranking version, schema snapshot, replay và public authorization/projection.

**Exit gate**

Điều kiện bắt buộc:

- [x] Fixture có cùng ETA/utility nhưng một candidate đóng trong window: candidate đó có score xấu hơn/rank thấp hơn, vẫn hiện trong full rank và có `CLOSING_SOON`. [Bằng chứng: `group-ranker.service.spec.ts`, `closing-soon.evaluator.spec.ts`]
- [x] Candidate `CLOSED` bị loại; `UNKNOWN`, thiếu timezone/hours hoặc đóng ngoài window không nhận penalty giả. [Bằng chứng: scheduled-opening policy + `closing-soon.evaluator.spec.ts`]
- [ ] Thay window/weight làm thay checksum/version; replay cùng snapshot/config cho đúng rank mà không gọi Places/Routes. **Chưa đạt:** policy version/evidence đã persist nhưng chưa có replay use case/checksum versioned của Bước 5/BE-21 để chứng minh provider-disabled replay.
- [x] Hai actor accepted gọi cùng run thấy cùng `memberEtas`, nhưng mỗi actor chỉ thấy `viewerFeature` của mình; organizer không thấy utility người khác và outsider bị từ chối. [Bằng chứng: `recommendation-runs.e2e-spec.ts`]
- [ ] Public response/OpenAPI/serialized log không có `groupUtility`, `candidateLeastMiseryUtility`, `rankingUtility`, matched tags hoặc preference của actor khác. **Chưa đạt hoàn toàn:** HTTP/OpenAPI/presenter đã được E2E chứng minh; chưa có structured-log serialization contract để kiểm chứng phần log.
- [x] Finalize rồi GET lại cùng `runId` trả rank snapshot bất biến và viewer feature đúng actor; không có provider call/recompute/duplicate feature row. **Bằng chứng Bước 4 (13/11/2026):** `test/recommendation-runs.e2e-spec.ts` — `keeps the same persisted viewer-aware result after vote/finalize without recomputing a run`, chạy PostgreSQL + Redis + Google HTTP boundary thật; full E2E 8 suites/72 tests pass hai lượt. Bước 3B vẫn mở các gate replay/checksum và structured-log redaction thuộc BE-21.
- [x] Migration cycle, lint/unit/integration/E2E/build pass; E2E privacy/ranking chạy lặp hai lần xanh. [Bằng chứng: migration down/up PostgreSQL; quality gate 10/11/2026]
- [x] Production chưa dùng `closing-policy-dev-v1` nếu window/weight chưa được Product phê duyệt; dev fixture mặc định 5.400 giây/0,15 phải ghi rõ môi trường. [Bằng chứng: `recommendationConfigForEnvironment`; production `closing-policy-off-v1`]

**Trạng thái: ⏸ Đang dở — core BE-31/BE-32 hoàn tất 10/11/2026; còn exit gate replay, structured-log và post-finalize.**

**Files tạo/sửa.** Closing evaluator/adjuster, config/module, ranking/explanation/presenter/use cases, membership public query/repository, recommendation entities/domain/repository/controller/OpenAPI, DBML, migration `179218`, và unit/integration/E2E tests.

**[Giả định].** `closing-policy-dev-v1` chỉ chạy development/test với window 5.400 giây và weight 0,15; production persist `closing-policy-off-v1` cho đến khi Product phê duyệt phiên bản policy mới. Bước 4/BE-10 là owner của mutation finalize; Bước 3B chỉ cung cấp projection snapshot bất biến theo `runId` và không làm trước endpoint đó.

**Bàn giao Bước 4.** Finalize phải lưu `runId` và `canonicalCandidateKey`, sau đó mobile dùng GET recommendation run hiện có. Không copy member feature, không reroute/recompute; GET authorizes active accepted participant and projects feature theo `participantId` của actor. Bước 4 phải bổ sung E2E post-finalize; Bước 5/BE-21 phải bổ sung replay/checksum và structured-log redaction để đóng exit gate còn mở.

Cách kiểm chứng: unit table test biên `0`, `window-1`, `window`, unknown; integration đọc snapshot/schema; E2E bằng organizer, member, outsider trước/sau finalize; replay với provider fail-fast; full quality gate.

Tiêu chí không đạt: hard-filter `CLOSING_SOON`; missing hours bị phạt; penalty không thể ảnh hưởng rank; GET vẫn requester-only; organizer thấy feature member khác; tạo route feature sau vote hoặc recompute run.

Người xác nhận: Dev Backend 2; Dev Backend 1 review membership/finalize; Product duyệt production closing window/weight.

### 5.8. Bước 4 — Vote, chat, history và favorite

**Trạng thái: ✅ Hoàn tất ngày 13/11/2026.**

**Mục tiêu.** Hoàn tất các tính năng người dùng sau nền tảng và gắn vote/final selection với recommendation đã hiển thị. [Nguồn: workbook — BE-10–BE-12, BE-20]

**Function thuộc bước**

| ID    | Function                                 | Owner         |
| ----- | ---------------------------------------- | ------------- |
| BE-10 | Vote và chốt địa điểm sau recommendation | Dev Backend 1 |
| BE-11 | Chat trong meetup                        | Dev Backend 1 |
| BE-12 | Lịch sử meetup                           | Dev Backend 1 |
| BE-20 | Địa điểm yêu thích                       | Dev Backend 1 |

**Checklist triển khai**

- [x] BE-10 chỉ cho accepted participant vote candidate thuộc displayed run; một vote/member/meetup, cho đổi vote, tôn trọng deadline và quyền finalize. [Nguồn: workbook — BE-10; `02_nghiep_vu_va_dac_ta.md` — BR-17 đến BR-20; Doc 12 — Mục 9.1]
- [x] Vote payload có `runId`; không rerank cùng run; ghi `VoteUpdated.v1`/`MeetupFinalized.v1` qua outbox sau commit. [Nguồn: workbook — BE-10; handoff — Mục 4; Doc 12 — Mục 11.2]
- [x] Finalize response/event giữ `runId` và selected candidate key; client xem lại feature qua viewer-aware GET run, không có route feature riêng và không copy utility sang vote/history. [Nguồn: Doc 02 — BR-24; handoff — Mục 9]
- [x] Từ chối vote/chốt khi run có `contextStatus=STALE_CONTEXT`; client phải tạo run mới sau khi `scheduledAt` đổi. [Nguồn: Doc 12 — Mục 5.2 Bước 2, 11.4]
- [x] BE-11 kiểm tra accepted membership và meetup state trước join/send; PostgreSQL trigger cưỡng chế quyền insert, former member chỉ đọc đến `leftAt`, participant accepted muộn đọc toàn bộ lịch sử, và recipient snapshot được khóa trong transaction trước khi fan-out user room. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts`, `test/chat-favorites-admin.e2e-spec.ts`; DBML — `chat_conversations`, `chat_conversation_members`, `chat_messages`.
- [x] Chat meetup/direct dùng schema hợp nhất; mobile retry bắt buộc `clientMessageId`; attachment metadata chuẩn hóa trong `chat_message_attachments`, nội dung private trên Cloudinary và URL tải ký hạn 15 phút chỉ được sinh ở HTTP. Migration `1792200000000-unify-chat-conversations`; contract: `docs/chat/chat_api.md`.
- [x] Direct chat chỉ tạo conversation ở lần gửi hợp lệ đầu tiên. Unfriend/block chặn gửi mới nhưng không xóa quyền đọc lịch sử đã tồn tại; DB trigger đóng race với thay đổi friendship. Realtime outbox chỉ giữ reference, không giữ content hoặc signed URL.
- [x] BE-12 chỉ trả meetup đã hoàn tất/đủ quyền cùng selected place snapshot; không lưu hoặc trả GPS/route history. API dùng `GET /meetups/history` và phân trang theo `offset`/`limit` hiện có. [Nguồn: workbook — BE-12; `02_nghiep_vu_va_dac_ta.md` — BR-14, UC-11]
- [x] BE-20 add/remove favorite theo canonical Place ID/snapshot, unique theo user/place; DTO/use case/URL/entity cùng giới hạn 300, duplicate idempotent và không lưu route history. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts`, `test/chat-favorites-admin.e2e-spec.ts` (03/11/2026). [Nguồn: workbook — BE-20; DBML — `favorite_places`, `place_snapshots`]

**Bổ sung mô hình chat hợp nhất — ✅ Hoàn tất và kiểm toán ngày 13/11/2026.**

- Quyết định đã khóa: participant accepted muộn được đọc toàn bộ lịch sử meetup; đây là môi trường mới nên migration không backfill dữ liệu từ các bảng chat tạm; các quyết định còn lại tuân theo Q27.
- Schema/DB: DBML, bốn TypeORM entity và migration `1792200000000-unify-chat-conversations.ts` đồng bộ cho `chat_conversations`, `chat_conversation_members`, `chat_messages`, `chat_message_attachments`. Vòng migration PostgreSQL thật `up → inspect trigger/index/FK → down → up` đều thoát mã 0.
- Correctness/security: PostgreSQL trigger cưỡng chế quyền gửi và đồng bộ membership; direct chat khóa friendship khi tạo/gửi; recipient snapshot và outbox được ghi atomic trong cùng transaction; attachment chỉ lưu private storage key, signed URL chỉ được sinh khi trả HTTP; integration event không chứa text, attachment hoặc signed URL.
- Idempotency/concurrency: `clientMessageId` UUID là bắt buộc và unique theo conversation/sender; integration test chứng minh hai request direct đồng thời chỉ tạo một message/outbox; E2E chứng minh retry trả cùng identity.
- Bằng chứng quality gate: `npm run typecheck` (0), `npm run build` (0), `npm test -- --runInBand` (53 suites/237 tests), `npm run test:integration -- --runInBand` (4 suites/27 tests), `npm run test:e2e -- --runInBand` (8 suites/71 tests); integration và E2E được chạy lại lần hai liên tiếp với cùng kết quả xanh. ESLint trên toàn bộ TypeScript thay đổi và grep `TODO|FIXME|not implemented|skip|xit|it.skip|only(` trong phạm vi thay đổi đều sạch.
- Tài liệu/contract: `docs/chat/chat_api.md`, DBML, nghiệp vụ, backlog, test plan, delivery note và realtime/outbox contract đã đồng bộ. Không mở rộng sang generic group chat, edit/delete, retention hoặc antivirus/quarantine.

**Đầu vào cần có**

- Bước 0 cho BE-06/08/13; Bước 3B cho displayed recommendation run và viewer privacy.
- BE-11 và phần BE-20 canonical place có thể bắt đầu trước BE-23 nếu dùng contract fake.

**Đầu ra/deliverable**

- Vote/finalize APIs và events; chat API/Socket event; history query; favorite APIs.
- Migration/DBML nếu schema hiện tại chưa đủ; tests cho authorization/concurrency/idempotency.

**Phụ thuộc và song song**

- BE-10 sau BE-06/08/32; BE-12 sau BE-08/10; BE-11 sau BE-06/08; BE-20 sau BE-08/13.
- BE-11 và BE-20 làm song song với BE-10; BE-12 bắt đầu sau finalize contract.

**Độ phức tạp: L.** Bốn vertical slice, có concurrency, Socket/outbox và privacy history.

**Exit gate**

Điều kiện bắt buộc:

- [x] Concurrent first vote/change vote không tạo hơn một active vote cho member/meetup. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts` chạy hai vote thực sự đồng thời (`Promise.all`) trên PostgreSQL và đếm đúng một row; full integration 4 suites/30 tests, exit 0 (2 lượt, 13/11/2026).
- [x] Candidate ngoài displayed run, run stale, non-member, quá deadline hoặc actor không có quyền finalize bị từ chối bằng nhóm status/error phù hợp. Bằng chứng: cùng integration test gọi use case/repository thật và xác nhận `INVALID_INPUT`, `RECOMMENDATION_STALE_CONTEXT`, `MEETUP_VOTING_CLOSED`, `MEETUP_NOT_FOUND`; E2E 8 suites/72 tests, exit 0 (2 lượt).
- [x] Vote không thay đổi rank trong cùng run; event có `runId` và phát sau commit. Bằng chứng: `cast-meetup-vote.use-case.ts`, `finalize-meetup.use-case.ts`, `typeorm-meetup-voting-unit-of-work.ts`, `meetup-outbox.ts`; integration test đọc persisted candidate rank và outbox `VoteUpdated.v1`/`MeetupFinalized.v1` trong transaction thật.
- [x] Sau finalize, hai participant đọc cùng `runId` thấy cùng ETA/selected candidate nhưng chỉ thấy viewer feature của chính mình; không phát sinh run/feature row mới. Bằng chứng: `test/recommendation-runs.e2e-spec.ts` — `keeps the same persisted viewer-aware result...`; PostgreSQL + Redis + HTTP boundary, 15/15 test file pass và full E2E 8 suites/72 tests pass hai lượt.
- [x] Non-member không join/send chat; persisted message và emitted event có cùng identity/version. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts`, `test/chat-favorites-admin.e2e-spec.ts`; migration trigger `trg_chat_sender_can_send`, unique `uq_chat_messages_sender_client`, outbox reference-only; integration 30/30 và E2E 72/72.
- [x] History/favorite response không chứa member coordinates hoặc route history; duplicate favorite không tạo row thứ hai. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts` (history projection/privacy và concurrent favorite), `test/chat-favorites-admin.e2e-spec.ts`; PostgreSQL thực, integration 30/30.
- [x] Lint/unit/integration/E2E/build pass; migration cycle pass nếu có. Bằng chứng: `npm run typecheck` exit 0; `npm run build` exit 0; `npm run lint` exit 0; `npm test -- --runInBand` 53 suites/237 tests exit 0; `npm run test:integration -- --runInBand` 4 suites/30 tests exit 0 hai lượt; `npx jest --config ./test/jest-e2e.json --runInBand --verbose` 8 suites/72 tests exit 0 hai lượt; PostgreSQL `migration:run → inspect → migration:revert → migration:run` exit 0.
- [x] Chat attachments: tối đa 5 tệp/message, 10 MiB/tệp, 25 MiB tổng; chỉ nhận ảnh, PDF, Office, văn bản và archive allow-list sau kiểm tra chữ ký file. Chat 1–1 yêu cầu bạn bè accepted để gửi; unfriend/block ngăn gửi mới nhưng conversation cũ vẫn chỉ đọc. Antivirus/quarantine, edit/delete và retention không thuộc phiên bản này. Bằng chứng: `test/chat-favorites-admin.integration-spec.ts`, `test/chat-favorites-admin.e2e-spec.ts`, `docs/chat/chat_api.md`; full integration/E2E hai lượt xanh.

Cách kiểm chứng: E2E với hai member và một outsider; test đồng thời vote/favorite; đọc outbox; scan response/log không có coordinates; chạy bộ lệnh chuẩn.

Tiêu chí không đạt: vote candidate không được hiển thị; same-run rerank; chat outsider lọt; history lộ GPS/routes; event phát trước transaction commit.

Người xác nhận: Dev Backend 1; Dev Backend 2 review Socket/outbox và `runId` linkage.

**Files và bằng chứng hoàn tất (13/11/2026).** `test/chat-favorites-admin.integration-spec.ts`, `test/chat-favorites-admin.e2e-spec.ts`, `test/recommendation-runs.e2e-spec.ts`, `src/bounded-contexts/meetups/application/use-cases/cast-meetup-vote.use-case.ts`, `src/bounded-contexts/meetups/application/use-cases/finalize-meetup.use-case.ts`, `src/bounded-contexts/chat/`, `src/infrastructure/database/migrations/1792200000000-unify-chat-conversations.ts`, `docs/06_database_schema.dbml`, `docs/chat/chat_api.md`, `docs/outbox_event/realtime_event_contracts.md`, `docs/MeetUp_Product_Backlog_Function_Points.xlsx`.

**[Giả định].** `Bổ sung BE-11A/B/C` trong workbook là nhãn phạm vi bổ sung của BE-11, không phải mã BE chính thức và có 0 điểm để không làm thay đổi tổng Function Point đã chốt. Không làm generic group chat, antivirus/quarantine, edit/delete hay retention trong Bước 4.

**Bàn giao Bước 5.** Final selection giữ liên kết bất biến `runId` + canonical candidate key; outbox chat/vote chỉ mang reference. Bước 5/BE-21 sở hữu observability, replay/checksum và redacted structured log; không được sửa timeline vote, projection viewer-aware hoặc contract chat đã khóa nếu không có quyết định mới.

### 5.9. Bước 4A — Link mời meetup và QR kết bạn hybrid

**Trạng thái: ✅ Hoàn tất ngày 03/11/2026.**

**Mục tiêu.** Cho phép chia sẻ meetup qua link có hạn/revoke và kết bạn bằng QR hồ sơ ổn định hoặc QR tạm thời, nhưng mọi hành vi cuối vẫn đi qua membership/friendship rule hiện có. [Nguồn: workbook — BE-33, BE-34; Doc 02 — Mục 3.5, BR-25–BR-26, UC-16–UC-17; handoff — Mục 10–11]

**Function thuộc bước**

| ID    | Function                              | Owner         |
| ----- | ------------------------------------- | ------------- |
| BE-33 | Liên kết mời meetup có hạn và thu hồi | Dev Backend 1 |
| BE-34 | QR kết bạn hybrid                     | Dev Backend 1 |

**Checklist triển khai**

- [x] BE-33 thêm `meetup_invite_links`: opaque token entropy cao, chỉ lưu hash; `expiresAt`, `revokedAt`, `useCount`, creator/audit; unique/index/check/FK rõ trong DBML/entity/migration. Không lưu raw token. Một link active dùng cho nhiều actor; `useCount` chỉ tăng khi actor lần đầu accepted qua link. Bằng chứng: `test/invite-links-friend-qr.integration-spec.ts`. [Nguồn: Doc 02 — BR-25; handoff — Mục 10]
- [x] Implement create/preview/accept/revoke/rotate. Rotate chính là create với `revokePrevious=true`: transaction revoke mọi link active của meetup rồi tạo link mới. Chỉ organizer tạo/thu hồi; `expiresAt <= invitationDeadlineAt`; preview tối thiểu; accept yêu cầu JWT, idempotent và khóa/check state/deadline trong transaction. Lời mời trực tiếp hiện có vẫn hoạt động. Bằng chứng: HTTP E2E và PostgreSQL concurrency integration. [Nguồn: Doc 02 — UC-16]
- [x] Phát `MeetupInviteLinkAccepted.v1` qua outbox sau commit, không chứa raw token/hash/URL. Rate limit và redaction bao phủ token sai, expired, revoked và enumeration. Bằng chứng: outbox payload/hash-only assertion trong integration test. [Nguồn: realtime contract; handoff — Mục 10]
- [x] BE-34 thêm `user_accounts.public_handle` nullable/unique có thể disable/rotate; không tạo bảng profile/QR riêng. QR hồ sơ chỉ resolve `{ publicHandle, displayName, avatarUrl, friendship }`, không trả internal ID; scan gửi `recipientPublicHandle` vào friend-request controller, controller resolve rồi gọi use case hiện có. Bằng chứng: stable-handle integration và HTTP E2E. [Nguồn: Doc 02 — BR-26; `docs/friends/friends_api.md`]
- [x] QR tạm thời tạo session/token trong Redis TTL, có revoke và rate limit; Redis key/value dùng token HMAC/hash, không raw token; không tạo bảng PostgreSQL cho session hoặc lưu bitmap QR. Resolve yêu cầu JWT; friend-request controller nhận `qrSessionToken`, resolve rồi gọi cùng service tạo friendship. Bằng chứng: Redis DB 15 integration test kiểm tra TTL, revoke, key/value và rate limit. [Nguồn: Doc 02 — Mục 3.5, UC-17]
- [x] Cả hai QR áp dụng self/duplicate/pending/accepted/blocked rule, không trả email/số điện thoại/coordinates/internal auth data. Bằng chứng: `SendFriendRequestUseCase` dùng chung và E2E selector/privacy regression. [Nguồn: BE-03 contract]

**Đầu vào cần có**

- Bước 0 đã kiểm chứng BE-01/03/08, Redis/outbox nền tảng.
- HTTPS universal/app-link domain, QR-session TTL và rate limits đều do deployment cung cấp qua env. Contract test inject config test; không hard-code production host hoặc numeric production default. Tên env chuẩn: `PUBLIC_APP_BASE_URL`, `FRIEND_QR_SESSION_TTL_SECONDS`, `MEETUP_INVITE_RATE_LIMIT`, `FRIEND_QR_RATE_LIMIT`.

**Đầu ra/deliverable**

- Migration/DBML/entity/repository/service/controller/DTO cho invite link và public handle.
- Redis QR-session adapter, rate limiting/redaction, OpenAPI/event contract và deep-link payload.
- Integration/E2E thật cho DB/Redis, expiry/revoke/concurrency/idempotency và privacy.

**Phụ thuộc và song song**

- BE-33 phụ thuộc BE-01/08; BE-34 phụ thuộc BE-01/03. Hai vertical slice độc lập với recommendation và có thể chạy song song với Bước 3A/3B/4.

**Độ phức tạp: L.** Gồm secret lifecycle, DB + Redis, deep link, membership/friendship concurrency và abuse controls.

**Exit gate**

Điều kiện bắt buộc:

- [x] Database/log/outbox không chứa raw meetup invite token; đúng token accept được, token sai/expired/revoked/meetup locked bị từ chối và không tạo participant. Nhiều actor khác nhau accept cùng active link được; retry/cùng actor không tăng `useCount` hoặc phát event mới. Kiểm chứng: `npm run test:integration`, 22/22 test pass.
- [x] Hai accept đồng thời cùng actor không tạo duplicate membership/use side effect; revoke/accept race có kết quả transaction rõ và event chỉ phát sau commit. Kiểm chứng: PostgreSQL pessimistic-lock race test pass.
- [x] Preview link không lộ participant list, location, preference; direct invite cũ vẫn pass regression. Kiểm chứng: Supertest privacy assertion và full regression suite.
- [x] QR stable resolve/rotate/disable đúng; handle cũ không resolve sau rotate; preview/request không trả/nhận internal user ID; scan không tự tạo friendship. Kiểm chứng: PostgreSQL integration + Supertest.
- [x] QR temporary hết TTL/revoke không resolve; Redis không còn key sau expiry; Redis không dùng raw token làm key/value; không có QR-session row hoặc bitmap trong PostgreSQL. Kiểm chứng: Redis integration trên DB test cô lập.
- [x] Self/duplicate/pending/accepted/blocked/rate-limit cùng kết quả qua search/direct/QR; response không có email, phone, coordinates hoặc access token. Kiểm chứng: cùng `SendFriendRequestUseCase`, HTTP error/privacy tests và Redis limiter test.
- [x] Migration up/down/up, Redis integration, lint/unit/integration/E2E/build pass; concurrency/expiry tests chạy lặp hai lần xanh. Kiểm chứng ngày 03/11/2026: `npm run typecheck`, ESLint, `npm test -- --runInBand`, `npm run test:integration`, `npm run test:e2e -- --runInBand`, `npm run build` đều exit 0; integration/E2E lặp hai lần xanh.

**File tạo/sửa chính:** các use case đơn nhiệm `get/rotate/disable-public-handle`, `preview/resolve/revoke-friend-qr-session`; DI/controller tương ứng; `test/invite-links-friend-qr.integration-spec.ts`; `test/invite-links-friend-qr.e2e-spec.ts`; plan và API handoff.

**[Giả định]:** raw token chỉ được xuất hiện trong response create/URL do client giữ; session QR tạm dùng SHA-256 vì token có 256-bit entropy. Test dùng PostgreSQL/Redis container cô lập và cấu hình inject, không đặt default production.

**Bàn giao Bước 5:** BE-33/BE-34 đã đóng gate. Bước 5 không được dựa vào raw invite/QR token; observability chỉ dùng `inviteLinkId`, `sessionId` hoặc identity đã hash. Cleanup dài hạn của invite/recommendation snapshot vẫn thực hiện theo retention policy của Bước 5.

Cách kiểm chứng: PostgreSQL migration + DB query hash-only; Redis TTL inspection; Supertest với organizer/member/outsider; parallel accept/request; log/outbox grep raw token; full quality gate.

Tiêu chí không đạt: raw token được persist/log; link accept bỏ qua meetup state; QR scan auto-friend; tạo bảng cho ephemeral QR không có lý do; duplicate membership/friendship; public preview lộ PII.

Người xác nhận: Dev Backend 1; Dev Backend 2 review Redis/outbox/security; mobile review universal/app-link contract.

### 5.10. Bước 5 — Impression, feedback, observability và replay

**Mục tiêu.** Tạo dữ liệu có thể audit/replay, quan sát pipeline và quản lý vòng đời snapshot recommendation mà không chạy lại provider, tạo orphan record hoặc lộ dữ liệu nhạy cảm. [Nguồn: workbook — BE-24, BE-21; Doc 12 — Mục 9, 12.3–12.4, 14; Q6, Q13]

**Trạng thái thực tế (13/11/2026): ✅ Hoàn tất.** Q13 đã được phê duyệt: FAILED 7 ngày, completed-unused 30 ngày, shown/voted/selected 180 ngày; holds `replay/evaluation/export/legal_hold`; xóa cascade, không archive/anonymize; 03:30 Asia/Ho_Chi_Minh, batch 100, exponential retry tối đa 3; approver Product Owner + Security/Privacy. Theo quyết định mới, không yêu cầu dry-run staging 7 ngày hoặc xác nhận Tech Lead để đóng gate; cleanup vẫn opt-in qua `RECOMMENDATION_RETENTION_ENABLED=true`. Evidence cuối: unit 55 suites/241 tests; integration PostgreSQL+Redis 4 suites/32 tests, hai lượt; E2E PostgreSQL+Redis 8 suites/72 tests, hai lượt; migration up/down/up; typecheck/build/lint/diff-check pass.

**Function thuộc bước**

| ID    | Function                               | Owner         |
| ----- | -------------------------------------- | ------------- |
| BE-24 | Impression và feedback linkage         | Dev Backend 2 |
| BE-21 | Observability và replay recommendation | Dev Backend 2 |

**Checklist triển khai**

- [x] BE-24 ghi `RecommendationShown`, vote/change, selection, navigation và favorite linkage bằng unique `eventId`; same ID/different payload bị từ chối — feedback ledger + PostgreSQL integration/E2E.
- [x] Candidate gắn event phải thuộc run; impression/vote phải thuộc list đã hiển thị cho participant; `not shown` là unknown — `typeorm-recommendation-feedback-ledger.ts`, integration test.
- [x] Feedback collection retry bằng eventId và không chạy lại recommendation — `recommendations.integration-spec.ts`.
- [x] BE-21 xuất metric latency/error/cost/coverage theo stage/provider/version; structured log redacted — observability service spec.
- [x] Replay dùng candidate/feature/config/seed snapshot đã lưu, không gọi provider; so full rank và explanation facts — `replay-recommendation-run.use-case.ts`.
- [x] Metric bổ sung gồm opening unknown, stale context, traffic fallback/delta, weather và closing-soon — observability service.
- [x] Retention job đọc policy versioned, schedule/batch root cascade — retention worker/adapter, migration and PostgreSQL integration.
- [x] Policy phân loại FAILED/completed-used/unused/hold và protects hold rows — retention adapter integration.
- [x] Cleanup bounded, dry-run capable, retry/concurrency-safe with redacted audit — worker, `FOR UPDATE SKIP LOCKED`, integration.
- [x] Readiness phản ánh PostgreSQL, Redis và outbox worker không lộ secret — `health.controller.ts` + unit spec.

**Đầu vào cần có**

- BE-10, BE-20, Bước 3 và linkage vote/selection của Bước 4; versioned event contract.
- Retention/export/privacy policy đã được Product và Security/Privacy phê duyệt, gồm TTL theo từng loại run, protected/hold rules, lịch chạy, batch size, archive/anonymization (nếu có) và người chịu trách nhiệm. Khi Q13 chưa được phê duyệt, job chỉ được test bằng fixture policy và phải **disabled by default** ở production; không tự đặt số ngày.

**Đầu ra/deliverable**

- Feedback tables/consumer/API; metric/log instrumentation; replay command/use case; runbook và privacy test.
- Versioned retention-policy contract/config; scheduled cleanup job; dry-run command; audit/metrics/alert hook; integration, failure-recovery và concurrency tests trên PostgreSQL thật.

**Phụ thuộc và song song**

- BE-24 sau BE-10/20/32. BE-21 sau toàn bộ BE-14–17, BE-22–24 và BE-28–32.
- Cleanup sau schema snapshot của Bước 3 và vote/selection linkage của Bước 4. Có thể implement/test bằng fixture policy, nhưng chỉ được bật production sau khi Q13 được phê duyệt.
- Instrumentation skeleton có thể thêm song song từ Bước 1; exit gate chỉ đạt khi full flow có metric.

**Độ phức tạp: L.** Cross-cutting event linkage, idempotency, privacy, metrics và deterministic replay.

**Exit gate**

Điều kiện bắt buộc:

- [x] Retry cùng feedback event không tăng row/count; same eventId khác payload bị reject — `test/recommendations.integration-spec.ts` (PostgreSQL).
- [x] Event candidate/run/participant không hợp lệ bị reject; candidate chưa shown không bị gán negative — feedback ledger integration.
- [x] Metric/log redaction không chứa token, exact coordinates, AI payload hay request body — `recommendation-observability.service.spec.ts`.
- [x] Replay completed run reranks full snapshot without provider calls — `replay-recommendation-run.use-case.ts` and unit suite.
- [x] Metric catalog có success, coverage, latency, explanation, replay, stale/unauthorized và element accounting — observability service.
- [x] Catalog có opening/stale/traffic/weather/closing-soon; replay is snapshot-only — observability/replay implementation.
- [x] PostgreSQL fixture verifies expired versus held root deletion and root-cascade behaviour — `test/recommendations.integration-spec.ts`.
- [x] Cleanup dry-run and two concurrent workers are covered on PostgreSQL with `SKIP LOCKED` — retention integration.
- [x] Dry-run reports audit counters without deletion; root cleanup is bounded by policy batch — retention integration/worker.
- [x] Lint/unit/integration/E2E/build and migration cycle pass — unit 55/241; integration 4/32 twice; E2E 8/72 twice; migration up/down/up.
- [x] Alert thresholds are now approved: failed > 0, duration > 10 minutes, three-day backlog growth, abnormal deletion >150% seven-day average or >1,000/batch — `recommendation_retention_runbook.md`.

Cách kiểm chứng: integration test duplicate/out-of-order events; replay test với network adapter fail-fast; log capture/redaction assertions; metrics scrape/assert; chạy retention integration test trên PostgreSQL thật với fixed clock, dry-run, cascade/orphan query, concurrent workers và injected failure; chạy bộ lệnh chuẩn.

Tiêu chí không đạt: replay gọi provider; duplicate feedback; log lộ sensitive data; metric không tách version/provider; feedback failure kích hoạt rerun; hard-code TTL chưa phê duyệt; xóa run protected/đã chọn/cần evaluation; còn orphan; unbounded delete/transaction dài; cleanup audit chứa coordinates hoặc raw member feature.

Người xác nhận: Dev Backend 2; Dev Backend 1 review linkage từ Vote/Favorite.

### 5.11. Bước 6 — Planned features độc lập: nearby, admin và AI explanation

**Mục tiêu.** Hoàn tất ba Planned function có thể phát triển tương đối độc lập sau contract nền tảng. [Nguồn: workbook — BE-18, BE-19, BE-27]

**Trạng thái: ✅ Hoàn tất 15/11/2026.** BE-27 đã được Product chọn trong release scope; adapter Gemini vẫn disabled-by-default và mọi kiểm chứng dùng boundary fake/HTTP, không cần API key production.

**Function thuộc bước**

| ID    | Function                          | Owner         |
| ----- | --------------------------------- | ------------- |
| BE-18 | Phát hiện bạn ở gần               | Dev Backend 2 |
| BE-19 | Quản trị tài khoản                | Dev Backend 1 |
| BE-27 | AI explanation mở rộng (tùy chọn) | Dev Backend 2 |

**Checklist triển khai**

- [x] BE-18 chỉ xử lý khi hai user là accepted friends, cả hai opt-in, latest location hợp lệ và privacy cho phép; không phát tọa độ/địa chỉ người kia. [Bằng chứng: `nearby-detector.ts`; `test/step6.integration-spec.ts`; `test/step6.e2e-spec.ts`]
- [x] Chuẩn hóa pair key và dùng Redis cooldown 2 giờ; concurrent request không gửi hơn một notification cho cùng pair. [Bằng chứng: `redis-nearby-pair-state.ts` Lua atomic claim; 8 trigger song song trong `step6.e2e-spec.ts`]
- [x] BE-19 khóa/mở khóa account và ghi security audit không có exact coordinates/token; locked account không đăng nhập. [Bằng chứng: `chat-favorites-admin.integration-spec.ts`, `chat-favorites-admin.e2e-spec.ts`]
- [x] BE-27 nhận only aggregate facts từ BE-23, redaction trước provider, validate schema/length/timeout và dùng deterministic rule fallback. [Bằng chứng: `ai-explanation.service.ts`, `gemini-ai-explanation.adapter.ts` và các spec tương ứng; cache Redis canonical]
- [x] AI không thay score/rank và không tạo claim ngoài feature snapshot. [Bằng chứng: `get-ai-explanations.use-case.ts`; regression `recommendation-runs.e2e-spec.ts`]

**Đầu vào cần có**

- BE-18: BE-04/05/07 và friendship contract BE-03.
- BE-19: BE-01 và admin authorization.
- BE-27: BE-23; chỉ bắt đầu khi capacity/release scope cho phép theo Mục 7.1, Q7.

**Đầu ra/deliverable**

- Nearby detector/cooldown/notification tests.
- Admin lock/unlock APIs và audit tests.
- Nếu release scope chọn triển khai BE-27: AI port/adapter, schema validator, cache/fallback và redaction tests.

**Phụ thuộc và song song**

- Cả ba nhánh có thể làm song song sau dependency riêng; BE-27 không chặn Core result API.

**Độ phức tạp: M.** Ba slice tách biệt; BE-18 có privacy/concurrency, BE-27 có external provider/fallback.

**Exit gate**

Điều kiện bắt buộc:

- [x] BE-18: một phía opt-in, non-friend, stale location hoặc privacy deny đều không gửi; cùng pair trong 2 giờ tối đa một notification; payload không có coordinates/address. [Bằng chứng: `step6.e2e-spec.ts`; `step6.integration-spec.ts`]
- [x] BE-19: actor không có quyền bị từ chối; lock/unlock đổi trạng thái đúng; mỗi thay đổi có audit actor/action/subject/timestamp; locked login bị chặn. [Bằng chứng: `chat-favorites-admin.*-spec.ts`]
- [x] BE-27 nếu được duyệt: timeout/invalid JSON/invalid schema đều dùng rule fallback; AI output không đổi ranking; redaction test chứng minh không gửi coordinate, GPS history, token hoặc tên thật không cần thiết. [Bằng chứng: AI unit specs, `recommendation-runs.e2e-spec.ts`]
- [x] Lint/unit/integration/E2E/build pass; migration cycle pass nếu có. [Bằng chứng 15/11/2026: typecheck/build/lint exit 0; unit 59 suite/262 test; integration hai lượt 5 suite/37 test; E2E hai lượt 9 suite/73 test; `migration:run → psql inspect → migration:revert → migration:run` exit 0]
- [x] Role admin canonical là `user_accounts.role`; BE-27 dùng Gemini `gemini-2.5-flash-lite`, timeout 5 giây, một retry exponential, Redis cache 24 giờ và disabled-by-default. [Quyết định đã chốt 15/11/2026]

Cách kiểm chứng: E2E/privacy/concurrency cho nearby; admin auth/audit E2E; fake AI provider cho timeout/schema/redaction; chạy bộ lệnh chuẩn.

Tiêu chí không đạt: notification lộ location; cooldown race gửi trùng; admin action thiếu audit; AI đổi rank hoặc fail mà không fallback; BE-27 bị bật production khi không nằm trong release scope.

Người xác nhận: owner theo sheet; backend còn lại review integration contract. Security/privacy reviewer nếu team có vai trò này; tài liệu hiện tại chưa nêu tên cụ thể.

**Files chính tạo/sửa.** `src/bounded-contexts/nearby/**`; `publish-location.use-case.ts`; `friendship-reader.ts`; notification/outbox contract và dispatcher; AI explanation port/service/use case/Gemini/Redis adapters; controller/module/config; Step-6 integration/E2E/unit specs; DBML, API/notification/realtime/test-plan/delivery docs và workbook.

**[Giả định/độ lệch đã chốt.]** Nearby pair state, cooldown và AI cache là Redis canonical, nên không thêm migration/table mới; DBML đã bỏ các bảng AI/nearby giả định để khớp implementation. `NEARBY_RADIUS_METERS=3000` là default (100..50000), freshness 5 phút, cooldown 2 giờ. Gemini adapter chỉ được bật bởi `AI_EXPLANATION_ENABLED=true` sau khi deployment có credential hợp lệ; `AI_EXPLANATION_PROMPT_VERSION=v1` chọn template source đã review.

**Handoff Bước 7.** Dùng feedback/impression và snapshot persisted của Bước 5 làm nguồn dataset; không dùng AI explanation hay nearby state làm label. Giữ `fair-pareto-v1` là baseline deterministic, time split và redaction theo Doc 12.

### 5.12. Bước 7 — Offline dataset và evaluation

**Trạng thái thực tế (16/11/2026): 🟡 Core implementation hoàn tất bằng fixture; chưa có beta dataset/approval promotion.** Dataset builder NDJSON, versioned label policy, deterministic manifest, time-split validation, snapshot-only baseline evaluator và privacy unit coverage đã được thêm. Command yêu cầu explicit output/window/salt và chỉ đọc database; report chưa là căn cứ LTR/A/B/production vì Q8 vẫn chưa có threshold được duyệt. Xem `docs/recommendation_offline_evaluation.md`.

**Mục tiêu.** Tạo dataset tái lập và báo cáo so sánh strategy mà không leakage và không gọi provider lại. [Nguồn: workbook — BE-25; Doc 12 — Mục 9.3, 10, 14]

**Function thuộc bước**

| ID    | Function                      | Owner         |
| ----- | ----------------------------- | ------------- |
| BE-25 | Offline dataset và evaluation | Dev Backend 2 |

**Checklist triển khai**

- [ ] Join feature snapshot tại recommendation time với impression/feedback theo `runId`, eventId và canonical key; pseudonymize participant ID. [Nguồn: Doc 12 — Mục 10.2, 12.3]
- [ ] Tạo label versioned: selected=3, voted=2, favorite/navigation=1, shown-no-action=0, not-shown=unknown; giữ raw event counts để phân tích. [Nguồn: Doc 12 — Mục 9.3]
- [ ] Split train/validation/test theo thời gian; không dùng vote/selection của cùng run làm input feature. [Nguồn: workbook — BE-25; Doc 12 — Mục 10.2, 10.4]
- [ ] Replay `min-sum`, `min-max`, `fair-pareto-v1` trên cùng snapshot/version/seed. [Nguồn: workbook — BE-25; Doc 12 — Mục 10.1]
- [ ] Báo utility/fairness, ETA, HitRate@K, NDCG@K trên cùng impressed set, coverage và system/cost metrics; breakdown theo group size/category. [Nguồn: workbook — BE-25; Doc 12 — Mục 14]
- [ ] Run có `R=0` hoặc denominator 0 báo `N/A`; NDCG loại run có `IDCG=0` và báo evaluable coverage. [Nguồn: Doc 12 — Mục 14.3]

**Đầu vào cần có**

- BE-21, BE-23, BE-24 đạt; retention/export policy được duyệt.

**Đầu ra/deliverable**

- Dataset builder, immutable dataset manifest/schema/label version.
- Offline evaluator và report theo time split, group size, category, algorithm/config version.
- Data quality/leakage/privacy checks.

**Phụ thuộc và song song**

- Chỉ bắt đầu dữ liệu thật sau Bước 5. Metric implementation có thể viết sớm bằng fixture tổng hợp.

**Độ phức tạp: L.** Có temporal join, exposure bias, metric semantics và privacy export.

**Exit gate**

Điều kiện bắt buộc:

- [ ] Cùng manifest/version tạo cùng row count, labels và baseline ranking.
- [ ] Test leakage chứng minh post-recommendation fields không nằm trong feature vector của cùng run.
- [ ] `not shown` không bị encode thành 0; NDCG chỉ dùng impressed set; `IDCG=0` xử lý đúng.
- [ ] Train/validation/test time windows không overlap và không có future record trong train.
- [ ] Export không có exact coordinates, token hoặc direct participant ID.
- [ ] Report có đủ ba baseline và breakdown group/category; unit/integration/build pass.
- [ ] **[Thiếu tiêu chí trong nguồn]** Chưa có minimum run count, retention period, accepted metric delta hoặc fixed evaluation window. Report được tạo nhưng không được dùng để promote cho đến khi các ngưỡng được duyệt.

Cách kiểm chứng: fixture có impressed/not-shown/selected cases; deterministic rerun checksum; schema scan; time-boundary tests; chạy `npm test` và `npm run build` cùng command riêng của evaluator nếu được thêm và tài liệu hóa.

Tiêu chí không đạt: leakage; random split; provider call trong replay; unknown bị coi negative; report chỉ có average tổng thể; dataset chứa dữ liệu nhạy cảm.

Người xác nhận: Dev Backend 2; Product/Tech Lead phải duyệt label version và promotion metrics. Tên vai trò cụ thể chưa có trong docs.

### 5.13. Bước 8 — Learning-to-rank và model lifecycle

**Mục tiêu.** Huấn luyện và đánh giá LTR ở shadow, chỉ promote khi fairness contract và guardrail được phê duyệt; baseline luôn là fallback. [Nguồn: workbook — BE-26; Doc 12 — Mục 10.3–10.5]

**Function thuộc bước**

| ID    | Function                            | Owner         |
| ----- | ----------------------------------- | ------------- |
| BE-26 | Learning-to-rank và model lifecycle | Dev Backend 2 |

**Checklist triển khai**

- [ ] Một `recommendationRunId` là một query group; không trộn candidate giữa meetup. [Nguồn: Doc 12 — Mục 10.2]
- [ ] Model input chỉ dùng versioned group/candidate features có tại recommendation time; model tạo group relevance score, không ghi đè `T/P/Q/U`. [Nguồn: Doc 12 — Mục 10.2–10.3]
- [ ] Registry lưu dataset window, feature/label schema, hyperparameters, offline metrics, commit SHA, checksum, approver và state. [Nguồn: Doc 12 — Mục 10.5]
- [ ] Lifecycle: `candidate -> shadow -> A/B test -> production -> retired`; A/B chia theo meetup. [Nguồn: workbook — BE-26; Doc 12 — Mục 10.1, 10.5]
- [ ] Giữ `fair-pareto-v1` fallback; model load/schema/non-finite score lỗi ghi `LTR_FALLBACK_TO_BASELINE` và lưu requested/actual strategy. [Nguồn: Doc 12 — Mục 10.3]
- [ ] Không promote raw LTR score cho đến khi `ltrRankingStrategyVersion` định nghĩa normalization, fairness constraint, tie-breaker và fallback. [Nguồn: workbook — BE-26; Doc 12 — Mục 10.3]

**Đầu vào cần có**

- BE-21, BE-24, BE-25 đạt; qua train gate tại Mục 7.2. Chưa được A/B hoặc production nếu promotion criteria/công thức fairness còn mở.

**Đầu ra/deliverable**

- Trainer pipeline, model registry, shadow runner, report và fallback integration.
- Model card/metadata cho mỗi version; A/B contract chỉ sau approval.

**Phụ thuộc và song song**

- Là bước cuối theo dependency. Trainer/registry có thể làm song song sau khi dataset schema ổn định.

**Độ phức tạp: L.** Có ML lifecycle, version compatibility, fairness guardrail, shadow/A-B và rollback/fallback.

**Exit gate**

Điều kiện bắt buộc:

- [ ] Dataset/query grouping đúng run; feature schema checksum khớp model.
- [ ] Shadow result không ảnh hưởng response production hoặc vote flow.
- [ ] Model load fail, schema mismatch và NaN score đều rơi về đúng full ranking `fair-pareto-v1`, có warning/metric/version audit.
- [ ] Registry không cho state transition bỏ qua shadow; production artifact có checksum và approver.
- [ ] Offline report so với cả ba baseline và kiểm tra privacy/fairness/system guardrail.
- [ ] Lint/unit/integration/build pass; replay production/fallback deterministic.
- [ ] **[Thiếu tiêu chí trong nguồn]** Không được chuyển sang A/B/production khi chưa có minimum dataset size, fairness formula, acceptable regression, A/B sample/stop rule và owner phê duyệt.

Cách kiểm chứng: train bằng fixture nhỏ; registry transition tests; shadow isolation E2E; fault injection model artifact; replay/fallback comparison; chạy bộ lệnh chuẩn và trainer/evaluator command đã tài liệu hóa.

Tiêu chí không đạt: model dùng feedback cùng run làm feature; raw score bypass fairness; shadow thay response; fallback khác baseline snapshot; promotion thiếu threshold/approver.

Người xác nhận: Dev Backend 2; Product/Tech Lead duyệt promotion. Docs chưa chỉ định cá nhân cụ thể.

## 6. Bảng đối chiếu function → bước

| ID    | Function trong sheet                             | Trạng thái sheet       | Owner         | Bước    | Kết quả dự kiến                                                |
| ----- | ------------------------------------------------ | ---------------------- | ------------- | ------- | -------------------------------------------------------------- |
| BE-01 | Xác thực và phiên đăng nhập                      | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified                                              |
| BE-02 | Hồ sơ và sở thích profile                        | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified                                              |
| BE-03 | Kết bạn                                          | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified                                              |
| BE-04 | Quyền riêng tư vị trí                            | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified                                              |
| BE-05 | Nhận và lưu vị trí realtime                      | Đã thực hiện           | Dev Backend 2 | Bước 0  | Baseline verified                                              |
| BE-06 | Nền tảng Socket và presence                      | Đã thực hiện           | Dev Backend 2 | Bước 0  | Baseline verified                                              |
| BE-07 | Thiết bị và nền tảng FCM                         | Đã thực hiện           | Dev Backend 2 | Bước 0  | Baseline verified                                              |
| BE-08 | Vòng đời Meetup và thành viên                    | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified; không gồm recommendationMode                |
| BE-09 | Sở thích tạm thời meetup                         | Đã thực hiện           | Dev Backend 1 | Bước 0  | Baseline verified                                              |
| BE-10 | Vote và chốt địa điểm sau recommendation         | ✅ Hoàn tất 13/11/2026 | Dev Backend 1 | Bước 4  | Vote/finalize linked run; concurrent vote/outbox evidence      |
| BE-11 | Chat trong meetup                                | ✅ Hoàn tất 13/11/2026 | Dev Backend 1 | Bước 4  | Unified meetup/direct persistence, attachment, PostgreSQL-enforced send and HTTP/realtime tests |
| BE-12 | Lịch sử meetup                                   | ✅ Hoàn tất 13/11/2026 | Dev Backend 1 | Bước 4  | Finished meetups + selected place snapshot; offset/limit; no GPS/route history                                           |
| BE-13 | Lấy địa điểm ứng viên (candidate-only)           | Đã thực hiện           | Dev Backend 2 | Bước 0  | Baseline verified; internal input for engine                   |
| BE-14 | Khởi tạo recommendation run và context           | Đã thực hiện           | Dev Backend 2 | Bước 1  | Validated/idempotent run context                               |
| BE-15 | Candidate pipeline và constraint                 | Đã thực hiện           | Dev Backend 2 | Bước 1  | Eligible deduplicated candidates                               |
| BE-16 | Route Matrix và route validation                 | Đã thực hiện           | Dev Backend 2 | Bước 2  | Route-complete candidates                                      |
| BE-17 | Feature và member utility                        | Đã thực hiện           | Dev Backend 2 | Bước 2  | Versioned T/P/Q/U                                              |
| BE-18 | Phát hiện bạn ở gần                              | ✅ Hoàn tất 15/11/2026 | Dev Backend 2 | Bước 6  | Privacy-safe nearby notification + atomic Redis/outbox         |
| BE-19 | Quản trị tài khoản                               | Đã thực hiện           | Dev Backend 1 | Bước 6  | Lock/unlock, session revoke, redacted audit; HTTP/DB tests    |
| BE-20 | Địa điểm yêu thích                               | ✅ Hoàn tất 13/11/2026 | Dev Backend 1 | Bước 4  | Canonical 300-char add/remove; duplicate DB idempotency tests |
| BE-21 | Observability và replay recommendation           | Chưa thực hiện         | Dev Backend 2 | Bước 5  | Metrics/log/replay                                             |
| BE-22 | Group ranking và fairness                        | Đã thực hiện           | Dev Backend 2 | Bước 2  | Three deterministic strategies                                 |
| BE-23 | Explanation, persistence và API kết quả          | Đã thực hiện           | Dev Backend 2 | Bước 3  | Atomic full run + top-K API                                    |
| BE-24 | Impression và feedback linkage                   | Chưa thực hiện         | Dev Backend 2 | Bước 5  | Idempotent feedback trail                                      |
| BE-25 | Offline dataset và evaluation                    | Core bằng fixture; chờ beta/approval | Dev Backend 2 | Bước 7  | Time-split dataset + report                                    |
| BE-26 | Learning-to-rank và model lifecycle              | Chưa thực hiện         | Dev Backend 2 | Bước 8  | Shadow-first model lifecycle                                   |
| BE-27 | AI explanation mở rộng                           | ✅ Hoàn tất 15/11/2026 | Dev Backend 2 | Bước 6  | Gemini-safe aggregate explanation + fallback                   |
| BE-28 | Temporal context và opening tại scheduledAt      | Đã thực hiện           | Dev Backend 2 | Bước 2A | Temporal snapshot, opening status, ETA per-member, stale guard |
| BE-29 | Traffic-aware và travel mode theo thành viên     | Đã thực hiện 10/11/2026 | Dev Backend 2 | Bước 3A | Configurable traffic + mode-aware complete matrix              |
| BE-30 | Weather context và outdoor filtering             | Đã thực hiện 10/11/2026 | Dev Backend 2 | Bước 3A | Versioned weather policy before Routes                         |
| BE-31 | Cảnh báo sắp đóng cửa và soft ranking penalty    | Core đã thực hiện; exit gate replay còn mở | Dev Backend 2 | Bước 3B | Versioned closing risk lowers rank without filtering |
| BE-32 | Projection kết quả recommendation theo người xem | Core đã thực hiện; finalize/log gate còn mở | Dev Backend 2 | Bước 3B | All-member ETA, actor-only preference/utility |
| BE-33 | Liên kết mời meetup có hạn và thu hồi            | ✅ Hoàn tất 03/11/2026 | Dev Backend 1 | Bước 4A | Hash-only durable invite link lifecycle                        |
| BE-34 | QR kết bạn hybrid                                | ✅ Hoàn tất 03/11/2026 | Dev Backend 1 | Bước 4A | Stable public handle + Redis TTL QR session                    |

Đối chiếu: 34/34 function đã được xếp; không có function chưa xếp. [Nguồn: workbook — sheet `Chức năng BE`, BE-01 đến BE-34]

## 7. Quyết định đã chốt và câu hỏi còn mở

> Các quyết định dưới đây mô tả baseline và phạm vi nghiệm thu lịch sử. Mục 8 mở các extension có gate: Q14/Q16 tiếp tục áp dụng cho baseline; departure dự kiến chỉ được gửi trong experiment riêng sau gate. Q10 vẫn là baseline, không phải ngưỡng production được phê duyệt.

Các quyết định tại Mục 7.1 là baseline để triển khai. Mục 7.2 chỉ giữ những điểm không thể chốt bằng tài liệu hiện có; developer không tự đặt giá trị production cho các điểm đó.

### 7.1. Quyết định đã chốt

| ID  | Quyết định triển khai                                                                                                                                                                                                                                                                                                                       | Lý do và nguồn                                                                                                                                                                                                         | Ảnh hưởng bắt buộc                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Q1  | V1 **không dùng cluster**. Mọi candidate được xếp hạng phải có Route Matrix hợp lệ với mọi valid member. `RouteBatchPlanner` chia request theo hai chiều origin × destination; batching là chi tiết thực thi, không là recommendation strategy.                                                                                             | Cluster tạo ETA ước lượng và không thỏa invariant route-complete/fairness. Doc 12 mô tả matrix đầy đủ, batch hai chiều và loại candidate lỗi route. [Nguồn: Doc 12 — Mục 5.2 Bước 5, 6.4, 12.1–12.2]                   | BE-16 bỏ nhánh cluster; migration/schema mới không dùng `route_strategy` cũ cho engine mới; thay test mốc 20/21/50/51 bằng test batch element/index mapping. |
| Q2  | `recommendationMode` **không là input của organizer**. Engine chọn và persist `rankingStrategy` server-side: `min-sum`, `min-max`, hoặc `fair-pareto-v1`. Nếu cần giữ field `recommendationMode` để tương thích workbook, nó chỉ là alias nội bộ của `rankingStrategy`.                                                                     | Doc 02 không có mode do user chọn. Doc 12 đã định nghĩa ba baseline; bốn mode đổi trọng số trong roadmap cũ không tương thích utility/fairness mới. [Nguồn: `02_nghiep_vu_va_dac_ta.md`; Doc 12 — Mục 6.2, 8.1]        | BE-14 không nhận mode từ mobile; BE-22 chỉ chạy strategy có version; BE-23 persist strategy thực tế và version.                                              |
| Q3  | BE-13 hiện hành chốt là `POST /api/v1/meetups/:meetupId/recommendations/candidates`. Đây là candidate-only API. Sau BE-23, mobile production gọi recommendation-run API; BE-13 chỉ giữ cho debug/admin hoặc internal use case.                                                                                                              | Handoff đã định nghĩa POST, authorization, state và error code. Doc 12 xác nhận candidate-only không phải output cuối. [Nguồn: `11_backend_integration_handoff.md` — Mục 8; Doc 12 — Mục 5.3]                          | Cập nhật workbook/contract cũ đang ghi GET; thêm deprecation note cho mobile nếu endpoint đã được dùng.                                                      |
| Q4  | Retrieval center dùng `search-center-medoid-v1`: chọn valid member location có tổng Haversine distance nhỏ nhất; tie-break bằng `participantId`. Input chỉ là location đã được ContextBuilder cho phép dùng.                                                                                                                                | Medoid là điểm thật, ít nhạy với outlier hơn arithmetic mean và deterministic. Nó chỉ giới hạn retrieval, không thay ETA/ranking. [Nguồn: Doc 12 — Mục 5.2 Bước 3]                                                     | BE-14/15 dùng medoid; loại arithmetic mean trong implementation/test mới.                                                                                    |
| Q5  | V1 dùng synchronous API: `POST /api/v1/meetups/:meetupId/recommendation-runs` và `GET /api/v1/meetups/:meetupId/recommendation-runs/:runId`. Run state là `RUNNING`, `COMPLETED`, `FAILED`; retry theo idempotency contract Doc 12. Không thêm async `202` ở v1.                                                                            | Doc 12 nêu synchronous flow, state, retry và điều kiện chỉ được thêm async sau khi có durable job/polling contract riêng. Prefix `/api/v1` giữ nhất quán với handoff. [Nguồn: Doc 12 — Mục 11.2–11.4; handoff — Mục 8] | BE-14/23 DTO, migration, error handling và E2E bám contract này.                                                                                             |
| Q6  | Schema đích là recommendation schema của Doc 12. Evolve append-only từ DBML hiện tại; không xóa dữ liệu/bảng cũ trước migration/replay được review. Numeric retention **chưa chốt** và phải đi qua quyết định privacy riêng.                                                                                                                | Schema cũ không đủ cho full candidate logging, feature snapshot, feedback, replay và LTR. Doc 12 liệt kê bảng/cột đích; DDD yêu cầu migration append-only. [Nguồn: Doc 12 — Mục 11.1, 11.3; DDD doc — Mục 7; DBML]     | BE-14–17, BE-21–26 thêm bảng/trường theo migration; DBML cập nhật cùng PR; không tự đặt số ngày retention.                                                   |
| Q7  | BE-27 đã được chọn trong release scope. Provider là Gemini `gemini-2.5-flash-lite`; adapter disabled-by-default, timeout 5 giây, một retry exponential, cache Redis aggregate-redacted 24 giờ và deterministic fallback. AI không chặn recommendation/vote. | AI chỉ diễn đạt fact đã persist; rule-based fallback bảo đảm provider lỗi không đổi rank. [Nguồn: quyết định Product/Tech Lead 15/11/2026; Doc 12 — Mục 1.5, 5.2 Bước 10, 13] | Triển khai port/config/adapter; chỉ enable qua env khi deployment có credential hợp lệ. |
| Q11 | Với `OPEN_AT_REQUEST_TIME`, gửi `openNow=true` cho Places. Nếu provider trả candidate nhưng thiếu opening data, giữ candidate với `OPENING_STATUS_UNKNOWN` và warning/explanation; không tự loại chỉ vì dữ liệu thiếu. Candidate provider xác nhận đóng vĩnh viễn hoặc vi phạm policy vẫn bị loại.                                          | Dữ liệu thiếu không đồng nghĩa địa điểm đóng; Doc 12 cấm biến rating/dữ liệu thiếu thành hard constraint. [Nguồn: Doc 12 — Mục 3, 5.2 Bước 3–4, 16.2]                                                                  | BE-15 residual filter/explanation phải phân biệt `UNKNOWN` với `CLOSED`; test missing opening-hours không loại candidate.                                    |
| Q12 | Thứ tự canonical: (1) workbook backend cho inventory/owner/status; (2) Doc 12 cho engine đích; (3) handoff cho BE-13 hiện hành đến khi run API thay thế; (4) DBML cho schema đang tồn tại, không là schema engine đích; (5) `Project Documents/*` và `Source/13_backend2_roadmap.md` phải gắn `Superseded` hoặc bỏ khỏi chỉ mục triển khai. | Các bản cũ mâu thuẫn về budget, cluster, BE ID/point, formula và API. Thứ tự này ngăn reviewer dùng acceptance criteria cũ. [Nguồn: workbook; Doc 12; handoff; DBML; `Project Documents/*`; roadmap]                   | Cập nhật README/index và banner deprecation; PR liên quan contract/schema/algorithm phải cập nhật nguồn canonical tương ứng.                                 |
| Q14 | `scheduledAt` là giờ gặp và là temporal snapshot bắt buộc. Engine trả `etaSeconds` theo từng member–candidate; không suy diễn/lưu giờ khởi hành, không thêm `latestArrivalAt`, calendar API hoặc calendar OAuth.                                                                                                                            | ETA là dữ liệu route thực tế và trực quan cho UI; giờ khởi hành suy diễn không xét buffer hay traffic tương lai. [Nguồn: workbook — BE-28; Doc 12 — Mục 3, 5.2 Bước 2/7, 13; quyết định Product 02/11/2026]            | BE-28 persist snapshot/ETA; đổi `scheduledAt` làm run cũ `STALE_CONTEXT` và cần run mới.                                                                     |
| Q15 | `OPEN_AT_SCHEDULED_TIME` chạy trong backend bằng opening periods/timezone. Chỉ `CLOSED` bị loại; `UNKNOWN` được giữ và cảnh báo.                                                                                                                                                                                                            | `openNow` chỉ đúng ở request time; missing không đồng nghĩa closed. [Nguồn: workbook — BE-28; Doc 12 — Mục 5.2 Bước 3/5]                                                                                               | BE-28 thêm evaluator/evidence/version; không dùng timezone server.                                                                                           |
| Q16 | Traffic là deployment config `ROUTES_ROUTING_PREFERENCE`, chỉ nhận `TRAFFIC_UNAWARE` hoặc `TRAFFIC_AWARE`, validate lúc boot. Không truyền `scheduledAt` làm `departureTime`; không thêm congestion penalty.                                                                                                                                | Cho phép kiểm soát tài nguyên; `duration` traffic-aware đã đi vào travel utility. [Nguồn: workbook — BE-29; Doc 12 — Mục 5.2 Bước 7, 13]                                                                               | BE-29 snapshot requested/effective value; fallback phải chạy lại toàn matrix unaware và cảnh báo.                                                            |
| Q17 | Travel mode theo member chỉ hỗ trợ `TWO_WHEELER`/`DRIVE`; thiếu dùng xe máy. Matrix được nhóm theo mode nhưng candidate vẫn phải có route cho mọi member.                                                                                                                                                                                   | Tăng tính thực tế mà không mở mọi mode; giữ fairness invariant. [Nguồn: workbook — BE-29; Doc 12 — Mục 5.2 Bước 2/7, 6.4]                                                                                              | BE-29 batch/join theo mode; nguồn API/persistence của preference vẫn phải chốt tại Mục 7.2.                                                                  |
| Q18 | Weather có ba policy `OFF`, `WARN_ONLY`, `FILTER_OUTDOOR`, chạy sau opening và trước Routes. Chỉ filter khi forecast `AVAILABLE`, exposure `OUTDOOR`, threshold versioned bị vi phạm; empty thì relax.                                                                                                                                      | Tiết kiệm route element nhưng không biến provider failure/missing thành hard reject. [Nguồn: workbook — BE-30; Doc 12 — Mục 5.2 Bước 6, 13]                                                                            | Weather không thêm utility trong v1; production giữ `OFF` đến khi provider/taxonomy/threshold được duyệt.                                                    |
| Q22 | `CLOSING_SOON` không hard-filter. Candidate `OPEN` trong closing window nhận risk/penalty có version; utility strategy dùng `U_rank`, ETA baseline dùng adjusted normalized score. Missing/unknown không bị phạt.                                                                                                                           | Người dùng muốn candidate tụt hạng nhưng vẫn còn lựa chọn/cảnh báo; hard filter dễ làm rỗng tập. [Nguồn: Doc 02 — BR-22; Doc 12 — Mục 5.2 Bước 5, 7.8]                                                                 | BE-31 giữ `U_base`, persist closing evidence/penalty, bump algorithm/config version và test rank movement/replay.                                            |
| Q23 | Mọi participant có quyền thấy ETA của mọi participant; chỉ actor thấy matched tags/preference/utility của mình. Organizer không ngoại lệ. Dùng cùng GET run trước/sau vote; không thêm route feature riêng.                                                                                                                                 | Snapshot đã đủ dữ liệu; actor-aware projection tránh recompute/duplicate contract và bảo vệ privacy. [Nguồn: Doc 02 — BR-23–BR-24; Doc 12 — Mục 6.7, 11.2, 12.3]                                                       | BE-32 thay requester-only auth bằng membership-aware presenter; bỏ group/least-misery/ranking utility khỏi public DTO; BE-10 trả `runId`.                    |
| Q24 | Link mời meetup cần bảng bền vững `meetup_invite_links`; chỉ lưu token hash, expiry/revoke/use/audit. Một link active dùng nhiều actor; retry actor không tăng use count. Rotate là `POST` create với `revokePrevious=true`, atomically revoke mọi link active trước khi tạo link mới. Lời mời trực tiếp vẫn tồn tại.                       | Revoke, deadline, audit, concurrency và rotation không thể dựa vào URL tự ký không state một cách đầy đủ. [Nguồn: Doc 02 — BR-25, UC-16; handoff — Mục 10]                                                             | BE-33 tạo migration/DBML/entity/repository/API/outbox; raw token chỉ trả một lần và không vào log/event.                                                     |
| Q25 | QR kết bạn là hybrid: stable `user_accounts.public_handle` nullable/unique trong PostgreSQL và opaque QR session trong Redis TTL; không lưu bitmap hoặc tạo bảng session tạm. Preview/request QR không lộ internal user ID: controller resolve `recipientPublicHandle`/`qrSessionToken` rồi gọi friend-request service hiện có.             | Đây là pattern thực tế cân bằng chia sẻ lâu dài và gặp trực tiếp; dữ liệu bền chỉ lưu khi cần identity ổn định. [Nguồn: Doc 02 — BR-26, UC-17; BE-03 extension]                                                        | BE-34 hỗ trợ rotate/disable handle, create/resolve/revoke session, rate limit, raw-token redaction và regression self/duplicate/block.                       |
| Q27 | Chat dùng một schema conversation/member/message/attachment cho `meetup` và `direct`; môi trường hiện tại là mới nên không backfill bảng chat tạm. Member accepted vào meetup muộn xem toàn bộ lịch sử. Former meetup member chỉ xem đến `leftAt`; direct history cũ vẫn đọc sau unfriend/block. Send bắt buộc `clientMessageId`; outbox chỉ chứa reference và không chứa signed URL. | Giảm schema/repository trùng lặp, chuẩn hóa attachment/cleanup và bảo đảm retry mobile không tạo message trùng. Recipient snapshot và quyền insert được khóa ở DB để đóng race leave/block. [Nguồn: quyết định người dùng 12/11/2026; `docs/chat/chat_api.md`] | Migration `1792200000000-unify-chat-conversations`, DBML/entity/repository/API/tests cùng thay đổi; giữ nguyên route cũ. Không thêm generic group, edit/delete, retention hoặc antivirus/quarantine. |

### 7.2. Điều kiện còn mở, không được tự hard-code

| ID  | Điều đã chốt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Điều còn phải đo hoặc phê duyệt                                                                                                                                                                                       | Quy tắc thực hiện ngay                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q8  | Train gate: feedback/impression ghép đáng tin; nhiều category/group/region; time split; baseline replay ổn định; export không có location nhạy cảm. Promote gate: qua shadow rồi A/B; không vi phạm privacy/replay/stale guardrail; cải thiện metric chính trên test theo thời gian; không vượt latency; ETA/cost không xấu hơn mức Product chấp thuận.                                                                                                                                                              | Minimum run count, metric delta và mức ETA/cost regression chấp nhận.                                                                                                                                                 | BE-25 chỉ tạo report và readiness evidence. BE-26 không A/B/production khi chưa có threshold được phê duyệt. [Nguồn: Doc 12 — Mục 10.4, 14.5, 16.2]                                                                                                                                |
| Q9  | LTR chỉ tạo group relevance score; fairness re-ranker có version tạo thứ tự cuối. `fair-pareto-v1` luôn là baseline/fallback. A/B chia theo meetup.                                                                                                                                                                                                                                                                                                                                                                  | Công thức `ltrRankingStrategyVersion`, A/B sample/stop rule và approver cụ thể.                                                                                                                                       | Chỉ chạy shadow. Không nối raw LTR score trực tiếp vào rank production. Đề xuất khi lập governance: Tech Lead phê duyệt contract kỹ thuật; Product Owner phê duyệt trade-off fairness–ETA–cost. Vai trò này chưa được xác định trong nguồn. [Nguồn: Doc 12 — Mục 10.1, 10.3, 10.5] |
| Q10 | Staging/dev baseline có version: `tauSeconds=1200`, `alpha/beta/gamma=0.60/0.30/0.10`, `p_missing=0.60`; **đã phê duyệt 27/10/2026:** `recommendation-config-dev-v1` có `maxTopK=5`, `maxSearchRadiusMeters=10000`, `candidateTargetCount=20`, `candidateMaxCount=30`, `providerCallBudget=4`, `maxRequiredCategories=3`.                                                                                                                                                                                            | `q_missing`, `n_ref`, sample count, epsilon và toàn bộ production values/approver.                                                                                                                                    | Chỉ dùng baseline mới cho dev/staging, version hóa trong snapshot/golden test; không dùng làm production default khi chưa được phê duyệt. [Nguồn: Doc 12 — Mục 7.1–7.4, 7.7, 16.2; quyết định người dùng 27/10/2026]                                                               |
| Q13 | Cleanup là một phần của BE-21/Bước 5 và thao tác theo aggregate: chọn `recommendation_runs` đủ điều kiện theo versioned policy trong batch hữu hạn, xóa parent để FK cascade xóa `recommendation_candidates`, `recommendation_member_features`, `recommendation_places` và snapshot con. Job phải dry-run được, idempotent, retry/concurrency-safe, có audit/metrics và không để orphan. Run có vote/final selection hoặc đang phục vụ replay/evaluation/export/legal hold là protected cho đến khi policy cho phép. | TTL theo từng loại run (`FAILED`, completed chưa sử dụng, shown/voted/selected, evaluation/export/hold), lịch chạy, batch size, archive/anonymization, alert threshold và Product + Security/Privacy approver cụ thể. | Implement/test bằng fixture policy có version và disabled-by-default; không bật production, không hard-code số ngày và không xóa dữ liệu cho đến khi policy được phê duyệt và ghi vào nguồn canonical. [Nguồn: Doc 12 — Mục 9, 10, 11.1, 11.3, 12.4, 14.4; Q6]                     |
| Q19 | BE-28–32 đều do Dev Backend 2 triển khai; BE-28 là Core trước BE-23, BE-29–31 là extension ranking/context và BE-32 là Core privacy gate trước vote.                                                                                                                                                                                                                                                                                                                                                                 | Giữ toàn bộ recommendation engine ở một owner và không viết lại BE-14–17/22 đã hoàn tất.                                                                                                                              | Reviewer không chuyển các function này sang Backend 1; thay đổi contract giao thoa vẫn cần Backend 1 review. [Nguồn: workbook — BE-28–32; sheet `Phân công BE`]                                                                                                                    |
| Q20 | Travel-mode source chưa chốt: field/DTO nào cho participant chọn `DRIVE` hay `TWO_WHEELER`.                                                                                                                                                                                                                                                                                                                                                                                                                          | Nếu không có nguồn ghi, engine chỉ có thể dùng default.                                                                                                                                                               | Trước khi bật per-member mode, chốt owner, API, persistence và quyền cập nhật; đến lúc đó production resolve mọi member về `TWO_WHEELER`. [Nguồn: Doc 12 — Mục 16.2]                                                                                                               |
| Q21 | Weather provider, forecast horizon, outdoor taxonomy, threshold và Product/Tech approver chưa chốt.                                                                                                                                                                                                                                                                                                                                                                                                                  | Các giá trị quyết định cost, coverage và nguy cơ loại nhầm.                                                                                                                                                           | BE-30 có thể triển khai port/policy bằng fake; production phải giữ `weatherPolicy=OFF` cho đến khi có config version được duyệt. [Nguồn: Doc 12 — Mục 16.2]                                                                                                                        |
| Q26 | Closing-soon semantics và công thức đã chốt; dev fixture dùng `W_close=5.400 giây`, `λ_close=0,15`.                                                                                                                                                                                                                                                                                                                                                                                                                  | Window/weight production và mức regression ETA/fairness chấp nhận chưa có dữ liệu thật để duyệt.                                                                                                                      | BE-31 implement versioned config/test bằng dev fixture; không gắn nhãn production hoặc promote config trước offline evaluation + Product approval. [Nguồn: Doc 12 — Mục 7.8, 16.2]                                                                                                 |

### 7.3. Điều kiện ghi nhận quyết định tiếp theo

- Quyết định mới phải ghi vào nguồn canonical, không chỉ ghi trong chat.
- Đổi API/event/schema: cập nhật contract, DBML và workbook dependency/acceptance khi liên quan.
- Đổi formula/config/ranking: tăng `algorithmVersion` hoặc `configVersion` và thêm golden test.
- Thay thế tài liệu cũ: thêm banner `Superseded by ...` hoặc bỏ khỏi chỉ mục để reviewer không dùng nhầm.

## 8. Lộ trình cải tiến recommendation 2026-11-27

### 8.1. Phạm vi, trạng thái và dependency

Đây là **kế hoạch được người dùng thống nhất**, không phải bằng chứng tính năng đã được triển khai. Owner đề xuất: Backend 2; Backend 1 phối hợp API/persistence preference; Product quyết định ngữ nghĩa sản phẩm và trade-off; Security/Privacy review contract dữ liệu. Không tự tạo BE ID, FP, sprint hay tuyên bố đã được workbook phê duyệt. Baseline tiếp tục chạy cho tới khi từng gate rollout đạt. Các checkbox trong mỗi mục ghi trạng thái theo bằng chứng của giai đoạn đó.

Thứ tự: `E0 baseline → E1 taxonomy + max travel → E2 budget shadow → E3 tâm nhóm + tự mở rộng bán kính → E4 category/group/weather/vehicle → 8.8 release (E5 deferred)`. E1 taxonomy và max travel có thể là hai PR độc lập sau E0; E2 cần taxonomy và ranker an toàn; E3 cần baseline/cost accounting và có thể chạy song song E2 sau E1; E4 cần taxonomy/coverage; E5 cần baseline, route accounting và temporal experiment. Các gate chất lượng phải do nhóm dự án đặt trước khi chạy thí nghiệm; không tự suy ra production threshold từ sample hoặc dùng fixture làm bằng chứng chất lượng.

**Baseline ban đầu và mốc hiện tại.** Baseline E0 dùng medoid, chưa lấy giá và mặc định định tuyến xe máy. Bản bàn giao hiện tại ở Mục 8.8 đọc phương tiện đã lưu, tự đánh giá budget trong shadow và giữ medoid cố định theo config bàn giao. `tauSeconds` là tham số đường cong, độc lập với ngưỡng cá nhân. `fair-pareto-v1` dùng rank tương đối và least-misery chủ yếu để tie-break.

**Quy tắc xuyên suốt:**

- [ ] Mỗi extension có config/algorithm/mapping version, feature flag mặc định tắt, baseline/fallback rõ ràng, deterministic tie-break, metrics, replay khả thi và rollback không sửa run cũ. Không đổi công thức của version cũ; thay đổi source snapshot/schema phải append-only và tương thích version cũ.
- [ ] Snapshot đúng input tại request time; cập nhật stale-context khi field ảnh hưởng run đổi, kiểm tra race/idempotency; kiểm soát retention và quyền truy cập dữ liệu theo policy/điều khoản provider. Không hứa replay từ raw provider content nếu quyền lưu không cho phép: thiết kế snapshot được phép hoặc đánh dấu không replay được và nêu lý do.
- [ ] Bảo vệ preference, budget, ngưỡng và feature cá nhân: chỉ actor được xem thông tin của mình; không đưa vào log/event hay export raw; aggregate nhóm nhỏ có nguy cơ suy luận cần review. ETA projection tiếp tục theo contract hiện hành.
- [ ] Mỗi phase ghi evidence: commit/version, cấu hình, tập và phương pháp đánh giá, test command/kết quả, coverage, latency/cost, giới hạn, người ra quyết định và đường rollback. Threshold, sample, horizon, minimum coverage và approver cụ thể phải được chốt trước experiment/rollout; không tự đặt thành quy tắc production.
- [ ] Unit, integration và contract test phù hợp phải bao phủ missing/invalid, privacy, concurrent update, feature flag off, fallback, deterministic replay và version cũ; chạy build/lint/test liên quan theo scripts repository. Mỗi exit gate yêu cầu bằng chứng, không chỉ checkbox.

### 8.1.1. Công việc chuẩn bị trước E0 — củng cố preference và budget (01/12/2026)

> Người dùng xác nhận contract: participant chỉ xem budget và preference của chính mình. Các mục dưới ghi phạm vi và tiêu chí đã triển khai. AI hoạt động theo actor cá nhân. Phạm vi lịch sử của mục này được cập nhật ở 8.1.2 cho quy tắc khóa vòng và replay.

- [x] Sửa projection mọi meetup API trả participant detail/summary: chỉ actor xem budget và preference của chính mình; review cả create/update/invite/accept và route khác dùng chung presenter. Bảo vệ profile fallback, OpenAPI/FE, regression actor/organizer/invited/accepted/removed. Không tiết lộ raw qua event/log.
- [x] Sửa AI budget extraction cho nhiều số và scope cá nhân/nhóm; khi không xác định chắc liên kết số–scope thì hỏi lại. Test phủ định, scope pha trộn và tiếng Việt có/không dấu; người dùng vẫn xác nhận thủ công.
- [x] Thiết kế xác nhận draft bền vững, idempotent ở PostgreSQL cùng transaction ghi preference; Redis giữ draft/lease, có recovery sau timeout/mất response và stale/failure, không tuyên bố atomic giữa Redis và SQL. Test cạnh tranh và crash boundaries thật; giữ semantics chỉnh sửa payload được user xác nhận.
- [x] Làm recommendation stale khi preference hiệu lực đã dùng thay đổi, bao gồm profile fallback, membership và race lúc tạo run/vote/finalize; giữ snapshot cũ, tương thích legacy và không phụ thuộc timestamp chung. Chỉ đưa budget vào freshness khi budget trở thành ranking input trong E2. Không tự thêm deadline hay khóa preference vì thay đổi BR hiện hành; GET run báo trạng thái và vote/finalize theo contract được cập nhật.
- [x] Giới hạn request suggest trước các thao tác tốn tài nguyên: quota tổng/session/audio riêng quota provider, cap/concurrency và fallback an toàn; test dùng Redis thật cùng admission/race/TTL và không log nội dung nhạy cảm.
- [x] Bổ sung test xuyên API–Redis–SQL–preference reader–feature boundary bằng fixture hợp lệ; xây bộ benchmark AI tiếng Việt có nhãn và runner, báo cáo kết quả thật nếu có credentials, không giả lập kết quả model. Nếu không có provider thật, ghi chưa đánh giá, không chặn test offline độc lập.

**Bằng chứng nghiệm thu ngày 01/12/2026:** áp dụng migration `1792320000000` trên PostgreSQL/PostGIS của Docker, kiểm tra migration lên/xuống trong suite integration. Typecheck và build đạt. 242 unit test, 39 integration test PostgreSQL/Redis và 36 HTTP E2E test đạt. Các test xác nhận rollback ở PostgreSQL, lỗi Redis trước commit, confirm đồng thời, trả lại biên nhận sau khi Redis mất draft, freshness khi profile đổi trong lúc Routes chạy, và vote/finalize chờ khóa trong lúc đổi membership. Redis integration kiểm tra giới hạn actor/audio/session, hết hạn và lease cũ không giải phóng lease mới.

**Đánh giá AI:** chạy Gemini `gemini-2.5-flash-lite`, prompt `v2`, với 15 kịch bản synthetic, 17 lượt gồm hai lượt audio và hai hội thoại nhiều lượt. Kết quả khớp 7/17 nhãn, gồm cả hai lượt của kịch bản sửa budget bằng text. Hai lượt audio không khớp nhãn. Chín lượt bị rate limit. Đây là bằng chứng đã chạy benchmark theo phạm vi chuẩn bị, chưa đạt căn cứ để bật AI trên production. Giữ feature flag mặc định tắt, xem Doc 22 để tái lập.

**Exit gate chuẩn bị — đạt cho phạm vi Mục 8.1.1:** privacy, scope extraction, persistence/idempotency, stale và quota có regression unit + integration phù hợp, kèm test lỗi/race/legacy; build và kiểm thử liên quan pass; docs/FE/OpenAPI/DBML được cập nhật theo hành vi đã triển khai. Benchmark model thật phải ghi điều kiện, số mẫu, metric và limitations; không đủ dữ liệu/credential thì không tuyên bố chất lượng model. E0–E5 vẫn theo gate riêng.

**Phân ranh:** mapping preference `coffee`/`food`/`movie` với taxonomy địa điểm thuộc **E1a** và phải bao gồm test end-to-end từ preference đã xác nhận tới matched feature; đây là nền cho mở rộng category. Budget ranking/giá thuộc **E2**; telemetry/cost provider của engine thuộc **E0**; features nhóm/category thuộc **E4** và future ETA thuộc **E5**. Test chuẩn bị không giả định mapping E1a đã có và không đánh dấu E1/E2 hoàn thành.

### 8.1.2. Vòng thu thập preference

Quyết định ngày 01/12/2026 thay quy tắc tại 8.1.1 về chỉnh preference và profile fallback sau start. Meetup giữ lifecycle hiện có. Vòng dùng `preferenceCollectionStatus`, `preferenceRound` từ 1 và `activeRecommendationRunId`. Run lưu round và snapshot private. PostgreSQL giữ một receipt AI gần nhất trên mỗi participant. Vote duy nhất theo run và participant.

**Luồng triển khai**

1. [x] Migration append-only, entity, domain, DBML. Meetup cũ bắt đầu `COLLECTING`, vòng 1. Run cũ có round null, vẫn đọc cho lịch sử và không dùng cho quyết định mới.
2. [x] Manual PUT và confirmation mới kiểm tra vòng trong transaction khóa meetup. Draft Redis gắn round. Retry đúng payload của confirmation AI gần nhất chỉ đọc receipt, kể cả sau lock hoặc reopen. Confirmation mới thay receipt trước trong cùng transaction. Manual PUT giữ receipt. Draft cũ không được ghi lại khi receipt đã bị thay. Giữ privacy theo actor và semantics budget omit/null/zero.
3. [x] Organizer tạo run qua public application port. Khóa meetup, kiểm tra idempotency, snapshot schedule, accepted membership và effective tag, chuyển `LOCKED` và thêm run `RUNNING` trong cùng transaction. Provider chạy sau commit. Auth giữ ổn định catalog và profile khi đọc snapshot.
4. [x] Thành công giữ khóa. Lỗi hoặc timeout mở lại cùng round nếu run còn active. Lần gọi GET run, create hoặc reopen thực hiện recovery sau 120 giây. Worker hoàn tất muộn bị chặn bởi active ID, round và trạng thái run trong transaction.
5. [x] Organizer reopen với `POST /api/v1/meetups/:meetupId/preference-collection/reopen` và `expectedRound` lấy từ GET. Khóa meetup, trả trạng thái hiện tại khi duplicate hoặc round cũ, tăng round khi đang khóa và đã hết RUNNING. Giữ input và lịch sử. Outbox gửi `PreferenceCollectionChanged.v1` gồm metadata và meetup ID.
6. [x] Vote/finalize yêu cầu run active `COMPLETED`, vòng khóa, đúng round, membership và schedule hợp lệ trong transaction quyết định. Membership key gồm participant ID và thời điểm accepted, để nhận ra người rời rồi quay lại với cùng ID. Profile đổi sau snapshot áp dụng cho lần chạy tiếp theo.
7. [x] Đồng bộ OpenAPI, Doc 02/12/22 và FE integration. POST create giữ key và payload khi retry, trả trạng thái đã lưu của cùng run. FE lấy lại meetup và run active sau reconnect.

**Migration và rollback**

- Chạy `npm run migration:run` qua kết nối trực tiếp PostgreSQL và triển khai backend/FE với contract mới. Không chạy writer cũ song song với backend mới sau khi đổi ràng buộc unique của vote. Lưu backup trước khi rollout.
- Migration `1792340000000` chuyển receipt sang `meetup_participants.latest_preference_confirmation` rồi bỏ bảng riêng. Giữ receipt của participant có đúng một bản ghi cũ. Bảng cũ thiếu thứ tự commit nên participant có nhiều receipt cũ cần GET để đồng bộ hoặc tạo draft mới. Draft Redis từ trước migration cần tạo lại.
- Để quay lại backend dùng bảng riêng, dừng writer rồi revert `1792340000000`. Migration phục hồi bảng từ các receipt gần nhất còn giữ. Backup trước rollout là nguồn phục hồi các receipt lịch sử.
- Khi rollback tiếp qua migration vòng, kiểm tra `SELECT meetup_id, meetup_participant_id FROM votes GROUP BY 1, 2 HAVING count(*) > 1`. Nếu có dòng, schema cũ không thể chứa toàn bộ lịch sử vote. Migration down từ chối rollback thay vì xóa vote. Nếu không có dòng, `npm run migration:revert` khi 179233 đang là migration cuối sẽ bỏ trạng thái vòng và snapshot của migration này, giữ run/vote có thể biểu diễn và các receipt đã khôi phục. Sau đó mới khởi động backend cũ.
- Recovery timeout chạy khi có request. FE poll run `RUNNING`, và reload trạng thái sau `FAILED` hoặc sự kiện đổi vòng. Không cần reset preference hay deadline riêng khi retry.

**Exit gate**

- [x] Gate mục 8.1.2. Typecheck và build pass. Unit 343/343, integration 45/45, E2E 84/84. Integration/E2E dùng Docker PostgreSQL 17 và Redis 7. Places/Routes/AI dùng fixture.
- E2E kiểm tra PUT/start ở cả hai thứ tự, create và reopen đồng thời, retry sau mất response và retry cũ sau vòng kế tiếp, receipt replay, profile cập nhật cạnh snapshot, membership rời/gia nhập lại và membership cạnh vote/finalize. Outbox test kiểm tra payload và phòng cá nhân, HTTP GET kiểm tra FE lấy lại trạng thái khi mất event.
- Test ép lỗi SQL lúc reserve để kiểm tra rollback trước commit, dừng tiến trình backend thật sau commit để kiểm tra mất response và recovery, và giữ worker trả muộn để kiểm tra fencing. Tuổi run được chỉnh trong fixture để qua ngưỡng 120 giây.
- Migration up/down đã chạy trên PostgreSQL. Test đối chiếu backfill với bản ghi đã tồn tại và xác nhận down từ chối khi schema cũ không biểu diễn được vote của hai run. Category mapping và budget scoring tiếp tục theo E1a/E2.
- Regression replay gần nhất: typecheck, build, unit 343/343, integration 46/46, E2E 85/85. Test migration 179234 kiểm tra receipt cũ có một hoặc nhiều bản ghi, up/down và backfill. HTTP test kiểm tra draft superseded còn trong Redis, replay sau manual PUT, và vòng khóa từ chối cập nhật hoặc xóa preference/budget đã lưu.

**Mở rộng dự kiến ở Mục 9.** Hạn preferences theo vòng và thao tác **Kết thúc thu thập sớm** bổ sung điều kiện ghi trước khi vòng bị khóa bởi recommendation. Luồng đã phát hành tiếp tục theo contract trên cho đến khi phần mở rộng được triển khai. [Thiết kế và rollout](#91-dữ-liệu-lịch-và-tương-thích)

### 8.2. E0 — Baseline, dữ liệu và chi phí

**Mục tiêu:** đo pipeline đang chạy và chuẩn bị tập đánh giá hợp lệ. Đầu vào là cấu hình/version hiện tại, snapshot hợp lệ và sample thu thập ngày 27/11/2026; không suy đoán hiệu quả production từ sample Nearby Search.

**Công việc**

1. [x] Ghi baseline algorithm/config/mapping/feature flags; dùng fixture synthetic để xác nhận kết quả, replay và privacy; kiểm tra các test hiện có trước khi thay đổi.
2. [x] Thiết kế metrics cho mỗi run: số member hợp lệ và quy mô tham dự được phép dùng, dispersion bucket, category, raw/unique/eligible/routable/displayed, missing/unknown, lý do loại và fallback, latency từng bước, số HTTP attempt gồm retry, status và SKU/ước tính cost. Không log tọa độ, raw budget/threshold hay provider payload; giới hạn cardinality.
3. [x] Tách accounting: Places logical calls và HTTP attempts; Routes requests, billable elements theo từng attempt/SKU, timeout và retry; `routeElementLimit` từng batch không phải cap tổng. Thiết kế cap tổng run, concurrency/deadline, chính sách fail hoặc fallback khi vượt; không để retry vượt cap. Ghi metrics thực tế, kể cả call lỗi có thể bị tính phí; cost chỉ là ước tính đến khi đối chiếu billing.
4. [x] Phân tích có phép: 1.000 ID duy nhất, 85 Nearby requests; 378 có cả price fields; restaurant 238/332 và cafe 129/177 theo `types` có thể chồng lấp. Rạp 0/4 là sample quá nhỏ; thiếu group/parking do không request. Mẫu có selection bias và không đại diện engine Text Search. Xem Doc 22; không dùng file làm runtime index hoặc gán ground truth.
5. [x] Hoàn thành nhánh fixture synthetic và ghi điều kiện quyền sử dụng, field mask và retention cho lần đo Text Search thật. Live coverage, SKU xác nhận, giá và billing đang **N/A** trong phạm vi fixture. Lần đo live cần phạm vi được phép và phê duyệt trước.
6. [x] Chốt kế hoạch đánh giá trước khi chạy: phân đoạn, định nghĩa numerator/denominator, cỡ mẫu, khoảng tin cậy, missing, latency/cost/fairness guardrail, thresholds và người quyết định. Offline relevance chỉ trên impressed set; không coi candidate chưa hiển thị là negative.

**Exit gate E0:** baseline có thể tái hiện trên fixture và kiểm tra version cũ; report đo được coverage và cả HTTP retry/route elements, không lộ dữ liệu cá nhân; test accounting dùng fake gồm timeout/429/retry/cap; có kế hoạch đánh giá và hướng xử lý provider content hợp lệ. Thiếu dữ liệu production thì ghi `N/A`, không tuyên bố chất lượng. **Không đạt:** metrics che retry, coi 625 là tổng budget, hoặc dùng sample bị lệch làm đại diện.

**Bằng chứng E0 ngày 02/12/2026:** [báo cáo baseline và lệnh tái lập](recommendation_e0_baseline.md). Run synthetic thành công có 3 raw/unique/eligible/routable và 2 displayed. Lỗi Routes ghi 2 attempts/4 elements. Khi bật cap một attempt, fixture ghi 1 attempt/2 elements và chặn retry. Replay xác minh snapshot PostgreSQL, cả label legacy trong fixture, với 0 provider calls. Policy mặc định tắt, khi bật ghi version và giá trị cap theo run. Giữ chế độ baseline và contract API hiện tại.

**Trạng thái:** đạt exit gate kỹ thuật E0 trên fixture. Typecheck, build, unit 352/352, integration 46/46, E2E 87/87 và E2E bật cap 2/2 đều đạt. Live quality/coverage/billing và ngưỡng rollout đang N/A hoặc chờ duyệt. Các gate E1–E5 áp dụng riêng.

### 8.3. E1 — Taxonomy và ngưỡng di chuyển cá nhân

**E1a: taxonomy, lựa chọn cá nhân nhiều mức và tìm ứng viên theo nhóm.**

Quyết định thiết kế: organizer dùng cùng màn hình preference và có cùng trọng số với participant. Organizer vẫn khởi chạy, reopen và chốt. Trong chế độ mới, engine lập kế hoạch tìm từ snapshot của tất cả participant accepted. Client cũ giữ semantics filter hiện tại. Phạm vi E1a gồm tăng độ phủ trong nhóm hiện có và thêm nhóm địa điểm mới vào chế độ thử nghiệm.

1. [x] Dùng 1.000 records Nearby Search và Google Places Table A để chọn shortlist. Thử truy xuất sâu hơn cho Ăn uống/Cà phê, thêm Trung tâm thương mại và nhóm Tráng miệng vào shortlist pilot. Văn hóa và Vui chơi trong nhà vào bản thử nghiệm bằng fixture và cần mẫu Text Search mục tiêu trước khi mở rộng. Xem Doc 22 để biết mẫu số và các loại cụ thể.
2. [x] Tái sử dụng catalog activity tag với ID ổn định và metadata nhóm cha tùy chọn. Mỗi participant có thể chọn nhiều cha và nhiều con qua PUT hiện tại. Mở nhóm trên FE chỉ điều hướng. Nếu cha và con đều được lưu, dùng lựa chọn cụ thể nhất khớp candidate trên nhánh đó và không cộng lặp. Một người chỉ tính một lần khi đếm mức quan tâm theo nhóm cha.
3. [x] Bổ sung chế độ tạo run đề xuất `categoryMode: group_preferences` phía sau flag mặc định tắt. Nhận `topK`, bán kính và opening filter như hiện tại. Lập kế hoạch từ preference snapshot đã khóa, không dựa vào vai trò organizer. Chế độ legacy giữ `filters.categories` và semantics ANY/OR.
4. [x] Xếp nhóm theo số participant có tín hiệu dương khác nhau, ưu tiên số người chọn `high` khi hòa rồi dùng thứ tự catalog ổn định. Dành một lượt đầu cho mỗi nhóm trong giới hạn. Lượt dự phòng ưu tiên nhánh con có ủng hộ trước khi phân trang thêm. `avoid` chỉ tác động cá nhân và không veto nhóm. Định nghĩa fallback product versioned khi thiếu tín hiệu, giữ cap E0, hậu kiểm và dedup canonical ID.
5. [x] Tách hướng nhóm/nhánh -> truy vấn khỏi hướng provider types/primaryType -> category/tag/thuộc tính. Giữ provenance nhóm/nhánh/page và precedence có bằng chứng. Không dùng source query làm bằng chứng duy nhất. Missing/conflict dùng UNKNOWN khi chưa có chủ trương rõ. Exposure/food applicability chuẩn bị cho E4/E2.
6. [x] Dùng cùng catalog đang hoạt động cho nhập tay và AI. AI tiếp tục đề xuất nhiều thao tác theo activityTagId, giữ lựa chọn không được nhắc tới, cho phép proposal mức cha nếu câu đủ rõ ở mức đó. Dùng alias và quan hệ cha/con trong prompt. Xác thực bằng chứng và catalog version ở mỗi lượt và khi confirm. Giữ latest receipt replay và khóa vòng.
7. [x] Đo synthetic baseline/pilot cùng bán kính, cap và input. Test nhánh cha/con, multiple selection, scope nhóm, duplicate, thiếu/conflict, nhánh bị tắt, catalog cũ, FE/API cũ, swap organizer, replay và flags. Report unique/eligible/routable, độ phủ nhóm, nhánh chưa tìm do cap, top-K, logical calls, HTTP attempts và Routes elements. Thu bổ sung có mục tiêu khi có phạm vi được duyệt, ghi N/A phần live còn thiếu.

**E1b: `maxTravelSeconds`.**

1. [x] Chốt ngữ nghĩa là giới hạn mềm theo meetup/mỗi người, đơn vị giây, miền giá trị hợp lệ và hành vi PUT omit/clear; không đồng nhất với `tauSeconds`. Thiết kế nullable API, persistence/migration append-only, public reader port, permission và FE; vòng LOCKED chặn cả thêm mới và cập nhật. Reopen cho phép sửa ở vòng mới. Organizer chỉ xem ngưỡng của mình.
2. [x] Mang giá trị qua context, feature, snapshot hợp lệ và replay. ETA vẫn là route thực, không tạo ETA giả. Tính thử `overrun=max(0, ETA−limit)/limit` khi limit hợp lệ; thiếu là UNKNOWN, không phạt. Chốt hàm penalty có bound, weight và version dựa trên đánh giá; không hard filter.
3. [x] Tách shared closing penalty khỏi personal adjustments trước khi thay ranker: nhánh `min-sum`/`min-max` hiện lấy chênh lệch utility của member đầu tiên, không được diễn giải đó là penalty chung sau khi có adjustment cá nhân. Đặc tả rõ từng strategy dùng tín hiệu nào; không tuyên bố fair-pareto bảo đảm least-misery.
4. [x] Shadow baseline và phương án penalty; chỉ nghiên cứu fairness guardrail/relax có version nếu cần. Đo tỷ lệ member vượt, max và tổng phút vượt, ETA trung bình, least-misery, top-K movement và coverage theo nhóm; tất cả vượt ngưỡng vẫn trả lựa chọn nếu có route hợp lệ.

**Exit gate E1:** mapping fixture, migration/API/context, actor-only projection và old-client compatibility pass; null, biên hợp lệ, clear, mọi người vượt, route lỗi, concurrency và replay version cũ pass. Ranker không nhầm personal/shared penalty; report shadow phân đoạn và trade-off. Rollout chỉ khi thresholds/approval E0 đạt; nếu chưa có dữ liệu thật giữ flag tắt, không chặn công việc độc lập.

Các checkbox trên ghi nhận bằng chứng kỹ thuật từ synthetic fixture. Phần rollout là gate riêng và hiện còn mở. Xem hướng dẫn tái lập trong tài liệu đánh giá offline. Các flag taxonomy thuộc cấu hình lịch sử trước Mục 8.3.2. Biên 1–10.800 giây và weight 0,10 là quyết định pilot. Giữ phần phê duyệt production, Text Search/Gemini live và billing ở trạng thái mở.

#### 8.3.1. Bổ sung độ phủ taxonomy và AI Suggest ngưỡng di chuyển

- [x] Mở rộng mapping nhận diện theo shortlist có căn cứ từ Google Places, collector và thống kê Nearby được phép dùng. Giữ catalog sản phẩm ổn định. Đo UNKNOWN và coverage trước/sau.
- [x] Thử truy vấn biến thể trong cap E0. So sánh E1a hiện tại, chỉ đổi phân loại và phân loại kèm truy vấn bổ sung trên cùng fixture. Giữ snapshot/replay và rollback độc lập với AI.
- [x] Cho AI Suggest đề xuất ngưỡng một chiều cá nhân qua draft hiện có. Model diễn giải ngôn ngữ tự nhiên. Backend kiểm tra schema, giá trị và evidence. Participant review rồi lưu qua PUT với omit/giây/null. Giữ compatibility, actor-only, khóa vòng, latest receipt và ranking shadow.
- [x] Đồng bộ OpenAPI, Doc 12, Doc 22 và hai file FE integration theo contract sau khi triển khai. Bàn giao fixture, test và báo cáo với mẫu số. Ghi N/A cho live/billing chưa xác minh.

Gate kỹ thuật đã qua trên fixture. AI xác nhận và replay qua PostgreSQL/Redis Docker, kể cả lượt WAV và draft từ vòng trước. Phân loại lại raw Nearby, Text Search/Gemini live, billing và phê duyệt rollout vẫn mở.

Mở rộng sau fixture E1: mode `diverse` thêm 16 lựa chọn từ migration 179237. Engine lập truy vấn và chấm theo các lựa chọn này trong cap hiện có. PostgreSQL/Redis Docker xác minh catalog → PUT → Places fixture → matched tag. Độ phủ thực và rollout tiếp tục chờ bằng chứng.

#### 8.3.2. Hợp nhất catalog và taxonomy

- [x] Auth dùng một catalog active chung cho FE, AI Suggest và PUT; giữ ID, cha/con, alias và dữ liệu preference.
- [x] Bỏ config rollout taxonomy. Hai shape request cũ vẫn hợp lệ. Legacy chọn nhóm từ filter của organizer; group request suy nhóm từ snapshot. Mọi run mới dùng taxonomy hiện hành sau bước chọn nhóm.
- [x] Kiểm thử replay, idempotency sau cập nhật, catalog và draft stale, và so sánh candidate legacy trước/sau trong cap E0. Giữ shadow E1b.
- [x] Triển khai code có thể chạy với hai cột cũ trước khi áp migration append-only bỏ `e1Only`/`diverseOnly`. Kiểm chứng rollback, đồng bộ DBML, OpenAPI, Doc 12/22 và FE integration.

Gate kỹ thuật đã qua trên Docker local. Hai config taxonomy trước đây chỉ mô tả baseline lịch sử. Runtime hiện dùng v4, exact retry và replay giữ snapshot cũ. Deploy production còn chờ tách release code tương thích và migration drop theo workflow hiện tại.

**Deploy và rollback.** Workflow hiện chạy migration trước khi thay API. Phát hành code tương thích với schema đến 179237 trước, với artifact chưa chứa migration 179238. Sau khi mọi instance cũ đã dừng, phát hành migration 179238 để bỏ hai cột rollout. Nếu cần quay về code cũ sau khi drop, chạy down trước để phục hồi cột. Down khôi phục cờ theo seed ID 20–31 và 32–47. Lưu riêng metadata tùy chỉnh nếu cần khôi phục giá trị chính xác.

**Kiểm chứng.** Fixture legacy với hai participant giữ 2/4 ứng viên, dispatch 4 Routes elements so với 8 elements của quy tắc tham chiếu v1, với cùng một Places request. Fixture và lệnh chạy nằm trong [hướng dẫn đánh giá offline](recommendation_offline_evaluation.md#so-sánh-phần-bổ-sung-e1).

### 8.4. E2 — Budget theo người, shadow trước

**Phụ thuộc:** E0, taxonomy E1a và tách adjustment E1b. Input `budgetVnd` đã nullable int32, `0` hợp lệ, omit giữ và null xóa; không thay contract input hiện tại.

- [x] Tự động yêu cầu `places.priceRange` trên query của mọi nhóm khi có member được chấm có budget hợp lệ. Giữ mask cũ khi thiếu toàn bộ budget. Dùng chung lịch Places, pagination, dedup và cap E0. Candidate-only giữ hành vi hiện tại.
- [x] Đánh giá mọi ứng viên đủ điều kiện. Chỉ giá VND có bằng chứng đơn vị theo người hoặc xác nhận miễn phí mới so được. Phân biệt `POSSIBLY_OVER`, `NO_EVIDENCE_OVER` và `UNKNOWN`; giữ `0` hợp lệ cả ở input và giá miễn phí đã xác nhận. Giá thô của Google không nêu đơn vị chi phí. Thiếu giá, sai currency, range malformed, giá tượng trưng, giá theo giờ/nhóm/phòng hoặc nguồn mâu thuẫn đều trung tính.
- [x] Chạy `all-candidate-budget-shadow-v2` trên cùng candidate, ETA, top-K, seed và strategy; giữ mức thử 0,05 để so được với fixture v1. Giữ privacy, persistence, replay và thứ hạng hiển thị theo baseline. Kiểm tra riêng top-K thiếu giá và các strategy.
- [x] Khảo sát live 12 attempts trên 6 loại và 2 khu vực. Có 51/170 range, 0/170 xác minh đơn vị theo người từ dữ liệu Google nhận được. Xác nhận nguồn vé chính thức có thể biểu đạt giá theo người cho trường hợp cụ thể. Chưa dùng các ví dụ đó làm nguồn runtime.
- [x] Diễn tập rollback trên fixture PostgreSQL/Redis. Dùng GET, vote, rank và replay build từ baseline `3336ac2` trên run v2, thứ hạng ổn định và không gọi lại provider.
- [ ] Xác nhận kết quả theo người trên mẫu được phép, đủ đại diện và khớp đúng activity. Hiện production adapter chỉ có bằng chứng giá gắn với địa điểm từ Google.
- [ ] Đối chiếu hóa đơn và duyệt các ngưỡng coverage, missingness, fairness/ETA, latency và cost bằng dữ liệu phù hợp trước khi chuyển ranking hiển thị.

[Kết quả và lệnh tái lập E2](recommendation_budget_shadow_evidence.md#v2--đánh-giá-budget-cho-mọi-ứng-viên).

**Exit gate E2:** parser, ranking, privacy, snapshot/replay, tương thích và rollback đạt kiểm chứng kỹ thuật; có coverage Text Search và billing thật, độ phủ giá theo người đủ cho phạm vi rollout, mẫu so sánh missingness và ngưỡng được duyệt. **Gate còn mở**. Shadow chạy tự động; rank hiển thị vẫn dùng baseline.

### 8.5. E3 — Tâm nhóm và tự mở rộng bán kính

**Quyết định nghiệp vụ.** Recommendation E3 tìm quanh một tâm trung bình từ vị trí hợp lệ của các participant accepted, trọng số bằng nhau và được giữ cố định theo snapshot. Places bias và hậu kiểm Haversine dùng cùng tâm. Medoid dùng cho baseline và rollback. Candidate-only giữ contract riêng.

**Policy E3.** `average-radius-v1` coi `filters.radiusMeters` là mức bắt đầu. Nới +1.000 m tối đa hai lần, clamp ở trần 10.000 m hiện hành. Dừng khi có ứng viên đủ route cho mọi origin, kể cả khi chỉ còn một. Một candidate vẫn vote được, organizer vẫn phải gọi finalize theo quy tắc deadline hiện có.

1. [x] Tính tâm và xử lý kinh độ qua đường đổi ngày. Dùng chung tâm cho provider và hậu kiểm, giữ biên `distance <= radius` và origin Routes thực.
2. [x] Điều phối query gốc, pool kết quả cũ, dedup, provenance và pagination trong cap tổng E0. Thử lại pool trước khi gọi Places ở mức mới. Không reset cap hoặc deadline. Kết quả thiếu route chưa được provider xác nhận giữ lỗi provider.
3. [x] Lưu `searchRadius` trong snapshot JSONB hiện có. GET/retry trả lại metadata đã lưu. Kết quả cũ và baseline giữ shape cũ. Kiểm thử replay/vote/finalize và diễn tập rollback với code baseline trước E3.
4. [x] Chạy benchmark fixture medoid, tâm trung bình cố định và tâm trung bình tự mở rộng cùng cap, có số đo nhóm gần, nhóm tách cụm và outlier. Đồng bộ OpenAPI, hai file FE integration, Doc 12 và evaluator.
5. [ ] Duyệt guardrail chất lượng/chi phí từ mẫu đại diện và thời điểm bật contract E3. Benchmark hiện dùng provider fixture, chưa có số liệu live cho thay đổi này.

**Exit gate E3 còn mở ở rollout.** Policy mặc định `medoid-fixed`. Pilot cấu hình `RECOMMENDATION_SEARCH_POLICY=average-adaptive` với đủ các giới hạn E0. `average-fixed` dùng cho so sánh. Xem [kết quả, kiểm thử và quy trình rollback](recommendation_e3_evidence.md).

### 8.6. E4 — Group size và đặc tính theo category

Các nhánh dùng cùng snapshot và giới hạn E0. E4a và E4b mặc định tắt. E4c sử dụng mode đã lưu sau khi triển khai migration và contract. Baseline kỹ thuật được kiểm chứng bằng fixture E4 trên PostgreSQL/Redis Docker local. Xem các lệnh tái lập trong [hướng dẫn offline evaluation](recommendation_offline_evaluation.md#e4-evaluation).

#### 8.6.1. E4a — Category, số người dự kiến và daylight

- [x] Snapshot số người accepted duy nhất, giữ riêng số người có vị trí hợp lệ. Legacy thiếu số dự kiến biểu diễn bằng null trong offline dataset.
- [x] Thu amenities có chọn lọc trên Text Search ở pilot, phân biệt false/thiếu/xung đột, hợp nhất qua page và radius. Mask thường thuộc Enterprise; mask có thử amenities thuộc Enterprise + Atmosphere.
- [x] Chạy `group-fit-shadow-v1` trên cùng ETA và strategy. Nhóm từ 10 người và bằng chứng âm đủ rõ thử một penalty 0,05 ở cấp địa điểm. Theo dõi sự thay đổi top-K và thiếu dữ liệu. Booking và parking chỉ ở mức evidence. Tính daylight tại tọa độ ứng viên, thống nhất exposure với weather.
- [ ] Đo coverage/đúng ngữ nghĩa theo category và vùng qua sample Places thực tế trong phạm vi dùng dữ liệu và chi phí được xác nhận. Chốt ngưỡng và người duyệt từng feature. Giữ shadow nếu thiếu bằng chứng. Parking theo phương tiện tiếp tục UNKNOWN nếu thiếu nguồn theo loại xe.

#### 8.6.2. E4b — Weather cảnh báo bằng Open-Meteo

- [x] Probe live TP.HCM với hard cap, tọa độ công khai và số đo coverage, latency, payload.
- [x] Với `WARN_ONLY`, chỉ forecast kết quả ngoài trời hiển thị, một batch theo giờ hẹn, trong deadline. Ghi cảnh báo tùy chọn theo từng kết quả, giữ ranking và eligibility. GET/retry/replay dùng snapshot.
- [ ] Duyệt rollout theo latency, coverage và điều khoản endpoint. Việc lọc hoặc chấm weather cần kiểm chứng chất lượng so với quan sát thực tế trước khi duyệt.

#### 8.6.3. E4c — Vehicle của participant và AI Suggest

- [x] PUT preference actor-only hỗ trợ `travelMode` hai giá trị. Omit giữ, null xóa. Mặc định định tuyến TWO_WHEELER khi thiếu hoặc null. Snapshot dưới khóa vòng. Giữ replay receipt đã commit và quyền khi collection LOCKED.
- [x] AI thêm đề xuất keep/set/clear theo actor, giữ text/audio và qua nhiều lượt, FE review trước PUT. Routes chia batch theo mode, tuân cap hiện có.
- [ ] Đo live Routes theo mode trong phạm vi sử dụng và chi phí đã xác nhận. Benchmark Gemini thật cần mẫu và ngân sách phù hợp. Ghi riêng quyết định rollout. Giữ traffic policy ở backend và ETA theo giờ khởi hành ở E5.

**Exit gate E4:** Phần kỹ thuật và bằng chứng live được theo dõi riêng cho từng nhánh. Evidence không suy diễn sức chứa, tình trạng chỗ trống hoặc bãi đỗ theo loại xe. Phát hành từng tín hiệu khi đạt ngưỡng đã duyệt.

### 8.7. E5 — ETA theo giờ khởi hành dự kiến

**Quyết định 05/12/2026 — Deferred / Not promoted.** Bản bàn giao dùng một lượt tính ETA tại thời điểm gọi Routes, chia batch theo phương tiện của participant. Retry và fallback toàn ma trận vẫn theo policy hiện hành. `scheduledAt` là giờ hẹn dùng cho các bước hiện tại, như kiểm tra mở cửa và forecast khi pilot weather bật. Request Routes của engine không gửi `departureTime`.

**Probe TP.HCM ngày 05/12/2026.** Sáu HTTP request thành công, 36/36 elements dùng được. Khi so 18:00 với 14:00 cùng ngày làm việc, ETA tăng trung vị 3 phút 48 giây với ô tô và 3 phút 30 giây với xe máy. Cả hai mode giữ nguyên thứ tự ba điểm đến theo max ETA. Probe dùng origin cố định, chưa chạy xếp hạng top-K của `fair-pareto-v1` và chưa so với thời gian đi thực tế. Script khảo sát thủ công tại `src/scripts/probe-routes-departure.ts` khi có trong workspace. Chạy `npx ts-node -r tsconfig-paths/register src/scripts/probe-routes-departure.ts` để xem dry-run. Thêm `--live` mới gửi request thật và có thể phát sinh chi phí. Smoke release dùng provider fixture.

**Điều kiện mở lại.** Thu tín hiệu từ các meetup hẹn trước nhiều giờ hoặc giờ cao điểm, đánh giá sai số ETA theo phương tiện và giờ đi bằng các chuyến có quyền sử dụng, đo thay đổi top-K và fairness của engine trên mẫu đại diện, rồi chốt guardrail chi phí và latency trước khi xét pilot. Thiết kế hai lượt và exit gate bên dưới được giữ để tiếp tục khi đủ dữ liệu.

1. [ ] Chốt availability/terms/quota/supported routing preference của Google Routes cho `TWO_WHEELER` ở Việt Nam; beta và chất lượng thực tế được trình bày đúng. `scheduledAt` là giờ đến, không gửi trực tiếp như `departureTime`; không gọi ETA dự báo là cam kết.
2. [ ] Lượt 1 route đầy đủ và ranking baseline. Chọn shortlist lớn hơn top-K, bao gồm phương án đa dạng/fairness theo policy versioned; xác định nguy cơ bỏ sót ứng viên tốt. Mỗi cặp member–place ước lượng `scheduledAt − ETA₁`; do departureTime ở cấp request, thiết kế bucket theo mode/time và batch index mapping, tính cả elements dư.
3. [ ] Nếu departure đã qua dùng now theo policy và ghi trạng thái không còn đủ thời gian ước tính; kiểm tra timestamp và horizon provider. Route origin vẫn là vị trí hiện tại, không giả định là nơi xuất phát ngày mai. Nếu sau này hỗ trợ planned origin phải thiết kế API/quyền/retention riêng.
4. [ ] Áp tổng `routeElementBudget`/attempt/deadline ngoài `providerCallBudget` của Places; tính retries và mọi element của matrix, respect batch limits/SKU. Khi thiếu ngân sách, timeout hoặc không đủ route lượt 2: fallback toàn bộ sang lượt 1 theo version, ghi warning/source; không trộn ETA hai nghĩa trong cùng ranking.
5. [ ] Snapshot departure bucket, phương thức route, requested/effective preference, fallback và version ở mức được phép; replay không gọi provider và không thay đổi snapshot cũ. Chạy shadow và so sánh ranking, coverage shortlist, ETA error với chuyến thực tế có đồng ý, theo mode/horizon/region; đo latency, billed elements và chi phí.

**Exit gate E5:** tests cho bucket/index/mode, near-past, all-or-nothing fallback, limits/retry, incomplete matrix, unknown và privacy; provider contract được kiểm chứng; có evidence chất lượng ETA, hiệu quả shortlist và guardrail chi phí/latency đã thống nhất. Chưa có dữ liệu thực tế hoặc gate không đạt → giữ baseline; không đưa dự báo vào ranking chính.

### 8.8. Bàn giao và release

**Trạng thái ngày 05/12/2026 — bàn giao kỹ thuật local.** Baseline runtime là commit `b12c3c833f22ce6df1ca031ed7705403e22a9a8c`; phần bổ sung trong working tree gồm tài liệu và công cụ/kiểm thử release, không đổi runtime. Phê duyệt release, cấu hình hiệu lực trên đích và triển khai production còn chờ xác nhận.

| Hạng mục | Hành vi đã triển khai | Cấu hình bàn giao kiểm chứng local | Bằng chứng | Gate còn mở | Rollback |
| --- | --- | --- | --- | --- | --- |
| E0 | 4 lượt Places logical, 625 elements/batch ở routing mặc định, target 20 và tối đa 30 candidates. Retry và fallback toàn ma trận khi policy traffic cho phép. Candidate-only giữ đường riêng. | `provider-budget-v1`, hard cap bật trong smoke: 8 Places HTTP, 12 Routes HTTP, 300 elements toàn run, concurrency 1 và deadline 30.000 ms. Mặc định hard cap trong repo là `false`. | Unit/E2E chứa 429, timeout, no-route, cap, retry, deadline và fallback. | Chốt cap và cảnh báo theo tải và chi phí môi trường đích. | Khôi phục bộ cấu hình đã xác nhận, áp dụng cho run mới và kiểm tra accounting. |
| E1a | Một catalog active và taxonomy `google-group-taxonomy-v4-unified`. Cả legacy và `group_preferences` dùng mapping hiện hành. | Hai kiểu request cùng khả dụng, giữ hash và replay theo dữ liệu lưu. | Smoke cả hai kiểu, integration xác nhận 29 active/34 seed và giữ ID khi đổi schema. | Theo dõi coverage thực tế và tương thích client đang triển khai. | Rollback app trong nhóm build đã bỏ phụ thuộc hai cột. Xem thứ tự schema bên dưới nếu cần lùi xa hơn. |
| E1b | `maxTravelSeconds` actor-only, omit giữ, null xóa. | `RECOMMENDATION_E1_TRAVEL_SHADOW_ENABLED=false`. Kết quả công khai theo ranker chính. | Test preference lock/receipt, contract và travel shadow. | Cần đánh giá chất lượng trước khi đưa penalty vào ranking. | Tắt shadow; giữ dữ liệu preference và run cũ. |
| E2 | `all-candidate-budget-shadow-v2` chạy tự động, dữ liệu không so được là UNKNOWN. Giá và budget cá nhân không đi vào ranking phục vụ vote. | Không có cờ budget. Kết quả hiển thị theo ranking chính. | Test parser, shadow và giới hạn provider. [Bằng chứng E2](recommendation_budget_shadow_evidence.md). | Coverage giá theo người, billing và ngưỡng/phê duyệt promotion. | Khi cần, lùi phiên bản ứng dụng/policy tương thích snapshot. |
| E3 | Bán kính cố định quanh medoid trên baseline. `average-adaptive` dùng `average-radius-v1`, bán kính nhập là mức bắt đầu và có thể mở rộng. | `RECOMMENDATION_SEARCH_POLICY=medoid-fixed`. Pilot adaptive chờ duyệt. | Smoke medoid, E2E so ba policy và kiểm tra run đã lưu sau rollback. | Guardrail coverage, latency, cost và phê duyệt pilot. | Về `medoid-fixed`; giữ snapshot run cũ. |
| E4 | Group fit/daylight chỉ shadow hoặc nội bộ pilot. Weather pilot cảnh báo trên kết quả phù hợp. `travelMode` qua manual/AI review, null hoặc chưa khai báo route bằng `TWO_WHEELER`. | Suitability/weather OFF. AI Suggest OFF trong smoke baseline, kiểm chứng riêng bằng Gemini fixture. Mode đã lưu vẫn có hiệu lực. | E2E mixed mode, weather snapshot, rollback E4, AI review/receipt và migration schema. | Duyệt từng pilot, coverage/SKU E4a và điều kiện dùng nguồn weather; đo live routing/chi phí nếu mở rộng pilot. | Tắt suitability/weather, giữ `travel_mode` khi lùi app. |
| E5 | ETA theo giờ khởi hành dự kiến được hoãn. | Routes một lượt đánh giá chính, không gửi `departureTime`. `ROUTES_ROUTING_PREFERENCE=TRAFFIC_UNAWARE`. | Assertion payload trong E2E và probe tại 8.7. | Sai số ETA trên chuyến thật, top-K/fairness và guardrail chi phí/latency. | Tiếp tục pipeline hiện hành. |

Engine version `recommendation-engine-v2`, feature schema `recommendation-features-e1a-v1`. Ranker hiện vẫn dùng strategy của run, mặc định `fair-pareto-v1`. Production config trong code là `recommendation-config-production-v2`, closing policy `closing-policy-off-v1`. Fixture chạy chế độ test thông thường dùng `recommendation-config-dev-v2`. Kết quả test, candidate release và release production được ghi riêng.

#### Kiểm chứng và checklist bàn giao

- [x] Chốt phạm vi và versions từ source. Hai shape recommendation và các semantics API được đối chiếu với [FE integration](fe-integration/fe-api-integration.md).
- [x] Build, typecheck, compile FE types và kiểm tra whitespace pass. Unit 432/432, integration 49/49, E2E 103/103, không skip. Smoke production profile 2/2 luồng hoàn tất. Rollback E3 qua artifact local `127b353` kiểm chứng GET/rank/replay/vote/finalize; rollback E4 tắt hai pilot giữ nguyên kết quả đã lưu, exact retry/replay không gọi provider, vote còn hợp lệ khi vòng active và finalize bị từ chối sau reopen.
- [x] PostgreSQL/PostGIS local mới áp dụng 36/36 migrations; integration kiểm tra hợp nhất taxonomy up/down/up, giữ preference và chặn rollback làm mất travel mode đã lưu.
- [ ] Xác minh artifact, config và migration pending trên đúng database triển khai, cùng phê duyệt release/pilot và các ngưỡng vận hành. Chưa có bằng chứng môi trường đích cho đợt này.

Lệnh, thống kê suite và môi trường kiểm chứng xem [Offline evaluation — Release smoke](recommendation_offline_evaluation.md#release-smoke-doc-13-mục-88).

#### Schema, deploy và rollback

1. Xác định artifact đang chạy, database thực sự mà API và CLI migration dùng, migration pending và bản sao lưu trước khi thay đổi. Có thể kiểm tra chỉ đọc `migrations`, `information_schema.columns` cho `activity_tags.e1_only`, `activity_tags.diverse_only`, `meetup_participants.travel_mode`, cùng ràng buộc enum trên PostgreSQL. Kết quả Neon lịch sử ghi 36/36 và các migration `1792370000000`, `1792380000000`, `1792390000000`, cột `travel_mode` nullable. Workflow Azure dùng PostgreSQL/Redis nội bộ do `compose.prod.yaml` ghim, vì vậy phải kiểm tra độc lập đích Azure.
2. Workflow Azure hiện build image, chạy `migration:run:prod` rồi thay API. Nếu `1792380000000` còn pending và app cũ đọc hai cột rollout, phải chuyển traffic sang build tương thích trước khi drop hoặc dừng các instance cũ trong cửa sổ migration. `1792370000000` thêm tag ổn định; khi down, tag đã được preference tham chiếu có thể chặn xóa. `1792390000000` thêm cột nullable, app E4c cần schema có cột trước khi nhận traffic.
3. Nếu phải rollback, dùng image tương thích và giữ schema khi có thể. App cũ đã bỏ phụ thuộc hai cột taxonomy có thể chạy khi đã drop. App còn đọc hai cột cần migration khôi phục metadata trước; down tái tạo seed đã biết, các tag tùy chỉnh cần đối chiếu riêng. Với vehicle, giữ cột khi rollback app; down chặn nếu có lựa chọn đã lưu. Kiểm tra saved runs qua GET/replay, vote/finalize theo vòng active, và tạo một run mới với config đã phục hồi. Không ghi đè snapshot hoặc tự vote/chốt run cũ.

#### Theo dõi sau release

Đo tỷ lệ thành công bằng success / (success + failure), phân nhóm lỗi provider theo outcome, p95 `recommendation_end_to_end_latency_ms`, `recommendation_provider_http_attempts_total`, `recommendation_provider_route_elements_dispatched_total`, tỷ lệ `recommendation_traffic_fallback_total`, tỷ lệ `RESULT_COUNT_BELOW_REQUESTED_K` trên run COMPLETED và kết quả `recommendation_replay_consistency_total`. Đối chiếu với log tổng hợp `recommendation_pipeline` và warning lưu trên run. Track lỗi weather riêng khi pilot hoạt động. Kiểm tra metric ingestion trên đích. Ngưỡng cảnh báo và cửa sổ so sánh do người chịu trách nhiệm release duyệt. Số đo fixture dùng cho hồi quy kỹ thuật; chi phí thực cần đối chiếu billing.

#### Điểm bàn giao sang 9.1

Mốc đối chiếu cho chọn/đổi giờ và cập nhật recommendation là pipeline đã kiểm chứng tại mục này. Dùng mốc này để bắt đầu thiết kế/phát triển 9.1 sau bàn giao kỹ thuật. E5 hoãn và gate pilot không chặn công việc độc lập ở 9.1. Release production vẫn theo các bước xác minh và phê duyệt ở trên.

## 9. Gói mở rộng Meetup sau cải tiến engine

Mục này theo dõi toàn bộ gói mở rộng Meetup. Thứ tự bàn giao là 9.1–9.4 lịch hẹn và cập nhật gợi ý → 9.5 thông báo và nhắc lịch → 9.6 báo không tham gia sau khi chốt → 9.7 album riêng → 9.8 newsfeed → 9.9 video. Một meetup tiếp tục có một điểm hẹn chính. Xem [tóm tắt tính năng](23_meetup_scheduling_summary.md) và [phạm vi thiết kế FE](24_meetup_scheduling_fe_design.md).

**Trạng thái** — Backend 9.1–9.2 có triển khai local. Tạo poll mặc định tắt. Vote giờ, chốt giờ và đóng sở thích sớm do 9.2 xử lý. Đổi giờ, cập nhật gợi ý và bắt đầu lại từ bình chọn giờ thuộc 9.3. Xếp sau bàn giao Mục 8. Mốc đầu vào là baseline đã kiểm chứng tại Mục 8.8, với E5 Deferred / Not promoted. Experiment chưa đạt gate tiếp tục theo chính sách fallback của Mục 8. Hạng mục này dùng pipeline đã được phép chạy, kể cả khi future ETA còn tắt.

**Phân công đề xuất** — Backend Meetup phụ trách lịch, quyền, deadline, poll và lưu dữ liệu. Backend Recommendations phụ trách kiểm tra giờ trước khi tạo lượt, tính hiệu lực của run và đường chạy cập nhật gợi ý. FE thiết kế bằng dữ liệu mẫu theo [hướng dẫn giao diện](24_meetup_scheduling_fe_design.md), sau đó tích hợp theo hợp đồng đã kiểm chứng. Xem [nghiệp vụ](02_nghiep_vu_va_dac_ta.md#36-chọn-giờ-hẹn-và-cập-nhật-gợi-ý-địa-điểm) và [backlog PB-29/PB-35](04_product_backlog.md).

### 9.1. Dữ liệu lịch và tương thích

1. [x] Chốt hợp đồng tạo meetup theo hai nhánh. Một giờ lưu thẳng vào `scheduledAt`. Từ hai lựa chọn trở lên tạo poll trong cùng transaction và cho `scheduledAt` rỗng đến khi chốt giờ. Kiểm tra thời gian có múi giờ và so sánh theo thời điểm tuyệt đối.
2. [x] Thêm migration theo mô hình `meetup_time_polls`, `meetup_time_options`, `meetup_time_votes`. Ràng buộc lựa chọn cùng poll, phiếu theo cặp thành viên và lựa chọn, và lựa chọn không trùng thời điểm trong poll. Phân biệt hạn bình chọn giờ, hạn preferences theo vòng, hạn mời và hạn vote địa điểm. Hai hạn đầu trùng trong vòng poll đầu tiên. Hạn bình chọn giờ sớm hơn mọi lựa chọn. Hạn nhận thành viên và hạn vote địa điểm được kiểm tra với giờ chính thức khi chốt/đổi giờ. Khi xung đột, host chỉnh các hạn liên quan trong cùng thao tác hoặc chọn giờ khác.
3. [x] Kiểm kê nơi đọc `scheduledAt` trước khi bật nhánh nhiều giờ: danh sách, chi tiết, link preview, notification/event hiện có, truy vấn sắp tới/lịch sử, finish và public port cho Recommendations. Luồng đọc phải thể hiện rõ **đang chọn giờ**. Cập nhật độc giả trước khi cho ghi dữ liệu giờ rỗng. Giữ đường tương thích cho meetup cũ và client hiện tại hoặc giới hạn rollout theo năng lực client đã xác minh.

4. [x] Lưu **hạn phản hồi preferences theo vòng**. Màn hình tạo mới yêu cầu một hạn cho cả hai nhánh. Với một giờ, hạn này chỉ đóng preferences. Với poll, dùng cùng thời điểm để khởi tạo hạn bình chọn giờ và hạn preferences vòng đầu. Hai quyền ghi được kiểm tra độc lập. Hạn phải còn ở tương lai với giờ server và sớm hơn giờ hẹn cố định hoặc lựa chọn poll sớm nhất. Hạn mời và hạn vote địa điểm giữ chức năng riêng. Meetup/client legacy thiếu hạn tiếp tục theo contract hiện tại trong rollout.
5. [x] Công khai hạn của vòng và trạng thái sửa hiệu lực qua projection cho thành viên đủ quyền. Khi thời gian server đạt hạn, PUT mới và xác nhận AI mới bị chặn dù vòng chưa có run. Kiểm tra trong cùng transaction dùng khóa meetup với cập nhật preferences. Exact retry của receipt đã lưu vẫn phát lại kết quả cũ. Hết hạn không tự tạo run và không cần job chuyển trạng thái. Phân biệt hết hạn, kết thúc sớm và `LOCKED` do run.

**Exit gate 9.1** — Migration và rollout/rollback thử trên dữ liệu trộn cũ/mới. Meetup cũ và luồng một giờ còn tương thích. Tạo poll và rollback cùng meetup nhất quán. Tất cả đường đọc xử lý meetup chưa có giờ, kể cả preview công khai, với cùng giới hạn dữ liệu cá nhân hiện có. Kiểm chứng hai nhánh tạo, biên đúng giờ, client omit cùng dữ liệu trộn và projection trạng thái khi hết hạn mà chưa có run.

**Kết quả ngày 07/12/2026.** Gate kỹ thuật backend 9.1 đạt trên Docker local. Áp dụng 37/37 migrations, build/typecheck/FE types pass, 433 unit, 51 integration và 105 E2E pass, không skip. Test kiểm tra rollback toàn bộ khi ghi option lỗi, FK/unique, up/down/up và guard down khi có dữ liệu mới, deadline cạnh tranh với PUT dưới khóa, replay receipt sau hạn, create/read với cờ bật rồi tắt, preview/join link và run bị chặn với 0 Places/Routes calls. AI Suggest/confirmation trên meetup có poll giữ bảng phiếu giờ rỗng. Cổng phát hành Android và production vẫn nằm ở 9.4.

**Lệnh kiểm chứng local.** Dùng PostgreSQL/PostGIS và Redis disposable qua Docker. Đặt `DATABASE_URL`, `DATABASE_DIRECT_URL` và `PREFERENCE_TEST_DATABASE_URL` về PostgreSQL local. Đặt `REDIS_URL` và `PREFERENCE_TEST_REDIS_URL` về Redis local. Chạy `npm run migration:run`, `npm run typecheck`, `npm run build`, `npx tsc --noEmit --strict --skipLibCheck docs/fe-integration/fe-api-types.ts`, `npm test -- --runInBand`, `npm run test:integration`, `npm run test:e2e -- --runInBand` và `git diff --check`. Chạy integration rồi E2E khi dùng chung Redis. Nếu `.env` local chọn policy tâm trung bình, bật hard cap E0 và khai báo đủ giới hạn trước khi khởi động fixture. Fixture dùng HTTP Places/Routes và Gemini giả lập. Ca poll bật cờ trong test rồi tắt để kiểm tra dữ liệu đã lưu vẫn đọc được.

**Migration và rollback 9.1.** Migration `1792400000000` thêm ba bảng và `preference_deadline_at`, mở nullable cho giờ meetup chưa chốt. Giữ dữ liệu giờ và run hiện có. Triển khai build đọc được giờ rỗng trước khi bật ghi poll. Trong đợt này giữ `MEETUP_TIME_POLL_CREATION_ENABLED=false`. Khi rollback vận hành, tắt ghi poll mới và giữ reader/schema có thể đọc dữ liệu đang chờ. Down migration chạy được khi chưa có poll, giờ rỗng hoặc deadline đã lưu; nếu có dữ liệu mới thì guard từ chối để bảo toàn dữ liệu. Không chạy down để lùi một app cũ trong lúc database còn meetup giờ rỗng.

### 9.2. Bình chọn giờ và host chốt giờ

1. [x] Cho thành viên `accepted` chọn, sửa hoặc bỏ lựa chọn trước hạn, kể cả người vào bằng link. Kiểm tra membership, thời gian trên server và ID lựa chọn trong transaction. Việc join và trả lời poll là hai thao tác độc lập. Phiếu giờ do thành viên chọn tường minh. Phần vote giờ trên FE không có AI Suggest và chỉ gửi thao tác poll qua luồng vote giờ.
2. [x] Thêm thao tác host chốt một lựa chọn sau hạn. Cho chọn giờ hợp lệ còn ở tương lai khi số phản hồi bằng 0. Ghi `scheduledAt` và đóng poll cùng transaction. Trả trạng thái hết hạn nếu mọi lựa chọn đã qua. Đổi giờ sau khi chốt poll dùng thao tác sửa giờ, giữ lịch sử poll đã đóng.
3. [x] Chặn mọi đường tạo run cần giờ hẹn trước khi mở vòng sở thích, giữ ngân sách hoặc gọi provider. Bảo vệ cả trường hợp client gọi API trực tiếp. Tạo lượt gợi ý là thao tác riêng do host chủ động sau khi có giờ.

4. [x] Run mới chỉ bắt đầu khi đã có giờ hẹn chính thức và cửa sổ preferences đã hết hạn hoặc được host đóng sớm. Áp dụng trước khi giữ ngân sách/gọi provider, cùng khóa vòng hiện hành; giữ đường exact retry của run đã tạo. Với meetup legacy thiếu hạn, giữ điều kiện chạy hiện tại.
5. [x] Thêm lệnh host **Kết thúc thu thập sớm** trước hạn, với xác nhận rõ rằng các thành viên mất quyền gửi hoặc chỉnh sửa preferences ngay. Kiểm tra quyền, lifecycle và `expectedRound` dưới khóa meetup. Khi poll còn mở, host gửi thêm `optionId` và có thể chỉnh `invitationDeadlineAt` hoặc `voteDeadlineAt` theo cùng quy tắc chốt giờ. Backend chốt giờ, đóng poll và đóng preferences trong cùng transaction. Khi đã có giờ chính thức, body chỉ có `expectedRound`. Lưu mốc đóng thực tế riêng với các hạn đã công bố. Hạn nhận thành viên và hạn vote địa điểm tiếp tục theo cấu hình hiện hành hoặc giá trị host chủ động chỉnh. Cả chốt giờ và đóng sớm tạo 0 run và 0 lời gọi provider. Host bấm **Tìm địa điểm** riêng.
6. [x] Tại `now >= timePoll.deadlineAt`, poll chưa chốt dùng lệnh `finalize` thông thường. Retry kết hợp đúng thao tác, vòng, lựa chọn và các hạn gửi kèm vẫn trả quyết định đã lưu sau deadline. Request đổi quyết định bị từ chối. Request của vòng trước sau reopen trả `PREFERENCE_ROUND_MISMATCH`. Reopen thu tiếp sở thích với hạn mới và giữ giờ chính thức, lựa chọn, phiếu và lịch sử poll.

**Exit gate 9.2** — E2E qua link và lời mời đích danh đạt. Các ca quyền, nhiều lựa chọn, sửa/xóa phản hồi, retry, đúng biên deadline, xung đột vote–chốt, hai thiết bị chốt đồng thời, không có phản hồi, và vào muộn trong hạn mời đều được kiểm chứng. Chặn tạo run trước khi chốt giờ với **0 lời gọi Places/Routes**. Chốt giờ cũng tạo **0 lời gọi** tự động. Kiểm chứng run trước hạn bị từ chối với 0 call; organizer đóng sớm rồi chạy được, participant không có quyền đóng, PUT/confirm cạnh tranh với thao tác đóng, retry cũ sau reopen và receipt đã commit. Diễn tập lỗi run sau đóng, giữ nguyên mốc hết hạn/đóng sớm trong dữ liệu.

**Kết quả 07/12/2026.** Gate kỹ thuật 9.2 đạt trên PostgreSQL/PostGIS và Redis Docker local với Places/Routes/Gemini fixture. Build, typecheck và compile FE types pass. Unit 436, integration 53, E2E 106 pass, không skip. Kiểm tra phiếu qua link và lời mời, vào muộn, projection theo quyền, số phiếu khi membership đổi, tranh chấp vote/chốt, retry chốt, chốt khi không có phiếu và bảo toàn poll sau chốt. Early close kiểm tra PUT/AI confirmation đang chờ khóa, retry receipt, lưu mốc khi run lỗi, reopen và request cũ. Với poll còn mở, fixture E2E kiểm tra đóng cả hai cửa sổ, request cạnh tranh với vote, PUT và finalize, exact retry, conflict khi đổi quyết định và giờ chính thức trong snapshot của run tiếp theo. Unit kiểm tra retry sau hạn và request đến đúng biên deadline. Integration buộc lỗi ở lần ghi meetup sau khi ghi quyết định poll để kiểm tra rollback cả hai. Chốt giờ và đóng sớm không tạo run hay gọi provider. Một thao tác tìm sau chốt giờ tạo run với snapshot giờ đã chốt. Exact retry trả cùng run.

**Lệnh tái lập.** Dùng cùng kết nối và lệnh local ở 9.1. Chạy integration trước E2E khi cùng dùng Redis. Migration local có 38/38 bản ghi. Kiểm thử integration chạy up/down/up khi chưa có quyết định và xác nhận down bị từ chối sau khi chốt. Demo Android và phát hành production thuộc 9.4.

**Migration và rollback 9.2.** `1792410000000` thêm mốc đóng sớm trên meetup và thông tin chốt, khóa ngoại lựa chọn và dấu nhận dạng retry trên poll. Chốt và đóng sớm kết hợp dùng lại các cột của migration này. Down từ chối nếu đã có quyết định chốt hoặc mốc đóng sớm còn lưu. Giữ reader và guard 9.2 khi rollback bằng cách tắt nhánh tạo poll. App 9.1 chưa đọc được mốc đóng sớm, vì vậy lùi app trong lúc có vòng đóng sớm có thể mở lại quyền ghi. Giữ schema và build tương thích khi còn dữ liệu này. Tạo poll vẫn mặc định tắt.

**Handoff FE.** Dùng hai khu vực riêng **Bình chọn giờ** và **Sở thích**, mỗi khu vực có thao tác lưu và retry riêng. Doc FE ghi contract HTTP, projection phiếu theo actor/tổng theo organizer, các trạng thái và cách tải lại sau mất response. [Hướng dẫn FE 9.2](fe-integration/fe-api-integration.md#mục-92--bình-chọn-giờ-chốt-giờ-và-đóng-preferences-sớm)

### 9.3. Lưu giờ mới, cập nhật gợi ý và bắt đầu lại

**Trạng thái** — Backend và contract FE đã triển khai local. Mục này có hai lựa chọn độc lập cho host trước khi chốt địa điểm, trên cùng một `meetupId`. Demo Android và rollout thuộc 9.4.

| Host chọn | Lịch và dữ liệu đầu vào | Khi nào chạy engine? |
| --- | --- | --- |
| **Cập nhật gợi ý** | Dùng giờ chính thức hiện tại hoặc giờ mới do host lưu. Có thể dùng lại input đã đóng hợp lệ, hoặc mở một vòng sở thích để sửa trên dữ liệu đã lưu. | Host bấm **Cập nhật gợi ý**. Nếu meetup chưa có run, nút vẫn là **Tìm địa điểm**. |
| **Tạo mới** (bắt đầu lại từ bình chọn giờ) | Host mở poll mới với ít nhất hai lựa chọn tương lai và một hạn phản hồi chung. Thành viên vote lại và gửi input sở thích mới. | Host chốt giờ, cửa sổ sở thích đóng, rồi bấm **Tìm địa điểm**. Dùng cùng API tạo recommendation run như lần đầu. |

#### 9.3a. Đổi giờ trực tiếp và cập nhật gợi ý

1. [x] Thêm thao tác **Lưu giờ** dành cho organizer, tách khỏi sửa title/mô tả. Dưới khóa meetup dùng chung với vote/finalize, yêu cầu đã có giờ chính thức, meetup còn `inviting` hoặc `choosing`, giờ mới ở tương lai và các hạn tương thích. Thao tác vẫn khả dụng sau hạn mời. Có thể chỉnh hạn mời hoặc hạn vote địa điểm khi xung đột. Hạn vote địa điểm giữ semantics omit/giá trị/`null`. Cùng thời điểm tuyệt đối thì giữ revision. Khóa đổi giờ từ `selected` và các trạng thái đã đóng. Nếu PATCH legacy còn nhận `scheduledAt`, cho đi qua cùng quy tắc revision và giữ điều kiện của API cũ.
2. [x] Lưu giờ và revision lịch trong cùng transaction. Run chụp cả giờ và revision. So revision trong GET và dưới khóa khi vote/chốt, kể cả `18:00 → 21:00 → 18:00` hay worker hoàn tất muộn. Lưu giờ tạo 0 run và 0 lời gọi provider. Giữ snapshot, phiếu theo `runId` và poll cũ. Run legacy thiếu revision áp dụng chính sách migration có chứng cứ. Run chưa xác minh vẫn đọc/replay lịch sử và bị chặn vote/chốt.
3. [x] Khi host bấm **Cập nhật gợi ý**, dùng lại route tạo run. Đề xuất thêm dữ liệu nhận diện lệnh cập nhật và revision kỳ vọng. Retry đúng key/payload đọc run đã ghi kể cả khi lịch đổi tiếp. Dưới khóa, kiểm tra revision, quyền, input đã đóng và hạn vote địa điểm còn hiệu lực hoặc đã được bỏ. Nếu run trước còn `RUNNING`, chờ terminal hoặc recover quá hạn theo cơ chế hiện có. Nếu cần tăng vòng từ vòng đã khóa, thực hiện trong cùng transaction giữ chỗ run mới, dùng lại input đã đóng. Nếu host chủ động reopen để cho sửa, đặt hạn mới, giữ dữ liệu đã nhập và chờ hết hạn hoặc đóng sớm.
4. [x] Pipeline bắt đầu từ tìm ứng viên với cùng meetup và giờ mới. Giữ policy đã phát hành cho opening, closing risk, weather, ETA, cap/retry/fallback theo Mục 8. Run mới có ID và phiếu địa điểm riêng. Lỗi provider giữ giờ đã lưu, giải phóng khóa run phù hợp và giữ mốc đóng sở thích để host có thể thử lại. Khi chưa có run, giữ luồng **Tìm địa điểm** hiện hành. E5 tiếp tục Deferred.

#### 9.3b. Bắt đầu lại từ bình chọn giờ

1. [x] Hiển thị nút **Tạo mới** cho organizer trong phần gợi ý của meetup. Nút mở form thiết lập đợt mới để host nhập các khung giờ và hạn phản hồi từ đầu. Khi host xác nhận, gọi lệnh mở đợt phản hồi mới trên meetup đã có giờ chính thức, còn trước khi chốt địa điểm. Tái sử dụng validation tạo poll của 9.1 và quy tắc chốt/đóng sớm của 9.2. Gửi ít nhất hai lựa chọn tương lai, hạn phản hồi chung, định danh retry và phiên bản kỳ vọng. Chốt shape HTTP/OpenAPI khi triển khai. Đề xuất cho MVP chờ run `RUNNING` hoàn thành hoặc recover quá hạn trước khi mở đợt, dùng lại cơ chế 9.2.
2. [x] Mở đợt dưới khóa meetup trong một transaction. Tạo poll và vòng sở thích mới, chuyển lịch hiệu lực sang chờ chốt (`scheduledAt = null`), tăng revision và vô hiệu run cũ cho vote/finalize ngay sau commit. Meetup, thành viên, lời mời và lịch sử vẫn giữ cùng ID. Hai khu vực FE tiếp tục lưu độc lập. Lệnh mở đợt tạo 0 run và 0 lời gọi provider. Retry đúng key/payload trả đợt đã tạo, key cũ với payload khác trả conflict. Double-tap với key khác và cùng phiên bản kỳ vọng chỉ mở một đợt. Request của đợt cũ đến muộn không được mở tiếp, vote nhầm poll hay ghi vào sở thích mới.
3. [x] Cho nhiều poll lịch sử trên cùng meetup và chỉ một poll của đợt hiện hành. Thay unique một poll/meetup bằng ràng buộc theo đợt, giữ FK option/vote cùng poll. Dùng một định danh đợt ổn định để phân biệt đợt mở qua **Tạo mới** với reopen sở thích trong cùng đợt. Tách input explicit theo đợt, gồm tag/level, budget, max travel và travel mode. Màn hình đợt mới bắt đầu với input meetup chưa nhập. Backend chỉ sử dụng explicit của đợt mới. Áp profile fallback cho tag theo contract lần đầu. Budget và max travel chưa khai báo giữ trống, phương tiện chưa khai báo dùng mặc định engine hiện hành. Giữ lịch sử input actor-only và ràng buộc xác nhận AI với đúng đợt. Giữ cơ chế latest receipt và kiểm tra draft/PUT theo đúng đợt/vòng. Chọn persistence tối thiểu đáp ứng lịch sử và privacy, tránh tạo workflow riêng.
4. [x] Tái sử dụng vote giờ, finalize và close-early trên poll/vòng hiện hành. Gắn danh tính đợt vào các lệnh có thể đến muộn, gồm cả PUT sở thích, AI Suggest/confirm, vote giờ và chốt. Dữ liệu API của client cũ giữ hành vi trên meetup/vòng tương thích. Ở đợt mới, mutation thiếu định danh mà có thể ghi nhầm đợt phải bị từ chối với hướng tải lại rõ ràng. Receipt đã commit chỉ replay theo contract và không ghi sang đợt mới.
5. [x] Sau khi chốt giờ mới và sở thích đã đóng, host chủ động gọi `POST …/recommendation-runs` hiện có. Run mới chỉ dùng lịch và input hiệu lực của đợt mới. Giới hạn tối đa một run hiệu lực mỗi meetup và một lần giữ chỗ đang chạy theo khóa meetup. Trong lúc đang thu lại có thể có 0 run hiệu lực. Phiếu giờ, sở thích lịch sử, run và phiếu quán cũ giữ riêng. Nếu tạo run lỗi, giữ giờ đã chốt và khôi phục khóa theo chính sách hiện hành.

**Contract backend.** `PATCH …/schedule` lưu lịch và trả detail. `POST …/start-new` yêu cầu `Idempotency-Key` UUID v4, trả định danh poll và đợt đã mở. Khi đợt lớn hơn 1, vote/chốt giờ gửi `expectedCollectionCycle`, PUT và AI Suggest/confirm gửi thêm `expectedPreferenceRound`. Tạo run trên đợt mới dùng cả hai trường và `expectedScheduleRevision`. Nhánh cập nhật gửi ba trường đó cùng `refresh: true`. Mở poll mới dùng chung `MEETUP_TIME_POLL_CREATION_ENABLED`, mặc định tắt. [Contract FE](fe-integration/fe-api-integration.md#mục-93--đổi-giờ-cập-nhật-gợi-ý-và-tạo-mới)

**Migration và rollback 9.3.** `1792420000000` backfill meetup revision 0, đợt 1 và poll cũ thuộc đợt 1. Run trước migration thiếu snapshot revision chỉ đọc/replay lịch sử. Tạo đợt mới chuyển input và latest receipt sang `meetup_preference_history` trong cùng transaction với poll và meetup. Rollback giữ schema nếu đã có revision mới hoặc dữ liệu nhiều đợt. Thứ tự triển khai và guard down nằm trong [handoff BE](11_backend_integration_handoff.md).

**Exit gate 9.3** — Kiểm chứng cả hai lựa chọn trên PostgreSQL/Redis local với provider fixture. Nhánh cập nhật bao phủ chưa có run, run đã vote, run đang chạy, đổi lặp hoặc đổi về giờ ban đầu, deep link cũ, hạn vote địa điểm và ca quán đóng cửa khi đổi 18:00 sang 21:00. Nhánh bắt đầu lại bao phủ meetup giờ cố định và meetup có poll cũ, chốt sau hạn và đóng sớm, input explicit mới không lấy từ đợt cũ, fallback, lịch sử actor-only, draft/receipt cũ, request đến muộn và đúng poll. Cả hai cần chứng minh quyền host, race nhiều thiết bị với vote/chốt, exact retry/double-tap, rollback khi ghi lỗi, không có run hay lời gọi provider lúc lưu giờ/mở đợt, chỉ một run hiệu lực, snapshot đúng giờ/đợt và phiếu địa điểm tách theo run. Kiểm tra run mới lỗi vẫn giữ giờ đã chốt, cùng migration/backfill và rollback trên dữ liệu cũ/mới.

**Bằng chứng local 07/12/2026.** Build, typecheck, compile FE types và `git diff --check` pass. PostgreSQL/Redis Docker với provider fixture chạy 436 unit, 54 integration và 109 E2E, không skip. Migration `1792420000000` lên thành công và integration kiểm tra up/down/up trước khi có dữ liệu versioned, guard down sau khi có revision/đợt mới, cùng rollback poll và lịch sử sở thích khi ghi lỗi. E2E kiểm chứng 0 provider calls khi lưu giờ/mở đợt, ABA, worker hoàn tất muộn, ca quán đóng 20:00, retry cùng run, phiếu tách theo run, cạnh tranh chốt địa điểm, hai cách chốt poll mới, replay AI receipt và giữ lịch khi run thất bại. Gate backend và contract FE đạt trên local. Demo UI Android và rollout vẫn ở 9.4.

**Tái lập.** Dùng các kết nối Docker local như 9.1, áp migration bằng `npm run migration:run`. Chạy `npm run typecheck`, `npm run build`, `npx tsc --noEmit --strict --skipLibCheck docs/fe-integration/fe-api-types.ts`, `npm test -- --runInBand`, `npm run test:integration`, `npm run test:e2e -- --runInBand` và `git diff --check`. Chạy integration và E2E tuần tự. Fixture HTTP bật nhánh poll trong phạm vi test.

### 9.4. Bàn giao và phát hành

1. [ ] Cập nhật OpenAPI, DBML, handoff BE, tài liệu FE integration và thông số backlog sau khi hợp đồng được triển khai, với dữ liệu thử và kịch bản rollback. Đưa trạng thái UI và bản copy vào review trên hai vai trò theo Doc 24.
2. [ ] Chạy lint, build, unit, integration PostgreSQL và E2E bằng provider fixture. Demo hai luồng trên Android, bao gồm link mở, gợi ý hết hiệu lực, cập nhật theo giờ mới và thao tác **Tạo mới** với poll/vòng sở thích mới. Kiểm request/revision trong log để xác minh không phát sinh chi phí provider từ thao tác lưu giờ.
3. [x] Diễn tập tắt nhánh tạo poll trong khi vẫn có meetup đang bình chọn. Giữ đường đọc và xử lý an toàn poll đã tồn tại. Bản backend yêu cầu giờ khác `null` chỉ có thể quay lại sau khi đã xử lý dữ liệu đang chờ theo phương án rollback đã thử.

4. [ ] Kiểm thử FE hai luồng tạo mới cùng hạn phản hồi, màn hình có hai phần độc lập **Bình chọn giờ** và **Sở thích**, trạng thái lưu riêng, xác nhận đóng sớm và recovery sau reconnect. Phần sở thích hỗ trợ nhập tay và tùy chọn AI Suggest có review/confirm. Kiểm thử FE và API bảo đảm nhập hoặc xác nhận bản nháp AI không tạo phiếu giờ, kể cả khi nội dung có nhắc giờ. Giữ compatibility cho client/meetup chưa có hạn. Đồng bộ OpenAPI, FE types và mã lỗi theo API thực tế khi triển khai.

**Exit gate 9.4 — Còn mở.** Cần demo Android trên hai vai trò, review copy/trạng thái và kiểm chứng đường reconnect/deep link trên build thực tế. Lint toàn repo cũng còn lỗi. Chỉ bật nhánh nhiều giờ sau khi bản Android được phát hành có thể đọc và xử lý đầy đủ meetup chưa có giờ.

| Hạng mục | Phiên bản và môi trường | Kết quả / bằng chứng |
| --- | --- | --- |
| Baseline 9.1–9.3 | `5e06f8b`, `e1abde8`, `04d7711`; checkout `04d7711` với thay đổi 9.4 trong working tree | Đối chiếu contract thật: API 33, BE-33, vote/chốt giờ, đóng sớm, AI preference, đổi giờ, refresh và `POST …/start-new`. OpenAPI được tạo trong E2E và kiểm tra route, header và scope. DBML khớp schema hiện hành. |
| Backend | PostgreSQL/PostGIS + Redis Docker; Places, Routes và Gemini fixture | Build, typecheck, compile FE types, `git diff --check`, 436 unit, 54 integration, 110 E2E pass. Dùng DB và số đếm fixture để xác nhận 0 run/0 Places–Routes calls cho Lưu giờ, Tạo mới, chốt và đóng sớm. E2E xác minh đúng snapshot giờ/revision/đợt/vòng, stale run và replay. |
| Rollback bằng cờ | HTTP fixture trên Docker | Tạo poll rồi tắt cả đường mở poll lúc tạo meetup và `start-new`. Hai thao tác mở mới nhận `MEETUP_TIME_POLL_UNAVAILABLE`. Poll có sẵn giữ detail và preview `PENDING`, người mới vẫn tham gia qua link hợp lệ, vote và host chốt được. Luồng giờ cố định vẫn chạy recommendation. Integration kiểm tra guard down và bảo toàn dữ liệu. |
| Schema DB Neon | `.env` theo datasource migration | `1792400000000` đã có. Áp `1792410000000` và `1792420000000` trong một transaction, 37 → 39 migration. Xác minh đủ 9 cột đối chiếu và 0 pending. Đây là mốc schema. Phát hành backend/Android và trạng thái runtime chưa được xác minh. |
| Lint toàn repo | Chạy kiểm tra trên workspace, không auto-fix | Baseline trước thay đổi 9.4 có 1.931 lỗi và 76 cảnh báo. Gate lint vẫn mở. |
| Android | Chưa tìm thấy checkout hoặc APK/AAB trong workspace, `adb devices` trống | Chờ artifact/checkout và thiết bị hoặc emulator. Checklist hai vai trò nằm trong [Doc 24](24_meetup_scheduling_fe_design.md#ma-trận-nghiệm-thu-android-94). |
| Rollout | `.env.example` giữ cờ `false` | Cờ được đặt `false` riêng cho lần kiểm thử; fixture chuyển trạng thái trong ca rollback. Giữ nguyên `.env` hiện có. Demo Android, review UI và xác nhận build đã phát hành là điều kiện trước bước bật poll. |

**Tái lập local.** Trỏ `DATABASE_URL`, `DATABASE_DIRECT_URL`, `PREFERENCE_TEST_DATABASE_URL`, `REDIS_URL` và `PREFERENCE_TEST_REDIS_URL` về Docker test. Đặt `MEETUP_TIME_POLL_CREATION_ENABLED=false` ở process test. Chạy `npm run migration:run`, `npx eslint "src/**/*.ts" "test/**/*.ts"`, `npm run typecheck`, `npm run build`, `npx tsc --noEmit --strict --skipLibCheck docs/fe-integration/fe-api-types.ts`, `npm test -- --runInBand`, `npm run test:integration`, `npm run test:e2e -- --runInBand` và `git diff --check`. Chạy integration rồi E2E khi cùng dùng DB/Redis. Ca riêng dùng `recommendation-runs.e2e-spec.ts -t 'publishes the final scheduling routes|gates a new run on official time'` sau `--runInBand`. Quy trình phát hành và rollback nằm trong [handoff BE](11_backend_integration_handoff.md#bàn-giao-schema-và-rollout-lịch-meetup-94).

### 9.5. Thông báo lịch và nhắc trước buổi gặp

**Phụ thuộc** — 9.4, transactional outbox, BullMQ và FCM. Meetups phát sự kiện lịch theo thay đổi nghiệp vụ. Chat ghi delivery cùng transaction lưu tin nhắn. Backend phụ trách lập lịch nhắc, xử lý retry và gửi FCM.

1. [x] Phát sự kiện sau commit cho giờ vừa chốt và giờ đã đổi. Nội dung phân biệt hai trường hợp. Payload deep link về chi tiết meetup. FE tải lại trạng thái hiện tại khi mở từ push. Tránh gửi thêm push cập nhật chung cho cùng một thao tác đổi giờ.
2. [x] Sau khi chốt địa điểm, dùng outbox để đăng ký một job nhắc trước 30 phút theo `meetupId` và revision lịch. Nếu chốt trong cửa sổ 30 phút, dùng push chốt địa điểm và bỏ lần nhắc riêng. Đặt khóa và lưu trạng thái giao để retry/worker chạy đồng thời không chủ động gửi lại lần nhắc đã giao thành công.
3. [x] Tại thời điểm gửi, đọc trạng thái meetup, giờ hiện tại, revision và danh sách `accepted`. Bỏ job khi revision đã cũ, meetup hủy/kết thúc, địa điểm chưa chốt hoặc giờ gặp đã qua. Loại người đã `left` hoặc bị loại. Dùng cơ chế đọc lại làm lớp bảo vệ khi job cũ vẫn còn trong queue.

4. [x] Bổ sung push FCM cho **Chat meetup** và **Chat trực tiếp** bên cạnh Socket hiện có. Chat meetup gửi đến thành viên đang `accepted` và còn quyền đọc chat, trừ người gửi. Chat trực tiếp chỉ gửi đến người nhận còn quyền đọc cuộc trò chuyện. Socket vẫn đồng bộ tin nhắn cho người gửi theo contract cũ. Ghi push delivery trong cùng transaction lưu tin, dùng ID delivery riêng cho mỗi kênh và liên kết qua `messageId`. Retry cùng `clientMessageId` giữ cùng tin và delivery. Dùng lại Outbox Worker/BullMQ/FCM, kiểm quyền trước khi gửi để loại người đã rời hoặc mất quyền trong lúc chờ. Dùng nội dung thông báo chung và ID cần cho điều hướng. FE mở đúng chat, tải HTTP history và dedup theo `messageId` khi nhận cả hai kênh.

**Bằng chứng backend.** `meetup.aggregate.spec.ts` và `meetup-outbox.spec.ts` kiểm tra biên 30 phút, chốt poll, đổi giờ theo API lịch và đường legacy, sửa hạn và hủy. `scheduling-push.integration-spec.ts` dùng PostgreSQL/Redis thật và FCM giả để kiểm tra rollback, một nhắc theo revision, enqueue thất bại và restart, claim cạnh tranh, lỗi một phần và token bị thu hồi. `chat-favorites-admin.integration-spec.ts` kiểm chứng rollback lưu tin và người rời bị loại khỏi fan-out. HTTP E2E kiểm tra outbox chốt giờ và retry của chat trực tiếp. Test dispatcher kiểm tra người nhận, ID điều hướng và payload tối thiểu.

**Lệnh tái lập.** Trỏ `DATABASE_URL`, `DATABASE_DIRECT_URL`, `PREFERENCE_TEST_DATABASE_URL`, `REDIS_URL` và `PREFERENCE_TEST_REDIS_URL` về test local. Đặt `FIREBASE_ENABLED=false`, giữ mặc định `MEETUP_TIME_POLL_CREATION_ENABLED=false`; ca HTTP bật poll trong fixture. Nếu cấu hình tâm trung bình được dùng, bật cap E0 và khai báo các giới hạn hữu hạn. Chạy `npm run migration:run`, `npm run typecheck`, `npm run build`, `npx tsc --noEmit --strict --skipLibCheck docs/fe-integration/fe-api-types.ts`, `npm test -- --runInBand`, `npm run test:integration`, `npm run test:e2e -- --runInBand` và `git diff --check`. Chạy hai suite dùng DB/Redis lần lượt. Có thể chạy riêng `npm run test:integration -- scheduling-push.integration-spec.ts`.

**Kết quả ngày 08/12/2026.** Baseline `04d7711` và working tree 9.5. Typecheck ứng dụng, build, compile FE types và `git diff --check` đạt. Unit 445/445, integration 62/62, HTTP E2E 110/110. AppModule local khởi động với outbox worker ready và Firebase tắt. Fixture đặt cap E0: 8 Places attempts, 16 Routes attempts, 2.500 Routes elements, concurrency 1 và deadline 30 giây. Typecheck mở rộng toàn bộ source/test ghi nhận 120 lỗi ở mã cũ. ESLint chế độ kiểm tra ghi nhận 1.893 lỗi và 75 cảnh báo. Suite push local chạy riêng với `--detectOpenHandles` đạt 8/8.

**Migration và release.** Migration `1792430000000` thêm thời điểm đến hạn và trạng thái giao theo thiết bị, đã áp dụng trên Neon. Migration `1792440000000` đổi tên bảng giao thành `notification_deliveries` và giữ các bản ghi, khóa, claim hiện có. Đã áp dụng `1792440000000` trên Neon `public`, xác minh tên mới, khóa chính, FK và 0 migration chờ. Kiểm chứng sau migration đạt unit 448/448, integration 64/64 và HTTP E2E 110/110. Integration gồm ca đổi tên hai chiều giữ ID vật lý của bảng, dữ liệu giao, claim, unique key và FK cascade. Suite push 10/10 kiểm tra BullMQ, gửi giả theo đúng người nhận, hai luồng Socket chat và retry nhắc lịch. Smoke Neon chạy `TrackPushDelivery` trên bảng đã đổi tên, kiểm tra kết quả từng thiết bị và xác nhận rollback toàn bộ dữ liệu thử. [Thứ tự release và rollback](11_backend_integration_handoff.md#bàn-giao-push-lịch-và-chat-95).

**Exit gate 9.5 — còn mở.** Phát hành phụ thuộc 9.4 và kiểm chứng Android. Kiểm chứng push chốt giờ, đổi giờ và hủy mở đúng màn hình. Hai lần xử lý cùng sự kiện chỉ đăng ký một job. Job cũ bị bỏ qua khi lịch đổi hoặc meetup bị hủy/kết thúc. Ca chốt sát giờ dùng một push chốt địa điểm. Worker retry bình thường và không gửi cho thành viên đã rời tại thời điểm lấy người nhận. Khi 9.6 hoàn tất, xác minh lại ca rời sau khi chốt bằng E2E. Với chat, kiểm chứng realtime giữ hành vi hiện có, push meetup đến đúng thành viên hợp lệ trừ người gửi và push trực tiếp chỉ đến người nhận. Kiểm thử rollback lưu tin, retry gửi tin và retry worker, ca người nhận mất quyền trước khi giao, payload tối thiểu, mở đúng cuộc trò chuyện và dedup Socket/push trên FE.

### 9.6. Báo không tham gia sau khi chốt địa điểm

**Phụ thuộc** — 9.5, membership và quyền vị trí realtime hiện có. Backend Meetup sở hữu chuyển trạng thái. Backend vị trí và thông báo kiểm tra quyền theo membership mới.

1. [ ] Mở thao tác tự rời cho thành viên `accepted` ở `selected`. Giữ các ràng buộc khác của host và các trạng thái đã đóng. Tái sử dụng `left`, `leftAt` và sự kiện thay đổi thành viên, với xử lý an toàn khi gửi lại lệnh. Giữ địa điểm và snapshot của lượt đã chốt.
2. [ ] Sau commit, cập nhật số người cho host và thông báo trạng thái cho phiên của người rời. Thu hồi quyền đọc/gửi vị trí theo meetup, kể cả kết nối mở từ trước. App dừng gửi theo phiên meetup và xóa marker liên quan. Kiểm quyền phía server cho các yêu cầu và fanout tiếp theo. Chế độ chia sẻ với bạn bè tuân cài đặt riêng.
3. [ ] Áp dụng `left` cho việc nhận nhắc lịch và quyền vào album theo tư cách thành viên. Luồng tham gia lại bằng link cũ tiếp tục bị chặn. Rà soát quyền chat/lịch sử theo chính sách hiện hành của từng tính năng.

**Exit gate 9.6** — Android demo rời khi đã chốt và bản đồ đang mở. Host thấy số người giảm, địa điểm đã chọn giữ nguyên. Tài khoản đã rời không gửi/nhận vị trí theo meetup từ kết nối cũ hoặc mới, không nhận nhắc lịch và không vào lại bằng link cũ. Kiểm thử quyền của host, retry, kết thúc/hủy đồng thời và chia sẻ vị trí với bạn bè theo cài đặt riêng.

### 9.7. Album Khoảnh khắc riêng theo meetup

**Phụ thuộc** — 9.6, quyền thành viên, lịch sử meetup và storage riêng tư. Bàn giao album riêng trước khi mở newsfeed.

1. [ ] Tạo `moment_posts` liên kết meetup và tác giả, lưu nội dung/caption, quyền xem và thời điểm đăng/xóa. Tạo `moment_attachments` cho từng tệp với thứ tự, loại, khóa lưu trữ và metadata. Bản đầu hỗ trợ bài chữ, nhiều ảnh hoặc cả hai. Dữ liệu bài được đọc từ tab Khoảnh khắc và từ lịch sử của meetup đã kết thúc.
2. [ ] Thành viên `accepted` có quyền đọc/đăng, kể cả khi mở lại meetup đã kết thúc. Người đăng xóa bài của mình. Thành viên đã rời/bị loại mất quyền album theo membership. Kiểm quyền ở chi tiết bài, danh sách và trước khi cấp URL tài nguyên riêng tư có hạn.
3. [ ] Đặt giới hạn số tệp, dung lượng và loại ảnh, kiểm tra phía server. Chỉ công bố bài khi toàn bộ tệp đã sẵn sàng. Xử lý retry mà không nhân đôi bài hoặc ảnh. Khi upload lỗi một phần hoặc bài bị xóa, dọn tệp bằng cơ chế có retry và ẩn bài đã xóa ngay khỏi các đường đọc.

**Exit gate 9.7** — Demo bài chữ, bài nhiều ảnh, đăng lại sau lỗi, xóa bài và mở album từ lịch sử. Kiểm tra người ngoài, người chỉ được mời, người đã rời và người bị loại không đọc được bài hay xin URL mới. Upload lỗi giữa chừng không làm xuất hiện bài dở dang và tệp thừa được dọn. URL đã cấp hết hạn theo chính sách lưu trữ.

### 9.8. Newsfeed và tương tác bạn bè

**Phụ thuộc** — 9.7, friendship/block. Album và feed hiển thị cùng bài đăng.

1. [ ] Mặc định bài chỉ dành cho thành viên meetup. Tác giả chọn theo từng bài nếu muốn mở rộng tới bạn bè của mình. Kiểm tra tình bạn hiện tại và quyền chặn ở feed, chi tiết bài, media và thao tác tương tác. Feed có phân trang ổn định. Bạn bè được xem bài chỉ thấy nội dung được chia sẻ, quyền mở meetup hoặc album vẫn kiểm tra riêng.
2. [ ] Thêm `moment_reactions` và `moment_comments`. Một lượt thích mỗi tài khoản mỗi bài. Kiểm quyền khi đọc/ghi tương tác. Chia sẻ qua link bài dùng cùng quy tắc quyền khi người nhận mở link.
3. [ ] Đồng bộ UI album/feed khi bài bị xóa hoặc quyền xem đổi. Xác định quyền xóa bình luận và điểm tiếp nhận báo cáo trước khi phát hành tương tác cho bạn bè.

**Exit gate 9.8** — Cùng một bài xuất hiện đúng ở album và feed, like/comment nhất quán giữa hai màn hình. Bạn của tác giả xem được bài được mở rộng. Tài khoản ngoài phạm vi, bị chặn hoặc đã hủy kết bạn mất quyền tương ứng, kể cả khi mở link trực tiếp hoặc yêu cầu ảnh. Bài bị xóa hoặc thu hẹp quyền biến mất khỏi feed của người mất quyền.

### 9.9. Video trong Khoảnh khắc

**Phụ thuộc** — 9.8 và luồng nhiều tệp đã ổn định. Dùng lại mô hình attachment và kiểm quyền media của album/feed.

1. [ ] Xác nhận hỗ trợ video ở storage. Thống nhất giới hạn số tệp, dung lượng, thời lượng và định dạng. Thiết kế thumbnail, trạng thái tải/đang xử lý/sẵn sàng/lỗi và cách thử lại.
2. [ ] Cho bài chứa video hoặc kết hợp ảnh/video theo giới hạn. Chỉ công bố bài khi toàn bộ tệp sẵn sàng. Dọn video và thumbnail nếu bài bị xóa hoặc upload thất bại. Kiểm quyền khi phát và khi cấp URL media.
3. [ ] Bàn giao contract FE sau khi BE triển khai từng mốc. Đính kèm fixture, kết quả kiểm thử quyền, giới hạn thực tế và cách tắt riêng video khi cần rollback.

**Exit gate 9.9** — Android demo bài có nhiều tệp ảnh/video, phát video trong album và feed, thử lại sau mạng lỗi, từ chối tệp vượt giới hạn và xóa tài nguyên. Các gate quyền theo 9.7–9.8 vẫn đạt. Khi tắt video, album bài chữ và ảnh tiếp tục hoạt động theo kịch bản release đã kiểm thử.
