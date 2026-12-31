# Báo cáo kỹ thuật về hệ thống gợi ý địa điểm cho nhóm MeetUp

**Tóm tắt.** Khi mỗi người xuất phát từ một nơi, địa điểm thuận tiện với một người có thể khiến người khác phải đi rất xa. MeetUp xác định vùng tìm, kiểm tra điều kiện của địa điểm, ước tính thời gian đi và tính mức phù hợp riêng cho từng người. Fair Pareto kết hợp các thứ hạng cá nhân thành danh sách chung. Trong [ví dụ giả lập](#s13), D đứng thứ hai với cả ba người và vào Top-3 ở cả 1.000 lượt mô phỏng. Tần suất đó mô tả độ ổn định khi thay đổi trọng số thành viên. Người tổ chức chốt địa điểm sau khi nhóm cân nhắc.

**Phạm vi và cách đọc.** Báo cáo theo một lượt gợi ý từ yêu cầu của người tổ chức đến kết quả, lời giải thích và bình chọn. Bắt đầu từ [quy trình](#s7), rồi đọc [sàng lọc](#s9), [định tuyến](#s10), [tính điểm](#s11) và [xếp hạng](#s12). [Cấu hình](#s18), [API](#s17) và [phụ lục tái lập](#app-example) hỗ trợ đối chiếu với backend.

[Xem sơ đồ đầy đủ từ lúc tạo cuộc hẹn đến khi chọn địa điểm](12_meetup_group_recommendation_flow.md)

## Mục lục


**Bối cảnh và thiết kế**

1. [Tổng quan](#s1)
2. [Thuật ngữ và cách đọc ký hiệu](#s2)
3. [Bài toán lựa chọn của nhóm](#s3)
4. [Kiến trúc và nguồn dữ liệu](#s4)
5. [Vòng đời cuộc hẹn và lượt gợi ý](#s5)
6. [Thông tin đầu vào của một lượt gợi ý](#s6)

**Quy trình và thuật toán**

7. [Quy trình tạo và sử dụng kết quả gợi ý](#s7)
8. [Xác định vùng tìm và thu thập địa điểm](#s8)
9. [Sàng lọc địa điểm theo điều kiện cuộc hẹn](#s9)
10. [Xây dựng bảng thời gian di chuyển](#s10)
11. [Tính mức độ phù hợp với từng thành viên](#s11)
12. [Xếp hạng địa điểm cho cả nhóm](#s12)
13. [Ví dụ xuyên suốt với dữ liệu giả lập](#s13)

**Kết quả và vận hành**

14. [Giải thích kết quả](#s14)
15. [Bình chọn, phản hồi và lịch sử](#s15)
16. [Lưu trữ, phiên bản và replay](#s16)
17. [Hợp đồng HTTP](#s17)
18. [Cấu hình và hành vi theo môi trường](#s18)
19. [Lỗi và khả năng phục hồi](#s19)
20. [Độ phức tạp và chi phí](#s20)
21. [Quan sát và điều tra](#s21)
22. [Quyền truy cập và riêng tư](#s22)

**Đánh giá và kết luận**

23. [Dữ liệu và đánh giá ngoại tuyến](#s23)
24. [Chỉ số và kết quả đánh giá](#s24)
25. [Kiểm thử và tái hiện](#s25)
26. [Quyết định thiết kế và đánh đổi](#s26)
27. [Giới hạn của hệ thống và của phép đánh giá](#s27)
28. [Kết luận](#s28)
29. [Tài liệu tham khảo](#s29)

[Phụ lục tra cứu, JSON và mã tái hiện](#app)

<a id="s1"></a>

## 1. Tổng quan

Ba người muốn gặp nhau sau giờ học. Quán gần người thứ nhất có thể khiến người thứ ba phải đi gần gấp năm lần. Quán mà cả ba đều xếp thứ hai có thể là một lựa chọn ổn định hơn. MeetUp trả về một danh sách ngắn để nhóm cân nhắc, kèm thời gian di chuyển và lý do. Host vẫn là người chốt địa điểm.

Khác với đề xuất cá nhân, mỗi địa điểm có một điểm cho **từng người**. Engine kết hợp nhiều tiêu chí theo quy tắc, chuyển điểm thành thứ hạng cá nhân rồi xét quan hệ trội và độ ổn định của danh sách khi trọng số thành viên thay đổi. Nguyên tắc này gần với bài toán Top-N công bằng của [Sacharidis](#s29). Công thức và thứ tự xử lý dưới đây theo mã MeetUp.

| Khả năng | Hành vi có thể quan sát |
|---|---|
| Tìm nhanh | Trả ứng viên quanh tâm, không tạo bảng xếp hạng nhóm |
| Tạo run | Host yêu cầu tìm mới cho một giờ đã chốt. API cố định `fair-pareto-v1` |
| Tùy chọn ngữ cảnh | Giờ mở cửa, thời tiết, giao thông và bán kính có chính sách riêng |
| Điều chỉnh và đối chứng | Năm tín hiệu đi lại, quy mô nhóm, giá, ánh sáng và đỗ xe có thể đổi điểm chính. Các phép đo đối chứng chạy riêng |
| Giải thích | Dữ kiện theo luật có sẵn. Lời giải thích bằng Gemini được yêu cầu riêng |
| Học từ hành vi | Lưu lượt hiển thị và phản hồi để đánh giá. Luồng online không huấn luyện hay tự cập nhật trọng số |

<a id="s2"></a>

## 2. Thuật ngữ và cách đọc ký hiệu

| Thuật ngữ | Nghĩa trong MeetUp |
|---|---|
| Meetup, host, participant | Cuộc hẹn, người tổ chức và bản ghi tham gia. `participantId` thuộc cuộc hẹn, `userId` thuộc tài khoản |
| Preference collection, round, cycle | Đợt nhận sở thích, số vòng sở thích và chu kỳ thu thập. Ba trường trạng thái, vòng và chu kỳ được so riêng |
| Run, snapshot, replay | Một lần tính có định danh, dữ liệu chụp lại và phép chạy lại ranker từ dữ liệu đó |
| Candidate, eligible, filtered | Địa điểm thu được, ứng viên qua bước kiểm tra đang xét và ứng viên bị loại có lý do |
| Routable, displayed, impression | Có tuyến cho mọi người được tính, nằm trong phần trả về và có sự kiện thực sự hiển thị. Ba tập này có thể khác nhau |
| Canonical candidate key | Khóa `provider:providerPlaceId` dùng nối dữ liệu. ID của hàng kết quả dùng để vote có phạm vi khác |
| ETA, route matrix, travel mode | Thời lượng dự kiến tính bằng giây, ma trận tuyến và loại phương tiện của từng người |
| Temporal context, freshness | Các mốc thời gian của lượt và mức còn phù hợp với trạng thái meetup hiện nay |
| Utility, ranking utility | Điểm thỏa dụng gốc và điểm dùng để so hạng sau điều chỉnh |
| Least misery | Điểm thấp nhất trong nhóm cho cùng một ứng viên |
| Pareto dominance, front | Quan hệ không kém ở mọi chiều và tốt hơn ở ít nhất một chiều, cùng tập không bị trội |
| Inclusion probability | Tỷ lệ mẫu mà ứng viên vào danh sách ngắn |
| Shadow | Đo một phương án đối chứng mà không thay kết quả chính |
| Feedback, ground truth | Sự kiện hành vi và nhãn quy ước suy từ sự kiện. Nhãn chỉ là đại diện cho mức hài lòng |
| Offline evaluation | So sánh trên dữ liệu lưu sẵn, không can thiệp kết quả trực tuyến |

| Ký hiệu | Miền và đơn vị | Ý nghĩa và tên trong mã |
|---|---|---|
| $I,n$ | tập và số người, $n\ge2$ | `context.members` có vị trí hợp lệ |
| $J,m$ | tập và số nơi xếp được | `routeOutcome.candidates` |
| $K,k$ | số nguyên, $1\le k\le K\le5$ | `requestedK`, `effectiveK` khi thành công |
| $t_{ij},d_{ij}$ | không âm, giây và mét | `etaSeconds`, `distanceMeters` |
| $T_{ij},P_{ij},Q_j$ | $[0,1]$ | `travelUtility`, `preferenceUtility`, `placeQualityUtility` |
| $U_{ij},V_{ij}$ | $[0,1]$ trong pipeline chính | `memberUtility`, `rankingUtility` |
| $r_{ij}$ | 1 đến $m$, nhỏ tốt hơn | `memberRanks` |
| $G_j,L_j$ | điểm nhóm và điểm thấp nhất | `groupUtility`, `leastMiseryUtility` |
| $\ell_j,p_j$ | số nguyên dương, xác suất hoặc null | `paretoLevel`, `inclusionProbability` |
| $\tau,\epsilon,s$ | giây, bước lượng tử, số mẫu | `tauSeconds`, `utilityTieEpsilon`, `monteCarloSamples` |

<a id="s3"></a>

## 3. Bài toán lựa chọn của nhóm

Cho tập thô $C$, gọi $H(j)$ là điều kiện qua các bộ lọc đang bật. Với $R_{ij}$ biểu thị có tuyến hợp lệ, tập có thể chấm là

$$
J=\{j\in C:H(j)\land \forall i\in I,\ R_{ij}\},\qquad k=\min(K,|J|).
$$

Nếu $J$ rỗng, run thất bại. Nếu thành công, đầu ra nội bộ là một hoán vị của $J$. Người xem nhận $k$ phần tử đầu. Ma trận $[t_{ij}]$ và $[U_{ij}]$ cùng kích thước $n\times m$. Mỗi cột là một phương án đa mục tiêu. Ràng buộc cứng loại cả cột. Phạt mềm thay điểm của cột hoặc từng ô. Dữ liệu chỉ dùng để cảnh báo không thay ma trận.

Tối đa hóa trung bình có thể che khuất một người chịu bất lợi. Tối đa hóa điểm thấp nhất lại có thể bỏ qua cải thiện cho số đông. MeetUp so sánh **thứ hạng** theo từng người, sau đó ước lượng tần suất lọt Top-K. Cách này giữ được quan hệ ưu tiên nhưng làm mất độ lớn chênh lệch giữa hai điểm. Kết quả không kèm bảo đảm tối ưu toàn cục, hạn mức ETA cho từng người hay đại diện đều cho mọi loại địa điểm.

<a id="s4"></a>

## 4. Kiến trúc và nguồn dữ liệu

### 4.1. Bối cảnh hệ thống

```mermaid
flowchart LR
  U[Ứng dụng di động] --> API[Backend MeetUp]
  API --> P[Google Places]
  API --> R[Google Routes]
  API --> W[Open-Meteo]
  API --> G[Gemini]
  API --> D[(PostgreSQL)]
  API --> C[(Redis)]
  O[CLI đánh giá] --> D
  O --> F[Tệp kết quả]
```

Các lệnh tìm và xếp hạng đi qua backend. CLI dùng dữ liệu lịch sử. Lỗi sinh văn bản không chặn việc đọc danh sách đã xếp.

### 4.2. Thành phần trong Recommendations

```mermaid
flowchart TD
  HTTP[Controller và DTO] --> UC[Use case]
  UC --> CTX[Context và vòng sở thích]
  UC --> SEARCH[Tìm và lọc]
  UC --> ROUTE[Ma trận tuyến]
  UC --> SCORE[Feature và utility]
  UC --> RANK[GroupRankerService]
  UC --> VIEW[Presenter]
  SEARCH --> PORT[Ports]
  ROUTE --> PORT
  UC --> STORE[RunStore và FeedbackLedger]
  AD[Adapters HTTP] -.-> PORT
  DB[TypeORM] -.-> STORE
  JOB[Retention job] --> CLEAN[Retention port]
  DB -.-> CLEAN
```

Mũi tên nét đứt chỉ adapter thực thi hợp đồng. [Module](../src/bounded-contexts/recommendations/recommendations.module.ts) nối các port lúc khởi tạo. Domain định nghĩa snapshot và quy tắc thời gian, application điều phối và tính toán, infrastructure thực hiện I/O, presentation xác thực DTO và chuyển danh tính người gọi.

### 4.3. Phụ thuộc giữa các miền

```mermaid
flowchart LR
  REC[Recommendations] --> MP[Meetups public readers và rounds]
  REC --> LOC[Locations]
  V[Meetups vote và finalize] --> VR[Recommendation voting reader]
  V --> FR[Freshness guard]
  HIST[History] --> HR[Recommendation history reader]
  REC --> LED[Feedback ledger]
```

Sơ đồ biểu diễn lời gọi nghiệp vụ. Các reader tách giao diện đọc kết quả khỏi quyền ghi bảng của từng miền.

| Thành phần | Nhận | Trả và trách nhiệm |
|---|---|---|
| [Context builder](../src/bounded-contexts/recommendations/application/services/recommendation-context.builder.ts) | actor, meetup, dữ liệu đã chuẩn bị | Thành viên có thể tính điểm, tâm và lịch |
| [CandidateGenerator](../src/bounded-contexts/recommendations/application/services/candidate-generator.ts) | jobs, ngân sách trang | Dữ liệu thô kèm nguồn, giá và tiện ích nếu có |
| [RouteMatrixService](../src/bounded-contexts/recommendations/application/services/route-matrix.service.ts) | điểm đi và đích | Tuyến đã ghép, lỗi và k hiệu dụng |
| [FeatureBuilder](../src/bounded-contexts/recommendations/application/services/feature-builder.ts) và [scorer](../src/bounded-contexts/recommendations/application/services/member-utility.service.ts) | người, địa điểm, tuyến | Một hàng đặc trưng cho mỗi cặp |
| [Ranker](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts) | hàng đặc trưng, k, seed | Thứ tự toàn bộ địa điểm |
| [Repository](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-run.repository.ts) | lệnh ghi và ID | Lưu hoặc phục hồi snapshot |
| [Presenter](../src/bounded-contexts/recommendations/application/services/recommendation-result.presenter.ts) | snapshot, viewer, phiếu | Projection theo người xem |

<a id="s5"></a>

## 5. Vòng đời cuộc hẹn và lượt gợi ý

[MeetupCandidateSearchReader](../src/bounded-contexts/meetups/application/public/meetup-candidate-search-reader.ts) yêu cầu organizer, chế độ chọn bằng recommendation, trạng thái `inviting` hoặc `choosing`, lịch đã xác nhận, ít nhất hai người `accepted` và thiết lập tìm kiếm. [Context builder](../src/bounded-contexts/recommendations/application/services/recommendation-context.builder.ts) còn đòi hỏi ít nhất hai vị trí hợp lệ. Người đã nhận lời nhưng thiếu vị trí không có hàng ETA. Vì vậy số người dự kiến có thể lớn hơn $n$.

```mermaid
sequenceDiagram
  participant H as Host
  participant M as Meetups
  participant P as Thành viên
  participant R as Recommendations
  H->>M: Mời và đặt lịch hoặc mở bình chọn giờ
  P->>M: Phản hồi, khai sở thích và chọn giờ
  H->>M: Xác nhận một scheduledAt
  H->>R: Yêu cầu tạo run
  R->>M: Kiểm tra vòng và giữ quyền chạy
  R-->>P: Kết quả khi thành viên đọc
  P->>R: Impression khi đã hiển thị
  P->>M: Vote địa điểm
  alt Đổi lịch hoặc mở lại vòng
    H->>M: Cập nhật trạng thái
    H->>R: Chủ động tạo lượt phù hợp
  else Chốt
    H->>M: Chọn trực tiếp hoặc theo phiếu
  end
```

Việc thay lịch không tự gọi Places. Vote thời gian chỉ cung cấp ngữ cảnh cho engine sau khi chốt. [Vòng sở thích](../src/bounded-contexts/meetups/application/public/meetup-preference-rounds.ts) kiểm soát cập nhật dưới khóa meetup. Host mở lại bằng số vòng kỳ vọng. [Round service](../src/bounded-contexts/recommendations/application/services/recommendation-round.service.ts) chặn mở lại khi lượt hiện hành còn chạy trong hạn.

```mermaid
stateDiagram-v2
  [*] --> RUNNING: Đặt chỗ thành công
  RUNNING --> COMPLETED: Ghi kết quả dưới khóa
  RUNNING --> FAILED: Lỗi hoặc phát hiện quá hạn
  COMPLETED --> [*]
  FAILED --> [*]
```

`CURRENT_CONTEXT` và `STALE_CONTEXT` là kết quả kiểm tra khi đọc, độc lập với ba trạng thái trên. Sau 120 giây, đường phục hồi hoặc kiểm tra hoàn thành có thể đánh dấu `RECOMMENDATION_RUN_TIMEOUT`. Hết hạn không có nghĩa một bộ hẹn giờ luôn cập nhật DB đúng giây đó.

| Tình huống | Hệ quả |
|---|---|
| Snapshot vòng tồn tại, collection `LOCKED`, active ID, round, revision, cycle, giờ và membership key đều khớp | Guard trả current |
| Thiếu một điều kiện trên hoặc phiên bản temporal legacy | Stale. Có thể đọc lịch sử theo quyền, không dùng để vote hay chốt |
| Guard không được cấp rounds | Nhánh tương thích kiểm lịch và fingerprint nếu có reader preference |
| `refresh=true` | Gửi đủ ba giá trị kỳ vọng. Kiểm tra phiên bản dưới khóa để tránh ghi đè vòng mới |
| Cùng request và cùng chủ thể | Kiểm tra hash rồi xử lý theo lượt cũ, không phát sinh tìm mới |

Nguồn [Freshness guard](../src/bounded-contexts/recommendations/application/public/recommendation-run-freshness.guard.ts), [tạo run](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts) và [đặc tả lịch](23_meetup_scheduling_summary.md).

### 5.1. Khi nào vòng được khóa

[Meetup.startPreferenceRun](../src/bounded-contexts/meetups/domain/aggregates/meetup.aggregate.ts) chặn chạy khi hạn trả lời chưa đến và chưa đóng sớm. Refresh yêu cầu meetup còn sửa được. Khi refresh hoặc ở chu kỳ sau, hạn vote đã qua cũng chặn lệnh. Refresh trên vòng `LOCKED` tăng số vòng trước khi gắn ID mới. Run lỗi chỉ trả vòng về `COLLECTING` và xóa active ID nếu chính run đó còn sở hữu vòng tương ứng, meetup vẫn đang mời hoặc chọn. Nhờ vậy lỗi của tác vụ cũ không mở khóa tác vụ mới.

<a id="s6"></a>

## 6. Thông tin đầu vào của một lượt gợi ý

### 6.1. Lệnh tạo lượt

[DTO](../src/bounded-contexts/recommendations/application/dto/recommendation-run.dto.ts) kiểm tra hình dạng và [validator](../src/bounded-contexts/recommendations/application/services/recommendation-request-validator.ts) kiểm tra các trường phụ thuộc nhau. [Cấu hình HTTP](../src/configure-app.ts) từ chối thuộc tính ngoài danh sách. Không gửi tọa độ, `scheduledAt`, điểm, seed hoặc strategy trong body.

| Trường | Kiểu và bắt buộc | Giá trị, mặc định và ý nghĩa |
|---|---|---|
| `meetupId` | UUID trên path | Cuộc hẹn mà host điều phối |
| `Idempotency-Key` hoặc `requestId` | Cần một khóa | Dùng UUID v4 mới cho ý định mới. Header ưu tiên hơn body. Decorator UUID v4 áp dụng cho field body, validator nội bộ kiểm tra sự hiện diện |
| `topK` | int bắt buộc | 1–5 kết quả mong muốn |
| `categoryMode` | tùy chọn | `group_preferences` để tổng hợp nhóm, bỏ trường để chỉ định categories |
| `filters.categories` | string[] có điều kiện | Chế độ chỉ định cần 1–3 mã phân biệt, chữ thường, tối đa 100 ký tự. Chế độ nhóm phải bỏ trường |
| `filters.radiusMeters` | int bắt buộc | 1–50.000 m lúc bắt đầu |
| `filters.openingFilter` | enum bắt buộc | `ANY`, `OPEN_AT_REQUEST_TIME` hoặc `OPEN_AT_SCHEDULED_TIME` |
| `filters.weatherPolicy` | enum tùy chọn | `WARN_ONLY` mặc định, `OFF` hoặc `FILTER_OUTDOOR` |
| `refresh` | boolean tùy chọn | Khi true, thay lượt hiện hành có kiểm tra phiên bản |
| `expectedScheduleRevision` | int ≥ 0 | Bắt buộc khi refresh |
| `expectedCollectionCycle`, `expectedPreferenceRound` | int ≥ 1 | Bắt buộc khi refresh, lấy từ meetup mới nhất |

### 6.2. Dữ liệu đi qua các lớp

| Nguồn → đích | Trường và kiểu chính | Thiếu dữ liệu hoặc kiểm tra |
|---|---|---|
| Meetups → context | `scheduledAt: Date`, accepted members, vòng và phiên bản | Thời điểm hữu hạn. Thiếu lịch thì dừng |
| Locations → member | `latitude`, `longitude` số độ | Vĩ độ trong ±90, kinh độ trong ±180. Nối theo user ID rồi dùng participant ID |
| Preferences → member | `tags[]`, `budgetVnd`, `maxTravelSeconds`, `travelMode` | Tag rỗng được phép, ngân sách thiếu là null, giới hạn có thể vắng, mặc định `TWO_WHEELER` |
| Search plan → provider | `internalCategory`, `includedType`, `textQuery`, trang và tâm | Giới hạn số job, không đồng nhất loại truy vấn với bằng chứng phân loại |
| Provider → candidate | ID, tên, tọa độ, types, rating, count, giờ địa phương | Giữ nguồn, trang, reason và evidence khi có |
| Routes → feature | `etaSeconds`, `distanceMeters`, `staticDurationSeconds?` | ETA và khoảng cách phải hợp lệ, không điền ETA bằng 0 khi thiếu tuyến |
| Evaluator → snapshot | `openingEvidence`, `closingEvidence`, `weatherEvidence` | Có thể thiếu. Forecast có trạng thái `AVAILABLE`, `UNAVAILABLE`, `OUT_OF_RANGE` |
| Ranker → persistence | `finalRank`, $G,L,\ell,p$, ETA, facts | Lưu cả đuôi ngoài k. Xác suất có thể null |
| Presenter → HTTP | metadata, `contextStatus`, `results[]`, `myVoteRecommendationPlaceId` | Chỉ phần hiển thị. `viewerFeature` có thể null, `voteCount` mặc định 0 |

[Kiểu snapshot và public view](../src/bounded-contexts/recommendations/domain/recommendation-run.ts) là nguồn tra field. `recommendationPlaceId` nhận diện kết quả của một run, `candidate.providerPlaceId` nhận diện nơi ở provider, `canonicalCandidateKey` nối sự kiện và dữ liệu offline. Không hoán đổi ba khóa này.

<a id="radius"></a>

### 6.3. Vì sao có hai bán kính?

Bán kính tìm kiếm là khoảng cách đường chim bay từ **tâm tìm kiếm** đến địa điểm. Nó không phải khoảng cách đường bộ từ từng thành viên, cũng không thay cho `maxTravelSeconds`. Cả hai field đều tính bằng mét nhưng thuộc hai lệnh có phạm vi riêng.

| Câu hỏi | `searchRadiusM` của meetup | `filters.radiusMeters` của run |
|---|---|---|
| Ai nhận giá trị? | [CreateMeetupRequest](../src/bounded-contexts/meetups/application/dto/meetup-request.dto.ts) và [aggregate](../src/bounded-contexts/meetups/domain/aggregates/meetup.aggregate.ts) | [CreateRecommendationRunRequest](../src/bounded-contexts/recommendations/application/dto/recommendation-run.dto.ts) |
| Khi nào cần? | Tạo meetup `RECOMMENDATION` cần số nguyên 100–50.000 và `placeType`. `DIRECT` không nhận bộ lọc này | Mỗi lần tạo run, kể cả refresh, cần số nguyên 1–50.000 bên trong `filters` |
| Ai dùng để tìm? | [FindPlaceCandidatesUseCase](../src/bounded-contexts/recommendations/application/use-cases/find-place-candidates.use-case.ts) khi gọi `POST M/recommendations/candidates` | [CreateRecommendationRunUseCase](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts) khi gọi `POST M/recommendation-runs` |
| Áp dụng thế nào? | Trung bình tọa độ, truy vấn theo `placeType`. Google nhận `locationBias.circle.radius`. Đường tìm nhanh không lọc lại bằng Haversine | Tâm theo policy, tìm theo kế hoạch nhóm hoặc categories chỉ định. Lọc lại khoảng cách theo bán kính đang xét |
| Giá trị nào thay đổi? | Lưu cùng meetup | Là bán kính khởi đầu của lượt. Mở rộng trong run không cập nhật meetup |

[Reader](../src/bounded-contexts/meetups/application/public/meetup-candidate-search-reader.ts) vẫn kiểm tra meetup có thiết lập tìm kiếm khi dựng context. Field nội bộ `context.searchRadiusMeters` của tìm nhanh lấy từ meetup, trong khi `request.searchRadiusMeters` của engine do [validator](../src/bounded-contexts/recommendations/application/services/recommendation-request-validator.ts) lấy từ `input.filters.radiusMeters`. Việc trùng tên nội bộ dễ gây nhầm. Không có phép lấy min, max, kiểm tra bằng nhau hay tự điền khi thiếu. `radiusMeter` số ít là sai tên.

**Ví dụ.** Host lưu meetup 5.000 m rồi yêu cầu run 2.000 m. Tìm nhanh dùng bias 5.000 m. Với `average-adaptive`, run xét 2.000, 3.000, tối đa 4.000 m. Nếu đã có một nơi đủ tuyến ở 2.000 m thì dừng ở đó. Ngược lại, meetup 1.000 m vẫn có thể chạy ở 2.000 m. Bán kính meetup không tạo trần cứng. Khi cả hai cùng 2.000 m, hai API vẫn có thể khác kết quả vì tâm, category và điều kiện hậu kiểm khác nhau.

**Ứng dụng hiện truyền gì?** Ví dụ hai bán kính khác nhau ở trên minh họa hai lệnh API độc lập. Trong ứng dụng di động, cả khi tạo và làm mới lượt, `store/useRecommendationStore.ts` lấy bán kính đã lưu trên meetup để điền yêu cầu. Vì vậy, thay đổi bán kính cuộc hẹn có thể thay đổi vùng tìm của lượt tiếp theo.

~~~ts
const radiusMeters = Math.min(10000, Math.max(100, meetup.searchRadiusM || 5000));
~~~

| Bán kính meetup | FE gửi lúc tạo lượt | Các mức có thể thử với `average-adaptive` |
|---|---:|---|
| 2.000 m | 2.000 m | 2, 3 rồi 4 km nếu cần |
| 9.500 m | 9.500 m | 9,5 → 10,5 → 11,5 km nếu cần |
| 15.000 m | 10.000 m | 10 → 11 → 12 km nếu cần |

Backend nhận bán kính ban đầu đến 50 km. Ứng dụng di động hiện giới hạn giá trị gửi lên ở 10 km, nên khi bắt đầu từ mức này, hai lần mở rộng chỉ đưa vùng tìm đến 12 km. FE dự phòng 5.000 m khi thiếu giá trị. Backend vẫn kiểm tra thiết lập meetup và yêu cầu đủ trường cho lượt. Bán kính ảnh hưởng đến những địa điểm được xét, qua đó có thể đổi hạng tương đối. Công thức điểm cá nhân dùng thời lượng tuyến của từng người.

**Vai trò của loại địa điểm.** Ở chế độ mặc định `group_preferences`, danh mục tìm do sở thích nhóm quyết định. Ở chế độ chỉ định, FE lấy tối đa ba danh mục hợp lệ đã chọn. Khi danh sách này trống, FE thử `meetup.placeType` hợp lệ rồi mới dùng `cafe`. Tìm nhanh dùng trực tiếp `placeType` cùng bán kính meetup. Loại địa điểm còn phục vụ lọc danh sách cuộc hẹn. [Truy vấn danh sách](../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/typeorm-meetup-repository.ts).

<a id="s7"></a>

## 7. Quy trình tạo và sử dụng kết quả gợi ý

### 7.1. Từ yêu cầu đến khi nhóm chốt địa điểm

```mermaid
flowchart LR
  A[Thông tin nhóm] --> B[Tìm và sàng lọc]
  B --> C[Tính đường đi]
  C --> D[Tính điểm từng người]
  D --> E[Xếp hạng cho nhóm]
  E --> F[Trả danh sách để nhóm cân nhắc]
```

Thông tin nhóm quyết định vùng tìm và loại địa điểm. Dịch vụ định tuyến cung cấp thời gian đi để tính mức phù hợp của từng người. Bảng xếp hạng được lưu và trả cho ứng dụng. Sơ đồ dưới mở rộng các nhánh xử lý.

```mermaid
flowchart TD
  A[Host yêu cầu tạo lượt] --> B{Quyền, vòng và giờ hẹn hợp lệ?}
  B -->|Không| X[Trả lỗi]
  B -->|Có| C[Chuẩn bị vị trí, phương tiện, sở thích, ngân sách và hạn đi]
  C --> D{Kiểm tra lại và đặt chỗ}
  D -->|Sai điều kiện hoặc trùng khác nội dung| X
  D -->|Trùng hợp lệ| O[Trả trạng thái và dữ liệu của lượt theo quyền người xem]
  D -->|Lượt mới| E[Tính tâm, bán kính và nhóm truy vấn]
  E --> F[Tìm hoặc xét lại ứng viên tích lũy]
  F --> H[Gộp trùng, lọc địa điểm và kiểm giờ hẹn]
  H --> I[Đánh giá sắp đóng và lọc thời tiết nếu yêu cầu]
  I --> J[Ghép tuyến cho các nơi còn lại]
  J --> K{Có nơi đủ tuyến?}
  K -->|Chưa và còn mức| F
  K -->|Hết mức| Z[Ghi lỗi của lượt và trả lỗi]
  F -->|Lỗi provider hoặc ngân sách| Z
  J -->|Lỗi không phục hồi được| Z
  K -->|Có| L[Tính điểm và xếp hạng cơ sở, thử năm khoản trừ]
  L --> M{Hạng nhất mới vi phạm điều kiện bảo vệ?}
  M -->|Có| N[Dùng toàn bộ kết quả cơ sở]
  M -->|Không| P[Dùng thứ tự đã điều chỉnh nếu có]
  N --> Q[Chọn Top-K, đo đối chứng và bổ sung cảnh báo]
  P --> Q
  Q --> R[Lưu kết quả, điểm và dữ kiện]
  R --> O
  O -.->|GET kết quả hoặc giải thích| S[Đọc snapshot, diễn giải theo yêu cầu]
  O -.->|Thao tác tiếp theo| T[Bình chọn và host chốt địa điểm]
```

Các nhánh nét đứt từ kết quả là thao tác sau lượt tạo. Khi đã có lượt cùng khóa và đúng chủ thể, use case kiểm tra hash rồi đọc trạng thái đã lưu. Danh sách chỉ có khi lượt hoàn tất. Khi tập qua lọc rỗng, luồng bỏ qua Routes và kiểm tra khả năng thử bán kính mới. [Mã điều phối](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts).

### 7.2. Biên giao dịch

```mermaid
sequenceDiagram
  participant C as Controller
  participant U as CreateRun
  participant M as Meetup rounds
  participant D as RunStore
  participant P as Places
  participant W as Weather
  participant R as Routes
  C->>U: actor, meetup, DTO
  U->>M: Đọc vòng và membership dưới khóa
  U->>U: Phục hồi lượt quá hạn và chuẩn bị vị trí
  U->>M: Khóa lại và so phiên bản
  U->>D: Tra request, đặt RUNNING nếu mới
  loop Từng bán kính, chỉ cho lượt mới
    U->>P: Trang truy vấn còn ngân sách
    opt FILTER_OUTDOOR
      U->>W: Dự báo nơi ngoài trời
    end
    U->>R: Batch theo phương tiện
  end
  U->>U: Tính điểm, rank và đo đối chứng
  opt Yêu cầu WARN_ONLY
    U->>W: Dự báo phần ngoài trời trong Top-K
  end
  U->>M: Kiểm tra quyền hoàn thành
  U->>D: Ghi các hàng và trạng thái cuối
  U-->>C: Snapshot theo viewer và phiếu hiện tại
```

Các cuộc gọi mạng tìm kiếm diễn ra ngoài đoạn khóa đặt chỗ. Thao tác đọc lại dưới khóa phát hiện thay đổi thành viên trong lúc chuẩn bị vị trí. Khi tranh chấp khóa request, chỉ lượt sở hữu bản ghi mới được tính tiếp. Không giữ transaction SQL xuyên suốt thời gian chờ Google.

```text
validate → observe round → prepare locations → reserve or reuse
if reused: verify owner and hash, present stored run
try:
  for radius in policy:
    recheck accumulated places when expanding
    if needed and pages remain: fetch, merge, filter and route
    if any complete route column: break
  require routable candidate
  score(buildFeatures()) → applyClosingPenalty → rank
  measure budget, optional travel and suitability on separate rankings
  enrich displayed weather if requested
  assemble audit rows, explanations and features → complete
catch:
  fail the owned run and report cause
finally:
  close stage timer and record pipeline when accounting exists
present with freshness and vote summary
```

| Bước | Đầu ra quyết định bước sau |
|---|---|
| Đặt chỗ | ID, phiên bản, context và kế hoạch tìm bất biến cho lần tính |
| Lọc | Danh sách còn lại cùng các lý do loại |
| Định tuyến | Cột đầy đủ, k hiệu dụng và cảnh báo |
| Xếp hạng | Utility sau giờ đóng được dùng làm mốc đối chứng. Kết quả chính xét thêm năm khoản trừ. |
| Hoàn tất | Candidate, place, feature, warning và metadata dùng cho GET và replay |

<a id="filter-flow"></a>

### 7.3. Bộ lọc được xây dựng và áp dụng thế nào?

Một bộ lọc nhận tập ứng viên, đọc bằng chứng và quyết định giữ hay loại từng nơi. Ví dụ điều kiện khoảng cách giữ một nơi nếu khoảng cách đến tâm **nhỏ hơn hoặc bằng** bán kính đang xét. Engine giữ riêng dữ liệu đã qua lọc và lý do loại để giải thích kết quả. Giữa các bước có bốn cơ chế khác nhau.

| Cơ chế | Câu hỏi cần trả lời | Ví dụ tự dựng |
|---|---|---|
| Kiểm tra đầu vào | Có đủ dữ liệu và quyền để chạy không? | Ba người nhận lời nhưng chỉ một vị trí hợp lệ thì dừng trước Places |
| Lọc ứng viên | Nơi này có được chuyển sang bước kế tiếp không? | Quán đóng 18 giờ, hẹn 19 giờ, đã xác nhận đóng theo lịch thì loại khi bật kiểm giờ hẹn |
| Điều chỉnh điểm | Trong số nơi hợp lệ, nơi nào đáng ưu tiên hơn? | Quán còn mở 45 phút bị trừ 0,075 ở cấu hình development. Quán vẫn được tính tuyến |
| Cảnh báo hoặc đo thử | Thông tin này giúp người dùng hay người đánh giá quyết định gì? | Dự báo mưa sau Top-K để người dùng cân nhắc. Phép đo vượt giới hạn ghi kết quả đối chứng riêng. Khoản trừ Travel Limit thuộc luồng chính |

```mermaid
flowchart TD
  A[Host chốt giờ và gửi yêu cầu] --> B{Quyền, vòng, lịch và vị trí hợp lệ?}
  B -->|Không| X[Dừng trước tìm kiếm]
  B -->|Có và là lượt mới| C[Tính tâm, lập nhóm truy vấn và mức bán kính]
  C --> D[Lấy trang Places theo ngân sách]
  D --> E[Chuẩn hóa, gộp khóa và phân loại]
  E --> F[Trạng thái, khoảng cách, nhóm]
  F --> G[Kiểm giờ hẹn nếu yêu cầu]
  G --> H[Giới hạn ứng viên và tính phạt đóng cửa]
  H --> I{FILTER_OUTDOOR?}
  I -->|Có| J[Lọc ngoài trời, phục hồi nếu loại hết]
  I -->|Không| K[Ghép tuyến theo người và địa điểm]
  J --> K
  K --> L{Có ít nhất một cột đủ tuyến?}
  L -->|Không| M{Đang xét lại dữ liệu cũ và còn trang?}
  M -->|Có| D
  M -->|Không| N{Còn mức bán kính?}
  N -->|Có| O[Tăng mức và xét lại dữ liệu tích lũy]
  O --> E
  N -->|Không| Y[Thất bại theo nguyên nhân]
  L -->|Có| P[Tính điểm, áp dụng phạt và xếp hạng]
  P --> Q[Đo đối chứng, dự báo nếu WARN_ONLY]
  Q --> R[Ghi snapshot và trả Top-K theo người xem]
```

Sơ đồ đi theo lượt mới. Request trùng đã xác thực sẽ đọc lại run. Nhánh không có ứng viên bỏ qua lời gọi Routes. Lỗi mạng hoặc vượt ngân sách có thể kết thúc lượt ngay. Bảng sau cho biết dữ liệu nào được dùng và vì sao thứ tự lọc quan trọng.

| Bước | Cách xử lý | Vai trò và dữ liệu chuyển tiếp |
|---|---|---|
| 1. Chốt ngữ cảnh | Kiểm tra DTO, quyền, hạn thu thập, vòng, lịch và thành viên. Đối chiếu lại dưới khóa trước khi đặt chỗ | Tránh gọi provider cho lệnh không hợp lệ hoặc tính trùng. Cố định người có tuyến và thời điểm hẹn |
| 2. Lập kế hoạch | Tính tâm, tạo danh sách bán kính và job theo taxonomy. Nhóm do host chỉ định và nhóm do sở thích tạo ra là hai chế độ khác nhau | Giới hạn phạm vi lấy dữ liệu. Không có yêu cầu mỗi người phải thích địa điểm |
| 3. Lọc tại nguồn | Places nhận type, query và bias. `OPEN_AT_REQUEST_TIME` gửi `openNow=true`. `OPEN_AT_SCHEDULED_TIME` yêu cầu trường giờ để backend tự tính | Nơi provider không trả về không có bản ghi lý do loại trong run |
| 4. Chuẩn hóa | Adapter bỏ bản ghi sai kiểu ID, tên, tọa độ. Gộp theo provider và ID, hợp nhất type, nguồn và trang. Xét primary type trước khi suy ra một gốc | Một địa điểm có nhiều nguồn chỉ tạo một cột. Hai nơi trùng tên nhưng khác ID vẫn riêng |
| 5. Lọc cục bộ | [filterCandidatesWithAudit](../src/bounded-contexts/recommendations/application/services/candidate-filter.ts) xét đóng vĩnh viễn, ngoài bán kính, rồi không khớp nhóm, theo đúng thứ tự | Ghi lý do đầu tiên đúng. Nơi vừa đóng vĩnh viễn vừa quá xa chỉ ghi `CLOSED_PERMANENTLY` |
| 6. Xét lịch | Chỉ ở chế độ giờ hẹn mới quy đổi sang giờ địa phương, khớp khoảng mở và loại `CLOSED`. `UNKNOWN` đi tiếp kèm cảnh báo | Không loại vì thiếu bằng chứng. Đúng giờ đóng nằm ngoài khoảng mở |
| 7. Giới hạn và đánh dấu sắp đóng | Nhánh cố định đã giới hạn ở generator. Nhánh thích nghi lấy tối đa 30 ứng viên sau bước lịch theo thứ tự khóa chuẩn. Evaluator tính phạt khi policy bật, lịch xác nhận đang mở và có thể suy ra mốc đóng | Tính bằng chứng ở đây nhưng chỉ trừ **sau** khi tính điểm cá nhân. Bị cắt do giới hạn không đồng nghĩa bị loại vì thời tiết |
| 8. Thời tiết | `FILTER_OUTDOOR` kiểm tra nơi ngoài trời ở giờ hẹn. Có thể khôi phục toàn bộ tập ngay trước bước này nếu lọc sạch | Giảm số cột cần gọi Routes. Không phục hồi nơi đã bị loại vì giờ đóng, khoảng cách hay category |
| 9. Khả năng di chuyển | Tách mode, chia batch, ghép từng cặp. Chỉ giữ cột đủ tuyến cho tất cả người có vị trí hợp lệ | Không thay tuyến thiếu bằng ETA bằng 0. Đặt k hiệu dụng theo số cột đầy đủ |
| 10. Quyết định mở rộng | Nếu chưa có cột đủ tuyến, tăng mức khi policy cho phép. Lọc lại dữ liệu tích lũy trước, chỉ tìm trang mới khi còn cần và còn trang | Một nơi quá xa ban đầu có thể đi tiếp ở mức mới. Cache tuyến dùng lại khi khóa và tọa độ đích không đổi. Không tăng bán kính chỉ để lấp đủ K |
| 11. Chấm và xếp | Ghép tuyến với sở thích, tính điểm gốc, trừ điểm sắp đóng cửa, xét năm khoản trừ, xếp hạng và kiểm tra kết quả với mốc ban đầu | Ba đối chứng chạy sau đó không thay thứ tự chính. `WARN_ONLY` chỉ lấy dự báo cho phần ngoài trời đã vào Top-K |
| 12. Ghi và trả | Lưu kết quả, feature, lý do và evidence liên quan, phát sự kiện sẵn sàng rồi chiếu theo viewer | UI đọc thứ hạng và cảnh báo. Impression chỉ phát sinh khi thực sự hiển thị. Vote và chốt còn kiểm tra freshness |

**Đọc dấu vết đúng phạm vi.** Tập đầu vào cho mỗi bước là phần được giữ từ bước trước. Không cộng số lần loại của nhiều bán kính để suy ra số địa điểm khác nhau. Một nơi xuất hiện lại ở mức sau có thể đổi trạng thái. Snapshot kết thúc không phải nhật ký mọi trang đã gọi. Để đối chiếu từng mức, dùng trace, bộ đếm và bằng chứng query nếu có.

<a id="s8"></a>

## 8. Xác định vùng tìm và thu thập địa điểm

### 8.1. Tâm tìm kiếm, độ phân tán và cách nới bán kính

[Hàm medoid](../src/bounded-contexts/recommendations/application/services/recommendation-context.builder.ts) chọn một vị trí thật bằng cách tối thiểu hóa tổng Haversine. Với vĩ độ $\phi$ và kinh độ $\lambda$ tính bằng radian,

$$
a=\sin^2(\Delta\phi/2)+\cos\phi_1\cos\phi_2\sin^2(\Delta\lambda/2),
\quad d=2(6371000)\operatorname{atan2}(\sqrt a,\sqrt{1-a}),
\quad c=\arg\min_{i\in I}\sum_{h\in I}d(i,h).
$$

Kẹp $a$ vào $[0,1]$, hòa thì lấy participant ID nhỏ theo `localeCompare`. Cách này ít bị kéo xa bởi một điểm lẻ, nhưng có thể lệch về một cụm. [Tâm trung bình](../src/bounded-contexts/recommendations/domain/group-search-center.ts) sắp theo kinh độ rồi vĩ độ, lấy kinh độ đầu làm mốc $b$. Với $w$ đưa góc về $[-180,180)$,

$$
\bar\phi=\frac1n\sum_i\phi_i,\qquad
\bar\lambda=w\left(\frac1n\sum_i(b+w(\lambda_i-b))\right).
$$

Ở công thức trung bình, cả hai góc đều tính bằng độ. Xử lý quấn kinh độ giúp hai điểm gần đường đổi ngày không bị kéo về kinh tuyến gốc. Tâm có thể rơi vào nơi không đi được. ETA chỉ có ở bước tuyến. Để đo độ phân tán, context dùng khoảng cách xa nhất từ người đến tâm, chia thành ≤ 1 km, trên 1 đến 5 km và trên 5 km.

| `RECOMMENDATION_SEARCH_POLICY` | Tâm | Vòng tìm |
|---|---|---|
| `medoid-fixed` mặc định | Medoid | Một bán kính |
| `average-fixed` | Trung bình | Một bán kính |
| `average-adaptive` | Trung bình | Tăng 1.000 m mỗi lần, tối đa hai lần, trần 50.000 m |

Hai chế độ average đòi bật kiểm soát ngân sách provider trong [validation môi trường](../src/infrastructure/config/environment.validation.ts). Với 49.500 m chỉ còn một mức khác là 50.000 m. Khi đã có **một** nơi đủ tuyến, vòng dừng dù còn thiếu K.

#### Tính khoảng cách và chọn tâm trên cùng một ví dụ

Vĩ độ đo vị trí theo hướng bắc–nam. Kinh độ đo vị trí theo hướng đông–tây. Một độ kinh độ ở xích đạo dài hơn một độ kinh độ gần cực. Haversine dùng độ dài cung trên mô hình Trái Đất hình cầu để xử lý sự khác biệt này.

| Ký hiệu | Cách đọc |
|---|---|
| $\phi_1,\phi_2,\lambda_1,\lambda_2$ | Vĩ độ và kinh độ của hai điểm. Nhân số độ với $\pi/180$ để đổi sang radian |
| $\Delta\phi,\Delta\lambda$ | Góc điểm thứ hai trừ góc điểm thứ nhất |
| $a$, $d$ | Đại lượng trung gian không đơn vị và khoảng cách đầu ra theo mét. $\operatorname{atan2}(y,x)$ trả về góc từ hai thành phần |
| $I,i,h,c$ | Tập vị trí hợp lệ, vị trí thử làm tâm, vị trí đem so và tâm được chọn. $\arg\min$ chọn vị trí cho tổng nhỏ nhất |
| $b,w,n$ | Kinh độ mốc, phép đưa góc về $[-180,180)$ và số vị trí hợp lệ khi tính trung bình |

Ba người giả lập cùng ở vĩ độ $10,77^\circ$, kinh độ lần lượt $106,690^\circ$, $106,700^\circ$ và $106,720^\circ$. Từ An đến Bình, $\Delta\phi=0$ và $\Delta\lambda=0,01\pi/180\approx0,000174533$. Thay vào Haversine được $a\approx7,35\times10^{-9}$ rồi $d\approx1\,092$ m.

| Người thử làm tâm | Đến An (m) | Đến Bình (m) | Đến Chi (m) | Tổng xấp xỉ (m) |
|---|---:|---:|---:|---:|
| An | 0 | 1.092 | 3.277 | 4.370 |
| Bình | 1.092 | 0 | 2.185 | 3.277 |
| Chi | 3.277 | 2.185 | 0 | 5.462 |

Medoid chọn Bình. Engine tìm địa điểm quanh **một tâm đã chọn**. Sau đó Routes mới tính tuyến từ từng người đến từng nơi. Tâm trung bình có kinh độ $(106,690+106,700+106,720)/3\approx106,703333^\circ$ và vĩ độ $10,77^\circ$. Tổng khoảng cách đến tâm trung bình xấp xỉ 3.641 m. Khoảng cách xa nhất giảm từ khoảng 2.185 m ở medoid xuống 1.821 m ở tâm trung bình. Giá trị lớn nhất này là độ phân tán và nằm trong nhóm trên 1 km đến 5 km ở cả hai cách. Chỉ số phục vụ thống kê. Việc nới bán kính dựa vào số nơi đủ tuyến và số mức còn lại.

**Chính sách hiệu lực.** Tham số `centerPolicy = 'medoid'` có tác dụng khi bên gọi bỏ giá trị. Module nạp `RECOMMENDATION_SEARCH_POLICY` và use case truyền rõ `average` cho hai nhánh `average-*`. Hai tệp môi trường được kiểm tra chọn `average-adaptive`. Xem [bảng cấu hình](#s18).

**Ví dụ nới vùng tìm.** Với yêu cầu 2 km, hệ thống thử đến 3 km rồi 4 km nếu cần. Mỗi lần giữ tâm và xét lại ứng viên tích lũy trước, rồi lấy trang mới nếu vẫn thiếu tuyến và còn ngân sách. Nếu 2 km đã có một nơi đủ tuyến, hệ thống dừng tại 2 km dù người dùng yêu cầu ba kết quả. Xem [hai tham số bán kính](#radius).

### 8.2. Từ sở thích tới truy vấn

[planGroupCategories](../src/bounded-contexts/recommendations/application/services/group-category-plan.ts) ưu tiên snapshot sở thích của vòng. Danh sách ID của bộ sở thích hiệu lực phải khớp danh sách accepted, nếu không context bị coi là stale. Một người có thể góp sở thích cho truy vấn nhưng không góp ETA khi thiếu vị trí. Mỗi người chỉ được tính một lần trên mỗi nhóm. Chỉ `high` và `normal` tạo hỗ trợ. Xếp theo số người giảm dần, tiếp đến số người high, rồi thứ tự catalog. Khi không có hỗ trợ dùng `food` và `coffee`. Chọn tối đa ba nhóm. Chế độ chỉ định ánh xạ `restaurant → food`, `cafe → coffee`, `movie_theater → movie`, `park → park`, `bar → bar`.

Tạo job gốc trước. Tag con thuộc nhóm đã chọn được xếp theo hỗ trợ rồi mã tag. Lấy type đầu, thêm biến thể cho chế độ nhóm, bỏ type trùng và cắt theo ngân sách trang. `textQuery` đổi dấu gạch dưới thành khoảng trắng. Ví dụ `food_hot_pot` có thể thêm `hot_pot_restaurant` sau `restaurant`. [Catalog](../src/bounded-contexts/recommendations/application/services/google-diverse-taxonomy.ts) và [classifyPlace](../src/bounded-contexts/recommendations/application/services/group-taxonomy.ts) dùng bằng chứng type của kết quả, ưu tiên primary. Phải xác định được đúng một gốc. Khi có nhiều gốc mâu thuẫn ở mức ưu tiên được chọn, không có gốc hợp lệ. Không tự gán sở thích theo từ khóa đã tìm.

### 8.3. Hợp nhất và giới hạn

```mermaid
flowchart TD
  A[Tag của vòng hoặc category chỉ định] --> B[Gốc và nhánh]
  B --> C[Trang đầu theo job]
  C --> D[Khóa provider và place ID]
  D --> E{Cần thêm trang và còn token?}
  E -->|Có ngân sách| C
  E -->|Dừng| F[Chọn xen kẽ và gộp bằng chứng]
  F --> G[Kiểm tra lại bán kính và loại]
  G --> H[Giờ mở cửa, thời tiết, tuyến]
  H --> I{Chưa có nơi đủ tuyến và được mở rộng?}
  I -->|Có| J[Tăng bán kính, thử lại dữ liệu cũ]
  J --> G
  J -->|Cần thêm và còn trang| C
  I -->|Không| K[Trả kết quả hoặc lỗi]
```

[Google Places](../src/bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter.ts) dùng Text Search, `strictTypeFiltering`, `pageSize=20` và `locationBias`. Bias không bảo đảm nằm trong đường tròn, vì vậy máy chủ đo lại. [Generator](../src/bounded-contexts/recommendations/application/services/candidate-generator.ts) đi qua các job, ưu tiên trang đầu, hướng tới 20 khóa khác nhau, ở chế độ cố định giữ tối đa 30 theo cách xen kẽ các danh sách. Nhiều nguồn cùng khóa đóng góp trang, category và type. Mục tiêu 20 không bảo đảm 20 nơi đủ tuyến.

Bốn trang logic được chia sẻ qua các mức bán kính. Nếu còn mức sau, lần thích nghi đầu ưu tiên truy vấn gốc. Ở mức tiếp theo có thể giữ lại một trang cho lần sau. Khi tăng bán kính, thử lại ứng viên tích lũy trước khi tốn thêm truy vấn. Nhánh này còn cắt danh sách sau kiểm giờ mở cửa, trước kiểm thời tiết. [Mã lọc và gộp](../src/bounded-contexts/recommendations/application/services/candidate-filter.ts) giữ dấu vết để phân biệt mất do giới hạn truy xuất và bị loại vì nghiệp vụ.

<a id="s9"></a>

## 9. Sàng lọc địa điểm theo điều kiện cuộc hẹn

Bộ lọc đọc bằng chứng và quyết định địa điểm nào đi tiếp. Với vùng tìm 2 km, một nơi cách tâm đúng 2 km được giữ. Một nơi cách 2,6 km bị loại nhưng có thể được xét lại ở mức 3 km. [Haversine](#s8) tính khoảng cách với hai điểm là tâm và địa điểm.

Nơi bị loại ra khỏi tập xét tiếp. Nơi bị giảm điểm vẫn cạnh tranh. Cảnh báo cung cấp thêm thông tin cho nhóm. Phép đo đối chứng ghi kết quả thử riêng. Theo [sơ đồ sàng lọc](#filter-flow), chuẩn hóa và gộp xảy ra trước ba lý do loại theo thứ tự trạng thái, khoảng cách, danh mục. Sau đó mới xét giờ hẹn, dữ kiện sắp đóng, thời tiết và tuyến. Điều kiện mở lúc yêu cầu được chuyển xuống Places ngay khi tìm.

| Bước | Điều kiện | Hành vi và bằng chứng |
|---|---|---|
| Trạng thái hoạt động | Đóng vĩnh viễn | Loại `CLOSED_PERMANENTLY`. Trạng thái tạm đóng hoặc chưa rõ không tự kích hoạt điều kiện này |
| Không gian | Khoảng cách từ tâm vượt bán kính | `OUTSIDE_RADIUS`, có thể xét lại khi mở rộng |
| Phân loại | Không có gốc khớp nhóm yêu cầu | `CATEGORY_MISMATCH` |
| `ANY` | Không yêu cầu kiểm giờ | Không suy đoán đang mở |
| `OPEN_AT_REQUEST_TIME` | Tìm nơi mở lúc yêu cầu | Truyền `openNow` cho Places. Muốn xét giờ hẹn, chọn `OPEN_AT_SCHEDULED_TIME` |
| `OPEN_AT_SCHEDULED_TIME` | Xác nhận đóng lúc hẹn | `SCHEDULED_CLOSED`. Không đủ bằng chứng thì giữ và cảnh báo |
| Sắp đóng | Có mốc đóng đủ tin cậy và bật policy | Trừ điểm theo `closingEvidence`, không loại |
| `FILTER_OUTDOOR` | Ngoài trời và dự báo xấu | `WEATHER_UNSUITABLE`, nới nếu loại hết |
| `WARN_ONLY` | Sau xếp hạng | Dự báo nơi ngoài trời được hiển thị, chỉ bổ sung cảnh báo |
| Không có tuyến đầy đủ | Thiếu ít nhất một người | `NO_ROUTE` cho cột bị loại khi có kết quả khác |
| Ánh sáng, chỗ đỗ, độ phù hợp với nhóm, giá và giới hạn cá nhân | Có bằng chứng tương ứng | Điều chỉnh điểm sau khi có tuyến. Xem [cách tính](#s11) |

Trước khi gộp, bản ghi thiếu providerPlaceId hoặc có tọa độ không hữu hạn bị bỏ qua. Những dòng này không tạo hàng filtered có reason.

### 9.1. Giờ địa phương

[ScheduledOpeningEvaluator](../src/bounded-contexts/recommendations/application/services/scheduled-opening.evaluator.ts) đổi thời điểm tuyệt đối sang giờ nơi đến theo timezone hoặc offset khả dụng. Dùng lịch hiện hành trong khoảng bao phủ, dùng lịch tuần khi cần và đánh dấu `OPENING_FROM_REGULAR_HOURS`. Lịch hiện hành có mặt nhưng khoảng bao phủ không hợp lệ có thể cho `UNKNOWN`. Dữ liệu thiếu hoặc sai không được coi là đóng. Khoảng có giờ đóng dùng biên mở bao gồm và biên đóng loại trừ. Kiểm tra khoảng qua nửa đêm bằng cả ngày và giờ, ví dụ mở thứ sáu 22 giờ đến thứ bảy 2 giờ vẫn bao phủ 1 giờ sáng thứ bảy. [Policy](../src/bounded-contexts/recommendations/application/services/scheduled-opening-policy.ts) chỉ loại `CLOSED`. Không dịch giờ meetup theo ETA từng người.

| Lịch giả lập | Giờ hẹn tại địa điểm | Khi kiểm theo giờ hẹn |
|---|---|---|
| Thứ sáu 22:00 đến thứ bảy 02:00 | Thứ bảy 01:00 | Giữ vì đang trong ca mở |
| Cùng lịch, không có ca khác | Thứ bảy 02:00 | Loại nếu lịch đủ tin cậy vì đã đến giờ đóng |
| Thiếu lịch đủ tin cậy | Thứ bảy 01:00 | Giữ cùng thông tin chưa xác định |
| Lịch xác nhận mở liên tục | Trong khoảng lịch áp dụng | Giữ. Có thể thiếu mốc đóng để chấm phạt |

<a id="bước-6--weather-enrichment-và-policy"></a>

### 9.2. Hai cách dùng dự báo

[Open-Meteo adapter](../src/bounded-contexts/recommendations/infrastructure/adapters/open-meteo-weather.adapter.ts) làm tròn xuống đầu giờ UTC chứa lịch hẹn, đối chiếu dữ liệu tại cuối khoảng một giờ và kiểm tra chân trời 7 ngày. Khi giờ hẹn đã qua, cuối khoảng dự báo chạm hoặc vượt chân trời, thiếu hàng hoặc sai số liệu, không suy ra trời khô. Với xác suất mưa $q$ theo phần trăm và lượng mưa $x$ mm, [scoreWeatherForecast](../src/bounded-contexts/recommendations/application/services/weather-policy.ts) dùng

$$
S=(q/100)\min(x/2,1).
$$

`FILTER_OUTDOOR` loại khi $S\ge0.4$ **hoặc** $x\ge5$ nếu dự báo hợp lệ. Ví dụ 50% và 2 mm cho 0,5. Khi tất cả bị loại, khôi phục tập trước lọc và ghi `WEATHER_FILTER_RELAXED`, effective policy là `WARN_ONLY`. Thiếu provider có thể hạ xuống `OFF`. Trong tìm thích nghi, engine dùng lại dự báo lọc tại cùng tọa độ giữa các mức bán kính.

[WARN_ONLY](../src/bounded-contexts/recommendations/application/services/displayed-place-weather.ts) lấy theo lô sau Top-K với thời gian tối đa 1.500 ms hoặc phần deadline còn lại nếu ngắn hơn. `POSSIBLE_RAIN` dùng ngưỡng xác suất 60%. Nếu yêu cầu `FILTER_OUTDOOR` rồi được nới thành `WARN_ONLY`, lượt sử dụng dự báo đã lấy lúc lọc. Lượt chỉ gọi thêm lô sau xếp hạng khi `weatherPolicy` được yêu cầu là `WARN_ONLY`. Vì vậy cùng dự báo 50% và 2 mm sẽ kích hoạt điều kiện loại ở `FILTER_OUTDOOR` nhưng chưa đủ ngưỡng cảnh báo ở `WARN_ONLY`. Theo taxonomy, `park` là outdoor, `movie` và `mall` là indoor, các gốc khác có thể unknown.

$S$ là điểm sàng lọc mưa. Chia $q$ cho 100 đổi phần trăm thành tỷ lệ. Chia $x$ cho 2 lấy 2 mm làm mốc, rồi dùng $\min$ chặn hệ số ở 1. Mốc 2 mm, 0,4 và 5 mm là quy tắc thiết kế. Ngưỡng riêng 5 mm còn xử lý được trường hợp mưa lớn với xác suất thấp.

| Dữ kiện giả lập tại công viên | Điểm $S$ | Khi yêu cầu lọc ngoài trời |
|---|---:|---|
| 20%, 0,5 mm | $0,2\times0,25=0,05$ | Giữ |
| 90%, 0,1 mm | $0,9\times0,05=0,045$ | Giữ. Nếu dùng `WARN_ONLY` và vào Top-K thì đủ ngưỡng cảnh báo |
| 30%, 5 mm | $0,3\times1=0,3$ | Loại theo lượng mưa, trừ trường hợp phải phục hồi cả tập |
| Thiếu dự báo | Chưa xác định | Giữ và ghi dấu hiệu thiếu dữ liệu |

[Ví dụ sàng lọc](#walkthrough) theo dõi 10 bản ghi qua từng điều kiện đến ba địa điểm đủ tuyến.

<a id="s10"></a>

## 10. Xây dựng bảng thời gian di chuyển

Một quán ở bên kia sông có thể gần theo đường thẳng nhưng phải đi vòng qua cầu. Engine hỏi dịch vụ định tuyến cho từng điểm xuất phát và từng địa điểm. Bảng dưới lấy bốn cột A–D từ [ví dụ xuyên suốt](#s13), đơn vị giây.

| Người xuất phát | A | B | C | D |
|---|---:|---:|---:|---:|
| An | 240 | 660 | 1.080 | 300 |
| Bình | 540 | 600 | 420 | 960 |
| Chi | 1.140 | 600 | 180 | 360 |

Mỗi hàng là một người, mỗi cột là một nơi. Ô Bình–D bằng 960 giây, tức 16 phút. Có $3\times4=12$ cặp. Ma trận $[t_{ij}]_{n\times h}$ có $n$ điểm xuất phát và $h$ đích. $i$ đánh số người, $j$ đánh số nơi và $t_{ij}$ là thời lượng của cặp.

```mermaid
flowchart TD
  A[Người có vị trí và nơi qua lọc] --> B[Chia người theo phương tiện]
  B --> C[Lập lô điểm đi và điểm đến]
  C --> D[Gửi Routes]
  D --> E[Ghép phản hồi vào đúng hàng và cột]
  E --> F{Cột có tuyến cho mọi người?}
  F -->|Có| G[Chuyển sang tính điểm]
  F -->|Thiếu tuyến đã xác nhận| H[Loại cột]
  F -->|Lỗi provider| I[Xử lý theo chính sách định tuyến]
```

| Mốc | Cách sử dụng |
|---|---|
| `requestedAt` | Đồng hồ khi dựng context, dùng để truy vết và chọn dữ liệu đánh giá |
| `createdAt` | Thời điểm tạo bản ghi, mốc kiểm tra quá hạn |
| Lúc gửi từng batch | [GoogleRoutesAdapter](../src/bounded-contexts/recommendations/infrastructure/adapters/google-routes.adapter.ts) gửi origin, destination, mode và routing preference, không truyền `departureTime` |
| `scheduledAtSnapshot` | Giờ đã chốt để xét mở cửa, sắp đóng, dự báo và freshness |
| `completedAt` | Kết thúc tính, khác thời điểm nhìn thấy kết quả `shownAt` |

ETA là `duration` trả về cho yêu cầu Routes lúc gọi. `staticDurationSeconds` nếu có là quan sát bổ sung. Khi dùng traffic, các batch có thể được gửi ở các thời điểm khác nhau. Người dùng lên lịch nhiều ngày sau không nên đọc số giây này như dự báo khởi hành cho buổi hẹn.

[RouteBatchPlanner](../src/bounded-contexts/recommendations/application/services/route-batch-planner.ts) sắp ID, tách `DRIVE` và `TWO_WHEELER`, thử kích thước khối $a\times b$ với $ab\le625$. Mỗi mode có $n_g$ người và $h$ đích. Số phần tử và số request logic cho một lượt đầy đủ là

$$
E=\sum_g n_g h=nh,\qquad B=\sum_g\left\lceil n_g/a_g\right\rceil\left\lceil h/b_g\right\rceil .
$$

Planner ưu tiên ít request, rồi nhiều phần tử mỗi khối, rồi nhiều điểm xuất phát. Retry hay fallback có thể làm số phần tử gửi thực tế vượt số phần tử logic.

$g$ đánh số nhóm phương tiện. $n_g$ là số người trong nhóm, $a_g$ và $b_g$ là kích thước khối theo số người và đích. $E$ đếm cặp người–địa điểm, $B$ đếm lô logic. $\lceil x\rceil$ làm tròn lên để tính cả lô cuối chưa đầy. Với 3 người cùng phương tiện và 4 đích, một khối đủ cho 12 phần tử. Với 30 người cùng phương tiện và 30 đích, tách theo đích thành 20 và 10 cho $\lceil30/30\rceil\lceil30/20\rceil=2$ lô. Với 20 xe máy và 10 ô tô, mỗi nhóm có một lô riêng. Trần 625 là cấu hình planner của dự án.

[RouteMatrixService](../src/bounded-contexts/recommendations/application/services/route-matrix.service.ts) ghép theo cặp thay vì tin thứ tự HTTP. Trùng cặp hoặc số không hợp lệ là lỗi. Ở chế độ cố định, phần tử thiếu được đánh dấu `MISSING_ELEMENT`. Nhánh adaptive xem thiếu phản hồi hoặc lỗi khác `ROUTE_NOT_FOUND` và mã 5 là lỗi provider, tránh mở rộng do kết quả không xác định. Khi giảm từ `TRAFFIC_AWARE` sang `TRAFFIC_UNAWARE` sau lỗi, service tính lại, xóa trạng thái đã kiểm của tìm thích nghi và ghi `TRAFFIC_DATA_UNAVAILABLE`. Vượt ngân sách không cho phép thử vượt trần. Nếu $0<m<K$, trả $k=m$ với `RESULT_COUNT_BELOW_REQUESTED_K`.

<a id="s11"></a>

## 11. Tính mức độ phù hợp với từng thành viên

Thời gian đi đo bằng giây, sở thích là nhãn và đánh giá dùng thang sao. Để kết hợp, engine đưa chúng về cùng thang từ 0 đến 1, nhân từng điểm với trọng số tương ứng rồi cộng. Điểm cao thể hiện mức phù hợp theo quy tắc của dự án. Khi đọc các công thức, $i$ là thành viên và $j$ là địa điểm. Theo dõi ô Bình–D từ bảng tuyến để thấy các phép tính nối tiếp nhau.

```mermaid
flowchart LR
  R[Tuyến đủ cặp] --> T[Điểm đi lại]
  A[Tag đã phân loại] --> P[Khớp sở thích]
  B[Rating và số đánh giá] --> Q[Điểm chất lượng]
  T --> U[Tổng có trọng số]
  P --> U
  Q --> U
  U --> V[Trừ phạt sắp đóng và kẹp]
  V --> B1[Xếp hạng cơ sở]
  V --> B2[Trừ năm khoản nếu có bằng chứng]
  B2 --> B3[Xếp hạng sau điều chỉnh]
  B1 --> G[So hai phương án ở hạng nhất]
  B3 --> G
  G --> X[Chọn toàn bộ một thứ tự]
  B1 -.-> Y[Đo đối chứng riêng]
```

[FeatureBuilder.build](../src/bounded-contexts/recommendations/application/services/feature-builder.ts) nối theo ID người và khóa ứng viên. [MemberUtilityService.score](../src/bounded-contexts/recommendations/application/services/member-utility.service.ts) tính ba thành phần sau. Điểm càng cao thì mức phù hợp theo mô hình càng lớn. Các tham số lấy từ [recommendation-config](../src/bounded-contexts/recommendations/application/recommendation-config.ts).

### 11.1. Quy đổi thời lượng thành điểm di chuyển

$$
T_{ij}=\exp(-t_{ij}/\tau),\qquad \tau=1200\ \text{giây}.
$$

ETA bằng 0 cho 1. Sau 20 phút còn $e^{-1}\approx0.3679$, sau 40 phút còn 0,1353. Tăng $\tau$ làm điểm giảm chậm hơn. Khoảng cách tính bằng mét được kiểm tra và lưu, không cộng vào điểm lần nữa. Giá trị âm, NaN hoặc vô hạn của thời lượng hay khoảng cách khiến scorer từ chối đầu vào.

$t_{ij}$ là số giây trong ma trận tuyến, $\tau$ là mốc suy giảm cùng đơn vị và $T_{ij}$ là điểm di chuyển. $\exp(x)=e^x$ với $e\approx2,71828$. Hàm này giảm liên tục khi chuyến dài hơn và luôn cho kết quả dương với ETA hợp lệ. Mốc 20 phút xác định tốc độ giảm điểm. Giới hạn đi lại của từng người được xử lý riêng ở §11.5.

| ETA (phút) | 0 | 5 | 10 | 15 | 16 | 20 | 30 | 45 | 60 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| $T$ | 1,000000 | 0,778801 | 0,606531 | 0,472367 | 0,449329 | 0,367879 | 0,223130 | 0,105399 | 0,049787 |

Tại ô Bình–D, 16 phút đổi thành $16\times60=960$ giây. Chia cho 1.200 rồi đổi dấu được $-0,8$, nên $T=e^{-0,8}\approx0,449328964117$.

### 11.2. Đối chiếu danh mục với sở thích

[matchGroupPreferences](../src/bounded-contexts/recommendations/application/services/group-taxonomy.ts) chọn nhiều nhất một tag cho mỗi gốc. Tag con khớp ưu tiên hơn gốc. Trong các tag con, ưu tiên `avoid` rồi `high` rồi `normal`, duyệt mã đã sắp. Như vậy thích đồ ăn nói chung nhưng tránh lẩu vẫn cho 0,1 ở nơi khớp tag lẩu.

Gọi $M_{ij}$ là các tag khớp sau bước trên, $w_a>0$ mặc định 1 và $v_i(a)$ lần lượt bằng 1, 0,6, 0,1 cho high, normal, avoid.

$$
P_{ij}=\begin{cases}
\frac{\sum_{a\in M_{ij}}w_a v_i(a)}{\sum_{a\in M_{ij}}w_a} & M_{ij}\ne\varnothing\\
0.6 & M_{ij}=\varnothing .
\end{cases}
$$

Scorer loại tag trùng, ghi `matchedTags` và cờ `PREFERENCE` nếu thiếu. Hai tag độc lập cùng trọng số high và normal ở đầu vào scorer cho 0,8. Taxonomy hiện chọn một gốc cho một nơi nên không mặc định mọi ứng viên đều có nhiều tag được tính. `avoid` hạ điểm, không cấm tuyệt đối.

$P_{ij}$ là điểm sở thích của một cặp. $a$ là một tag trong tập khớp $M_{ij}$, $w_a$ là trọng số của tag và $v_i(a)$ là mức điểm theo sở thích của người đó. $\sum$ cộng các giá trị theo từng tag. Chia cho tổng trọng số tạo điểm trung bình có trọng số. Ký hiệu $\varnothing$ chỉ tập rỗng. Cùng địa điểm D có tag `coffee`, An và Chi chọn `normal` nên được 0,6, Bình chọn `high` nên được 1.

#### Vì sao chọn “tránh” vẫn có điểm?

`avoid` diễn tả mức ưu tiên thấp. So bốn quán cùng thời lượng 16 phút, cùng chất lượng 0,9 và đều đã qua bộ lọc danh mục. Phần đi lại và chất lượng đóng góp chung $0,6\times e^{-0,8}+0,1\times0,9\approx0,359597$. Chỉ thay mức khớp sở thích của một thành viên.

| Quan hệ với sở thích | Điểm sở thích P | Phần cộng vào U | Điểm cá nhân U |
|---|---:|---:|---:|
| Khớp `avoid` | 0,1 | 0,03 | 0,389597 |
| Không khớp tag nào | 0,6 mặc định | 0,18 | 0,539597 |
| Khớp `normal` | 0,6 | 0,18 | 0,539597 |
| Khớp `high` | 1 | 0,30 | 0,659597 |

Như vậy quán có tag bị tránh thấp hơn quán thiếu tag khớp **0,15 điểm**. Hai trường hợp ở giữa bằng điểm, nhưng khi thiếu tag khớp hệ thống lưu cờ `PREFERENCE`. Một quán bị tránh vẫn có thể xếp cao nếu thuận tiện hơn nhiều hoặc được người khác ưu tiên. Ngay ở bước lập truy vấn, chỉ `high` và `normal` đóng góp lượt ủng hộ. Quán vẫn có thể được tìm thấy nhờ thành viên khác hoặc danh mục chỉ định.

### 11.3. Cân nhắc điểm sao và số lượt đánh giá

Với rating $b_j$ trên thang 5 và số đánh giá nguyên không âm $c_j$,

$$
Q_j=\frac{b_j}{5}\min\left(1,\frac{\ln(1+c_j)}{\ln(1+999)}\right).
$$

Hệ số log giảm ảnh hưởng của rating có ít bằng chứng, bão hòa ở 999 lượt. Đây là quy tắc giảm điểm, không phải khoảng tin cậy thống kê. Rating 4 và 99 lượt cho $0.8\times2/3=0.5333$. Khi đủ đầu vào mà count bằng 0 thì $Q=0$. Nếu một trường là null thì $Q=0.6$ và gắn `PLACE_QUALITY`. Khi có đủ cả hai, rating ngoài miền hoặc count sai kiểu là lỗi.

$Q_j$ là điểm chất lượng dùng chung cho mọi người. $\ln$ là logarit tự nhiên và `log1p(c)` tính $\ln(1+c)$. Hệ số số lượt đánh giá tăng nhanh hơn ở vùng ít lượt rồi tăng chậm dần. Hàm $\min$ giữ hệ số tối đa ở 1. Cộng 1 để trường hợp 0 lượt vẫn tính được logarit.

| Dữ kiện giả lập | Điểm sao chuẩn hóa | Hệ số số lượt | Điểm $Q$ |
|---|---:|---:|---:|
| D có 4,5 sao, 999 lượt | $4,5/5=0,9$ | $\ln(1000)/\ln(1000)=1$ | 0,900000 |
| B có 4 sao, 99 lượt | $4/5=0,8$ | $\ln(100)/\ln(1000)=2/3$ | 0,533333 |
| Nơi có 5 sao, 2 lượt | $5/5=1$ | $\ln(3)/\ln(1000)\approx0,159040$ | 0,159040 |
| Thiếu số sao hoặc số lượt | Dùng giá trị mặc định | Bỏ qua phép tính | 0,600000 |

### 11.4. Điểm gốc và điểm dùng xếp hạng

$$
U_{ij}=0.6T_{ij}+0.3P_{ij}+0.1Q_j,\qquad
V^{close}_{ij}=\operatorname{clip}_{[0,1]}(U_{ij}-C_j).
$$

Trọng số không âm, tổng sai lệch so với 1 tối đa $10^{-9}$. Utility thành phần và tổng phải hữu hạn trong $[0,1]$. Với $T=0.60653,P=1,Q=0.53333$ được $U\approx0.71725$. Nếu không phạt thì $V=U$. Điểm gốc vẫn được lưu để kiểm chứng.

**Tính lại ô Bình–D.** $U_{ij}$ là điểm cá nhân gốc. Bộ trọng số trong mã là 0,6 cho di chuyển, 0,3 cho sở thích và 0,1 cho chất lượng. Tổng bằng 1 nên tổng có trọng số giữ thang điểm ban đầu. Di chuyển có ảnh hưởng lớn nhất khi các thành phần thay đổi cùng một lượng. Đây là tham số thiết kế, báo cáo chưa có bằng chứng rằng chúng được học từ dữ liệu hoặc tối ưu cho mọi nhóm.

| Thành phần | Dữ liệu gốc | Điểm thành phần | Trọng số | Đóng góp |
|---|---|---:|---:|---:|
| Di chuyển $T$ | 960 giây | 0,449329 | 0,6 | 0,269597 |
| Sở thích $P$ | `coffee`, `high` | 1 | 0,3 | 0,300000 |
| Chất lượng $Q$ | 4,5 sao và 999 lượt | 0,9 | 0,1 | 0,090000 |
| Tổng | | | 1 | **0,659597** |

Backend cộng các giá trị với độ chính xác đầy đủ, được $U\approx0,65959737847$. Bảng chỉ làm tròn để đọc. Kết quả tương ứng với ô người 2 ở D trong [bảng lặp lại bằng mã nguồn](#s13).

$V^{close}_{ij}$ là điểm sau khi trừ $C_j$, khoản sắp đóng của địa điểm. $\operatorname{clip}_{[0,1]}$ giữ giá trị trong đoạn từ 0 đến 1. Dùng hai bước để lưu được điểm ban đầu và tính riêng tác động của giờ đóng. Trong luồng tạo gợi ý, bằng chứng mở cửa theo giờ hẹn được dựng ở `OPEN_AT_SCHEDULED_TIME`. Hai lựa chọn `ANY` và `OPEN_AT_REQUEST_TIME` không cung cấp bằng chứng này cho khoản trừ.

[ClosingSoonEvaluator.evaluate](../src/bounded-contexts/recommendations/application/services/closing-soon.evaluator.ts) chỉ tính khi bật, xác nhận `OPEN` và suy ra mốc đóng tiếp theo. Với $\Delta$ là số giây từ giờ hẹn đến lúc đóng, cửa sổ $W=5400$ và hệ số $\alpha=0.15$ ngoài production,

$$
C_j=\alpha\operatorname{clip}_{[0,1]}(1-\Delta/W).
$$

Còn 45 phút thì trừ 0,075. Còn từ 90 phút thì không trừ. Thiếu mốc hoặc policy tắt cho trạng thái unknown và phạt 0. Production dùng `closing-policy-off-v1`, bỏ qua công thức khi cửa sổ bằng 0. [applyClosingPenalty](../src/bounded-contexts/recommendations/application/services/closing-soon-adjuster.ts) kẹp riêng từng ô. Nếu $U=0.04,C=0.075$ thì $V=0$, không âm.

### 11.5. Năm khoản trừ trong xếp hạng chính

Sau khi lọc ứng viên, tính ETA và điều chỉnh vì sắp đóng cửa, engine dùng năm khoản trừ dưới đây để đánh giá các ứng viên còn lại. Mỗi khoản bằng 0 nếu thiếu bằng chứng cần thiết.

$$
V^{final}_{ij}=\max(0,V^{close}_{ij}-P_T(i,j)-P_G(j)-P_B(i,j)-P_D(j)-P_P(i,j)).
$$

$P_T,P_G,P_B,P_D,P_P$ lần lượt là khoản trừ giới hạn đi lại, quy mô nhóm, ngân sách, ánh sáng và đỗ xe. $V^{final}_{ij}$ là điểm thử cho xếp hạng mới, còn điểm sử dụng thực tế phụ thuộc bước bảo vệ Top-1. Hàm $\max(0,\cdot)$ chặn điểm ở 0. Trong bảng, $L$ là giới hạn riêng theo giây, `ETA` là thời lượng tuyến cùng đơn vị và $n$ là số người dự kiến tham gia. Trừ điểm của địa điểm vào từng ô liên quan đúng một lần.

| Yếu tố | Dữ liệu và điều kiện | Công thức và ví dụ |
|---|---|---|
| Travel Limit | So ETA với giới hạn di chuyển dương của từng thành viên. ETA bằng giới hạn cho 0. | $P_T=0.075\operatorname{clip}_{[0,1]}((ETA-L)/L)$. Giới hạn 30 phút và ETA 45 phút cho 0,0375. |
| Group Fit | Xét food, coffee, dessert, bar, entertainment và live_music có `goodForGroups=false`. Đếm cả người đã chấp nhận tham gia nhưng chưa chia sẻ vị trí. Dữ liệu này cho biết mức phù hợp nói chung và không xác nhận số ghế. | $P_G=0.025\operatorname{clip}_{[0,1]}((n-1)/9)$. Nhóm 2 người trừ khoảng 0,00278. Nhóm 6 người trừ 0,01389. Từ 10 người trừ 0,025. |
| Budget | So ngân sách VND của từng người với giá tối thiểu mỗi người đã xác minh. Tại thời điểm xếp hạng, bản ghi giá phải đã được quan sát và chưa hết hạn. | $P_B=0.025$ nếu giá tối thiểu lớn hơn ngân sách. Giá 180.000 VND/người so với ngân sách 150.000 VND cho 0,025. |
| Daylight | Dùng giờ hẹn, tọa độ và cơ chế timezone hiện có để xác định trời đã tối. Chỉ xét địa điểm được phân loại `OUTDOOR`. | $P_D=0.01$ khi `AFTER_DARK`. Ví dụ công viên có giờ hẹn sau hoàng hôn. Weather Policy tiếp tục xử lý thời tiết riêng. |
| Parking | Xét riêng người đi `DRIVE` và category movie, mall, culture. Cả bảy trường parking phải là `false` rõ ràng. | $P_P=0.01$ khi đủ bằng chứng. Một trường `false` và sáu trường thiếu cho 0. Người đi xe máy được 0. |

Giá từ Google Text Search hiện thiếu đơn vị mỗi người, nên Budget cho 0 với dữ liệu adapter hiện cung cấp. Engine dùng nanos khi so tiền. Bằng chứng giá mỗi giờ, mỗi phòng hoặc cả nhóm giữ trung lập. Google Places có thể áp SKU Enterprise + Atmosphere khi yêu cầu `goodForGroups`, `reservable` và `parkingOptions` trên các truy vấn đủ điều kiện. Số lượt tìm kiếm và giới hạn gọi provider vẫn theo luồng hiện có.

**Chọn kết quả.** Ranker chạy với cùng ứng viên, strategy, seed và Top-K. Khi địa điểm hạng nhất thay đổi, engine dùng toàn bộ kết quả ban đầu nếu số người vượt Travel Limit tăng, tổng giây vượt tăng, ETA lớn nhất tăng quá 120 giây hoặc Least Misery tính từ utility sau giờ đóng giảm quá 0,03. Nếu utility giữ nguyên ở mọi ô, ranker chỉ chạy một lần. Snapshot lưu utility của kết quả được chọn và replay đọc trực tiếp snapshot. Các cờ shadow hiện có điều khiển phép đo riêng. [Công thức](../src/bounded-contexts/recommendations/domain/ranking-penalties.ts) · [Điều phối](../src/bounded-contexts/recommendations/application/services/rank-with-penalties.ts)

**Ví dụ tự xây dựng.** Hai người hẹn lúc 20:00, cùng đặt giới hạn 30 phút. Người đi ô tô có ngân sách 150.000 VND, người còn lại có 200.000 VND. Quán ăn A có giá xác minh 180.000 VND/người và `goodForGroups=false`. Điểm sau giờ đóng lần lượt là 0,80 và 0,771, ETA là 36 và 20 phút. Người đi ô tô chịu Travel Limit $0,075\times(36-30)/30=0,015$ và Budget 0,025. Cả hai cùng chịu Group Fit khoảng 0,00278. Điểm thử là $0,80-0,015-0,025-0,00278\approx0,75722$ và $0,771-0,00278\approx0,76822$.

Địa điểm B là trung tâm thương mại, có điểm sau giờ đóng 0,78 và 0,77, ETA 28 và 20 phút. Cả bảy lựa chọn đỗ xe được xác nhận đều không có, nên người đi ô tô chịu Parking 0,01. Hai điểm thử đều bằng 0,77. Nếu chỉ xét A và B với $k=1$, A được cả hai người xếp trước ở mốc ban đầu. Sau điều chỉnh, cả hai xếp B trước. B giảm thời gian vượt giới hạn từ 6 phút xuống 0, giảm ETA lớn nhất từ 36 phút xuống 28 phút và giảm điểm thấp nhất trên thang cơ sở từ 0,771 xuống 0,77. Kết quả mới qua kiểm tra bảo vệ. Daylight có thể xuất hiện trong ví dụ riêng với công viên được xác định là ngoài trời.

**Ví dụ bảo vệ danh sách cơ sở.** Giả sử sau khi trừ điểm, vị trí đầu đổi từ nơi có ETA 22 và 24 phút sang nơi có ETA 20 và 27 phút. Chuyến dài nhất tăng 3 phút, tức 180 giây. Ngưỡng cho phép là 120 giây, nên hệ thống giữ toàn bộ thứ tự cũ, kể cả các địa điểm phía sau. Bước bảo vệ chỉ so hai nơi đầu khi chúng khác nhau.

```mermaid
flowchart TD
  A[Xếp với điểm sau giờ đóng] --> B{Có ô điểm thay đổi vì năm khoản trừ?}
  B -->|Không| C[Dùng thứ tự cơ sở]
  B -->|Có| D[Xếp lại với điểm điều chỉnh]
  D --> E{Nơi đầu có đổi?}
  E -->|Không| F[Dùng thứ tự điều chỉnh]
  E -->|Có| G{Vi phạm một trong bốn điều kiện bảo vệ?}
  G -->|Có| C
  G -->|Không| F
```

<a id="s12"></a>

## 12. Xếp hạng địa điểm cho cả nhóm

Mã thực thi của chương nằm ở [GroupRankerService.rank, buildMemberRanks, dominates và rankFairPareto](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts). Đầu vào phải có đúng một feature cho từng cặp, đủ người trong từng cột và $1\le k\le m$. Ranker kiểm tra kích thước cột. Việc bảo đảm không lặp ID còn phụ thuộc khâu ghép dữ liệu và ràng buộc lưu trữ.

Nếu một quán tiết kiệm tổng thời gian nhưng một người phải đi rất xa, cách xếp theo tổng và cách ưu tiên người đi lâu nhất có thể chọn hai quán khác nhau. Fair Pareto dùng mức ưu tiên của từng người, trong đó thời gian đi chỉ là một phần của điểm. `CreateRecommendationRunUseCase` gán `fair-pareto-v1` cho lượt mới. Min-Sum và Min-Max là các chiến lược thực thi được trong ranker và dùng để đối chiếu, chẳng hạn trong evaluator ngoại tuyến. Khi lớp bảo vệ hạng nhất chọn lại danh sách cơ sở, cả hai lần xếp vẫn dùng Fair Pareto. [Điểm gán chiến lược](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts).

#### Điểm nào thực sự quyết định thứ tự?

| Chiến lược | So sánh đầu tiên | Dữ liệu còn được dùng ở đâu? |
|---|---|---|
| Min-Sum | ETA trung bình chia 1.200 rồi cộng chi phí điều chỉnh | Khi cùng số người và không phạt, kết quả tương đương tối thiểu tổng ETA. Hòa thì xét khóa địa điểm |
| Min-Max | ETA lớn nhất chia 1.200 rồi cộng chi phí điều chỉnh | Hòa thì xét chi phí Min-Sum rồi khóa |
| Fair Pareto | Chuyển điểm sau điều chỉnh thành hạng cho từng người, xác định tập Pareto rồi mô phỏng tần suất vào Top-K | Trong tập mô phỏng, khi bằng tần suất thì ưu tiên điểm thấp nhất cao hơn, điểm trung bình cao hơn, ETA lớn nhất nhỏ hơn, rồi khóa |

Điểm đi lại, sở thích và chất lượng đã tác động vào hạng cá nhân trước khi mô phỏng. Việc chuyển sang hạng làm mất **độ chênh điểm**. Chẳng hạn 0,81 so với 0,80 và 0,95 so với 0,40 đều thành hạng 1 và 2 khi chỉ có hai nơi. Nếu thứ hạng của mọi người giữ nguyên, cùng tập, seed và k sẽ cho cùng tần suất. Điểm gốc vẫn có thể làm thay đổi kết quả phá hòa và kiểm tra bảo vệ hạng nhất. Độ chênh ETA phục vụ giải thích. Thuật toán hiện chạy Monte Carlo bên trong Fair Pareto, kể cả khi tập vừa đủ k. Hai chiến lược thời gian phục vụ đối chứng.

### 12.1. Hạng cá nhân và đại lượng nhóm

Với điểm của kết quả được chọn $V$ (điểm sau năm khoản trừ hoặc điểm sau giờ đóng khi dùng lại kết quả ban đầu), lượng tử hóa rồi tính hạng cạnh tranh

$$
z_{ij}=\operatorname{round}(V_{ij}/10^{-6}),\qquad
r_{ij}=1+|\{a:z_{ia}>z_{ij}\}|.
$$

Sắp $z$ giảm dần rồi khóa chuẩn tăng dần. Hai điểm cùng ô nhận cùng hạng, chẳng hạn 1, 1, 3. Chênh lệch nhỏ hơn epsilon vẫn có thể nằm hai phía biên làm tròn. Khi thiếu `rankingUtility`, ranker dùng `memberUtility`. Nếu truyền map phạt chung trong đối chứng, ranker trừ thêm khoản đó trước khi tính chỉ số, không kẹp thêm ở bước này.

$$
G_j=\frac1n\sum_i V_{ij},\qquad L_j=\min_i V_{ij},\qquad
\bar t_j=\frac1n\sum_i t_{ij},\quad t_j^*=\max_i t_{ij},\quad D_j=t_j^*-\min_i t_{ij}.
$$

$G$ mô tả mức trung bình, $L$ cho thấy người có điểm thấp nhất, $D$ đo chênh lệch thời lượng. Một nơi ai cũng đi xa có thể có $D=0$.

$i$ là người, $j$ là nơi đang xét, $a$ là một nơi đem so và $n$ là số người có tuyến. $z$ là ô điểm đã làm tròn cho mục đích đồng hạng, $r$ là thứ hạng cá nhân. Dấu giá trị tuyệt đối quanh một tập chỉ số lượng phần tử. Ví dụ ba điểm 0,7000002, 0,7000001 và 0,61 rơi vào các ô 700000, 700000 và 610000, nên hạng là 1, 1, 3.

Với D trong [ví dụ](#s13), $G_D\approx(0,7373+0,6596+0,7145)/3\approx0,7038$. $L_D\approx0,6596$ là điểm của thành viên ít phù hợp nhất. ETA trung bình $\bar t_D=(300+960+360)/3=540$ giây, max $t_D^*=960$ giây và chênh $D_D=960-300=660$ giây. Ba đại lượng đo giây này cùng đọc từ ma trận tuyến.

### 12.2. Hai phương án so sánh theo thời gian

Gọi $c_j$ trong riêng mục này là khoản trừ sắp đóng cửa hiệu dụng của ranker, $g_j$ là phạt chung truyền riêng và $a_{ij}$ là tổng `rankingPenalty`, `personalTravelPenalty` và `personalBudgetPenalty` của ô đó. `rankingPenalty` ghi mức giảm thực tế sau khi chặn điểm ở 0. Hai trường cá nhân còn lại có thể được đưa vào ở nhánh đo đối chứng. Khi không có field `sharedClosingPenalty`, ranker suy $c_j$ từ $U-V-g_j$ của **hàng đầu tiên** sau điều chỉnh. Vì có kẹp điểm, con số suy ra có thể nhỏ hơn mức phạt danh nghĩa. Không trừ lại các khoản này vào $G$.

$$
A_j=\bar t_j/\tau+c_j+g_j+\frac1n\sum_i a_{ij},\qquad
B_j=t_j^*/\tau+c_j+g_j+\max_i a_{ij}.
$$

- `min-sum` sắp tăng theo $(A_j,\mathrm{key})$. Với cùng $n$ và không phạt, tối thiểu trung bình cũng tối thiểu tổng.
- `min-max` sắp tăng theo $(B_j,A_j,\mathrm{key})$. Hai cực đại ETA và phạt có thể thuộc hai người khác nhau.

Hai nhánh tính hạng và mức Pareto để báo cáo. `inclusionProbability=null` vì chúng bỏ qua bước lấy mẫu. Trọng số tag và rating không trực tiếp tham gia hai comparator này.

$A_j$ và $B_j$ là hai chỉ số chi phí không đơn vị. Chia ETA cho $\tau$ (1.200 giây ở cấu hình này) đưa thời lượng về thang tương thích để cộng các khoản trừ chuyển thành chi phí. Nếu phạt bằng 0, D có $A_D=540/1200=0,45$ và $B_D=960/1200=0,8$. B có $A_B=620/1200\approx0,5167$ và $B_B=660/1200=0,55$. Vậy Min-Sum ưu tiên D khi so hai nơi và Min-Max ưu tiên B. Least Misery của Fair Pareto nhìn vào điểm tổng hợp thấp nhất, nên thành viên có điểm thấp nhất có thể khác người có chuyến dài nhất.

### 12.3. Quan hệ trội và tập lấy mẫu

Nếu mọi người đều xếp A ít nhất ngang B và có người xếp A cao hơn, A **lấn át** B theo Pareto. Với hai người, hạng $(1,2)$ lấn át $(2,2)$. Hạng $(1,3)$ và $(2,1)$ thể hiện sự đánh đổi, mỗi nơi có một người ưu tiên. Hai vector giống nhau không lấn át nhau. Biên Pareto gồm những nơi chưa bị nơi nào lấn át. Fair Pareto của MeetUp bổ sung cách tính mức, gom tập mô phỏng và phân thứ tự theo tần suất.

Trong công thức, $a$ và $j$ là hai nơi, $i$ là một người, $\forall$ nghĩa là mọi người, $\exists$ nghĩa là có ít nhất một người, $\land$ yêu cầu đồng thời hai điều kiện và $\ell_j$ là mức của địa điểm $j$.

$$
a\prec j\iff(\forall i:r_{ia}\le r_{ij})\land(\exists i:r_{ia}<r_{ij}),\qquad
\ell_j=1+|\{a:a\prec j\}|.
$$

Mức 1 là biên Pareto. **Mức trong mã bằng một cộng số ứng viên trội hơn nó khi so từng cặp.** Không bóc tuần tự từng biên. Một nơi bị hai nơi cùng mức 1 trội hơn có thể nhận mức 3 dù không có mức 2.

Chọn mức nhỏ nhất $b$ sao cho tập $F=\{j:\ell_j\le b\}$ có ít nhất $k$ nơi. Lấy trọn mức cuối, không cắt tùy tiện theo khóa. Nếu $|F|=k$ thì mọi phần tử trong tập có xác suất 1.

```mermaid
flowchart TD
  A[Nhóm feature theo khóa] --> B[Hạng từng người và chỉ số nhóm]
  B --> C[Đếm số nơi trội từng cột]
  C --> D{Strategy}
  D -->|min-sum| E[Sắp A rồi khóa]
  D -->|min-max| F[Sắp B rồi A rồi khóa]
  D -->|fair-pareto-v1| G[Lấy trọn các mức đủ k]
  G --> H[Mẫu trọng số và Top-K]
  H --> I[Tần suất và luật phá hòa]
  I --> J[Nối phần còn lại theo mức]
  E --> K[Gán finalRank từ 1]
  F --> K
  J --> K
```

Chẳng hạn trong [ví dụ năm nơi](#s13), cả A và D đều lấn át E khi so từng hàng hạng. E có mức $1+2=3$. Bốn nơi A–D cùng mức 1 và đã đủ $k=3$ vị trí cần chọn, nên engine giữ cả bốn để mô phỏng. Nếu có đúng ba nơi trong tập, mỗi nơi được chọn trong mọi lượt. K hiệu dụng được giảm ở bước định tuyến nếu số cột đủ tuyến nhỏ hơn yêu cầu, nên ranker luôn nhận đủ địa điểm cho k vị trí.

### 12.4. Một lượt Monte Carlo được tính như thế nào?

Khi nhóm có nhiều lựa chọn đáng cân nhắc, kết quả phụ thuộc cách ưu tiên từng thành viên. Monte Carlo thử nhiều bộ trọng số rồi đếm số lần mỗi nơi xuất hiện trong danh sách ngắn. Ở đây trọng số phân bổ giữa **thành viên**, khác với trọng số dành cho di chuyển, sở thích và chất lượng ở §11.

```mermaid
flowchart TD
  A[Tập ứng viên và thứ hạng từng người] --> B[Sinh một số cho mỗi người từ seed]
  B --> C[Đổi thành trọng số dương có tổng bằng 1]
  C --> D[Tính hạng có trọng số cho từng nơi]
  D --> E[Sắp tăng dần và cộng lượt cho k nơi đầu]
  E --> F{Đủ số lượt?}
  F -->|Chưa| B
  F -->|Đủ| G[Chia số lần xuất hiện cho tổng số lượt]
```

[Validator](../src/bounded-contexts/recommendations/application/services/recommendation-request-validator.ts) tạo chuỗi JSON chuẩn theo thứ tự các field scope, topK, chế độ nhóm hoặc categories đã sắp, openingFilter và radiusMeters. `rankingSeed` là 16 ký tự hex đầu của SHA-256 chuỗi đó. Nếu gửi weatherPolicy tường minh, hash kiểm tra idempotency bao gồm policy nhưng seed vẫn lấy từ chuỗi cơ sở. Bỏ policy và gửi `WARN_ONLY` có thể khác hash dù cùng hành vi.

Ranker sắp participant ID, trộn seed qua `hashSeed` 32 bit rồi dùng `mulberry32-v1`. Với mỗi mẫu $h$ và người $i$, `open01` tránh hai biên 0 và 1 trước khi lấy log.

$$
x_i=-\ln u_i,\qquad w_i=x_i/\sum_a x_a,\qquad
Z_j=\sum_i w_i r_{ij},\qquad
p_j=\frac1s\sum_{h=1}^s \mathbf{1}\{j\in\operatorname{TopK}_h\}.
$$

Chuẩn hóa các mẫu mũ tương ứng với trọng số Dirichlet đều trên simplex trong mô hình lấy mẫu độc lập. Mỗi lần sắp $Z$ tăng rồi khóa tăng, cộng 1 cho k nơi đầu. Với $s=1000$, bước xác suất là 0,001. Sai số chuẩn nhị thức tham khảo $\sqrt{p(1-p)/s}$ tối đa khoảng 0,0158. Đây là độ dao động nếu lấy mẫu lại, không phải sai số dự báo hành vi người dùng. Giữ seed, dữ liệu, thứ tự và phiên bản runtime giúp tái lập kết quả.

| Ký hiệu | Ý nghĩa |
|---|---|
| $u_i,x_i,w_i$ | Số giả ngẫu nhiên trong khoảng mở $(0,1)$, giá trị dương sau khi lấy logarit đổi dấu và trọng số cuối của người $i$ |
| $Z_j,r_{ij}$ | Tổng hạng có trọng số của nơi $j$ và hạng cá nhân. Tổng càng nhỏ càng ưu tiên |
| $s,h,k$ | Tổng số lượt, chỉ số lượt và số địa điểm lấy mỗi lượt |
| $p_j,\mathbf 1$ | Tần suất lọt Top-K và hàm cho 1 nếu địa điểm được chọn, 0 nếu không được chọn trong lượt đó |

Với hai người, giả sử lấy $u_1=e^{-4}$ và $u_2=e^{-1}$. Vì $\ln(u)<0$ khi $0<u<1$, $x_1=4$ và $x_2=1$. Chia mỗi số cho tổng 5 được $w_1=0,8$ và $w_2=0,2$. Đây là giá trị minh họa để tính tay. Bộ sinh số của engine lấy các giá trị từ seed.

Hai người xếp A ở $(1,3)$, B ở $(2,2)$ và C ở $(3,1)$. Người đầu thích A nhất, người sau thích C nhất. Cả ba nơi cùng mức 1 vì mỗi cặp đều có sự đánh đổi. Với $k=2$, cả ba cùng tham gia mô phỏng. Lượt đầu cho $Z_A=0,8\times1+0,2\times3=1,4$, $Z_B=2$ và $Z_C=2,6$. Ở lượt thứ ba cả ba bằng điểm, nên khóa A, B, C quyết định thứ tự.

| Lượt | Trọng số người 1 / 2 | $Z_A$ | $Z_B$ | $Z_C$ | Thứ tự | Top-2 | Tích lũy A / B / C |
|---:|---|---:|---:|---:|---|---|---|
| 1 | 0,8 / 0,2 | 1,4 | 2 | 2,6 | A, B, C | A, B | 1 / 1 / 0 |
| 2 | 0,2 / 0,8 | 2,6 | 2 | 1,4 | C, B, A | C, B | 1 / 2 / 1 |
| 3 | 0,5 / 0,5 | 2 | 2 | 2 | A, B, C | A, B | 2 / 3 / 1 |
| 4 | 0,6 / 0,4 | 1,8 | 2 | 2,2 | A, B, C | A, B | 3 / 4 / 1 |
| 5 | 0,1 / 0,9 | 2,8 | 2 | 1,2 | C, B, A | C, B | 3 / 5 / 2 |

Chia cho 5 lượt được 0,6, 1 và 0,4. Tổng là 2 vì mỗi lượt ghi đúng hai nơi. Với mã thực tế, B trong [ví dụ A–E](#s13) được chọn 902 lần ở $k=3$, nên $p_B=902/1000=0,902$. 90,2% ở đây là số lượt mô phỏng có B trong Top-3. Khả năng nhóm thật bỏ phiếu cho B cần dữ liệu hành vi và một mô hình dự báo riêng. Monte Carlo hiện mô phỏng các bộ trọng số và giữ nguyên quy tắc tính điểm trong mỗi lượt.

### 12.5. Ghép kết quả mô phỏng và xử lý đồng hạng

```text
compute ranks, metrics and level for all candidates
if min-sum: sort by A ascending, key ascending
if min-max: sort by B ascending, A ascending, key ascending
if fair:
  take full levels until size >= k
  repeat s times: draw weights, sort pool by weighted rank, count first k
  tie = leastMisery descending, groupUtility descending, maxEta ascending, key ascending
  head = sort pool by probability descending, then tie
  tail = sort outside pool by level ascending, then tie
  concatenate head and tail
number all rows from 1, expose only ranks <= k
```

Trong pool, mức Pareto không đứng trước xác suất. Ngoài pool, `null` có nghĩa chưa được lấy mẫu, khác xác suất đo được bằng 0. Bất biến kiểm tra là $\sum_{j\in F}p_j=k$ trong sai số dấu phẩy động. Danh sách cuối có thể khác bất kỳ mẫu cụ thể nào.

| Tiêu chí | min-sum | min-max | fair-pareto-v1 |
|---|---|---|---|
| Ưu tiên | Thời gian trung bình | Chuyến lâu nhất | Tần suất theo ưu tiên cá nhân |
| Phù hợp khi | Cần giảm tổng di chuyển | Muốn bảo vệ người đi xa | Cần tính cả sở thích và chất lượng |
| Điểm yếu | Có thể bỏ quên một người | Nhạy với một ETA cực lớn | Mất biên độ điểm, phụ thuộc pool và mẫu |
| Giải thích | Chi phí trung bình | Chi phí tệ nhất | Hạng, mức và xác suất |
| Chi phí sau tính chung | Sắp $m$ nơi | Sắp $m$ nơi | Thêm $s$ lượt sắp tập con, xem [độ phức tạp](#s20) |

<a id="compare"></a>

### 12.6. Ba chiến lược trả lời ba câu hỏi khác nhau

**Min-sum** tìm phương án có chi phí đi lại trung bình thấp nhất sau chuẩn hóa và cộng phạt. Với cùng tập người, giảm trung bình cũng giảm tổng số phút cả nhóm dành cho việc đi lại. Dùng làm mốc so sánh khi ưu tiên tiết kiệm tổng thời gian. Khi đọc kết quả, kiểm tra thêm ETA lớn nhất vì nhiều chuyến ngắn có thể che một chuyến rất dài.

**Min-max** xét chi phí của chuyến dài nhất trước. Đây là cách giới hạn tình huống bất lợi nhất xét theo thời gian. Khi hai nơi có cùng chi phí cực đại, ưu tiên chi phí trung bình nhỏ hơn. Dùng làm mốc khi một người đi quá xa có thể khiến cả nhóm hủy hẹn. Người đi lâu nhất chưa chắc là người có điểm thấp nhất, vì điểm còn phụ thuộc sở thích.

**Fair Pareto** dùng thứ tự ưu tiên riêng của mỗi người. Một nơi bị trội khi một nơi khác được mọi người xếp ít nhất ngang bằng và có ít nhất một người xếp cao hơn. Engine chọn đủ mức cho k kết quả rồi đếm tần suất vào Top-K trên nhiều bộ trọng số. Dùng khi muốn đưa cả sở thích, chất lượng và di chuyển vào quyết định. Từ “fair” mô tả cách cân nhắc nhiều người, không bảo đảm mọi người nhận điểm tối thiểu như nhau.

| Điều cần so | `min-sum` | `min-max` | `fair-pareto-v1` |
|---|---|---|---|
| Đại lượng quyết định đầu tiên | $A_j$ nhỏ nhất | $B_j$ nhỏ nhất | $p_j$ lớn nhất trong pool |
| Một người đi thêm 10 phút, các phần khác giữ nguyên | Nếu nhóm 3 người, ETA trung bình tăng 200 s, chi phí tăng 1/6 | Có thể không đổi tiêu chí đầu nếu người đó vẫn không đi lâu nhất | Giảm điểm cá nhân. Nếu hạng không đổi, xác suất có thể giữ nguyên nhưng tiêu chí phá hòa vẫn có thể đổi |
| Chỉ đổi sở thích, giữ nguyên tập nơi, ETA và mọi khoản phạt | Không đổi comparator | Không đổi comparator | Có thể thay điểm, hạng, mức và pool |
| Phạt chung sắp đóng | Cộng vào chi phí | Cộng vào cả hai chi phí | Hạ điểm từng người trước khi tính hạng |
| Nếu chạy thử với phạt cá nhân | Cộng mức trung bình | Cộng mức tối đa vào khóa đầu | So lại hạng từng người sau điều chỉnh thử |
| Khi khóa đầu bằng nhau | Khóa chuẩn | Chi phí trung bình rồi khóa chuẩn | Điểm thấp nhất cao hơn, trung bình cao hơn, ETA max nhỏ hơn rồi khóa chuẩn |
| Tăng K với cùng đầu vào và seed | Cắt danh sách dài hơn | Cắt danh sách dài hơn | Có thể thay pool và tần suất, cả Top-1 cũng có thể đổi |
| Rủi ro khi diễn giải | Ít tổng phút chưa chắc ít chênh lệch | Giảm chuyến dài nhất chưa chắc đúng sở thích | Xác suất vào Top-K không phải xác suất được bỏ phiếu |
| Cách gọi hiện tại | `rank(features, 'min-sum', k, seed)` | `rank(features, 'min-max', k, seed)` | `rank(features, 'fair-pareto-v1', k, seed)` |

Đây là các lời gọi nội bộ trên cùng [GroupRankerService](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts). Để so sánh công bằng, giữ nguyên tập cột đủ tuyến, feature, configuration, k và seed. Đừng gọi Places ba lần vì tập ứng viên có thể thay đổi. HTTP tạo run không nhận `rankingStrategy`. `recommendationMode=balanced` ở meetup không phải công tắc đổi một trong ba comparator.

<a id="walkthrough"></a>

### 12.7. Ví dụ sàng lọc và đối chiếu khi ba chiến lược chọn ba nơi khác nhau

Tình huống này dùng dữ liệu giả lập để so sánh ba tiêu chí sau khi áp dụng các bộ lọc. Ba người hẹn lúc 19 giờ thứ sáu, giờ Việt Nam. Meetup lưu `searchRadiusM=5000`. Đã chốt lịch, có đủ ba vị trí, đã hết hạn thu thập và cả ba đi xe máy. Host gửi một khóa idempotency mới cùng body dưới đây.

```json
{
  "topK": 2,
  "categoryMode": "group_preferences",
  "filters": {
    "radiusMeters": 2000,
    "openingFilter": "OPEN_AT_SCHEDULED_TIME",
    "weatherPolicy": "FILTER_OUTDOOR"
  }
}
```

Tọa độ lần lượt là (10.77, 106.69), (10.77, 106.70), (10.77, 106.71). Tâm trung bình là (10.77, 106.70). Ba người có sở thích theo cùng thứ tự như sau.

| Gốc | Người 1 | Người 2 | Người 3 |
|---|---|---|---|
| food | normal | normal | avoid |
| park | normal | avoid | high |
| coffee | high | high | normal |

Planner ưu tiên coffee, park, food. Để kiểm tra bộ lọc, giả lập 10 bản ghi thô từ nhiều nguồn, gồm một bản trùng và một kết quả sai nhóm. Giả sử lịch tuần của nơi còn mở là 08 giờ đến 22 giờ, không có phạt sắp đóng.

| Dữ liệu giả lập | Kết quả xử lý |
|---|---|
| Quán Chi xuất hiện hai lần với cùng ID, cách tâm 500 m | Gộp thành một nơi. 10 bản ghi còn 9 khóa |
| Quán Cũ đóng vĩnh viễn và cách 2.400 m | Loại vì đóng vĩnh viễn trước khi xét bán kính |
| Nhà hàng Xa cách 2.600 m | Ngoài mức 2.000 m dù nằm trong 5.000 m lưu trên meetup |
| Rạp Phim cách 800 m | Gốc movie không thuộc ba nhóm. Sau ba điều kiện cục bộ còn 6 nơi |
| Quán Sớm cách 700 m, đóng lúc 18 giờ | Loại vì đã đóng lúc hẹn. Còn 5 nơi |
| Công viên Mưa cách 900 m, dự báo 80% và 2 mm | $S=0.8$ nên bị loại trước Routes. Còn 4 nơi |
| Công viên Bình cách 400 m, dự báo 20% và 0,5 mm | $S=0.05$ nên giữ. Nhà hàng An, quán Chi và nhà hàng Đảo cũng đi tiếp |
| Nhà hàng Đảo cách 1.100 m, người 3 nhận `ROUTE_NOT_FOUND` | Có 12 cặp cần xét cho 4 nơi. Loại cả cột Đảo, giữ 9 cặp của 3 nơi |

Không mở rộng lên 3.000 m vì đã có nơi đủ tuyến. Nếu chỉ còn công viên Mưa ngay trước bộ lọc thời tiết, policy giữ lại công viên này cùng dự báo đã lấy và ghi `WEATHER_FILTER_RELAXED`. Nếu bỏ hẳn `weatherPolicy`, cả năm nơi sau kiểm giờ đều đi tới bước Routes, cần xét 15 cặp thay vì 12. Việc hiển thị cảnh báo lúc đó tùy kết quả Top-K.

Cho cả ba nơi cuối rating 4/5 với 999 lượt, nên $Q=0.8$. Bảng dưới dùng điểm cơ sở để đối chiếu ba chiến lược trên cùng đầu vào. Mỗi bộ ba ghi theo thứ tự người 1, 2, 3. Các giá trị hiển thị được làm tròn sau khi xếp.

| Địa điểm | ETA (s) | Điểm $V$ | Hạng cá nhân | Tổng ETA (s) | Trung bình / max (s) | $G$ / $L$ |
|---|---|---|---|---:|---|---|
| Nhà hàng An | 180 / 240 / 960 | 0.7764 / 0.7512 / 0.3796 | 2 / 2 / 3 | 1380 | 460 / 960 | 0.6358 / 0.3796 |
| Công viên Bình | 540 / 540 / 540 | 0.6426 / 0.4926 / 0.7626 | 3 / 3 / 1 | 1620 | 540 / 540 | 0.6326 / 0.4926 |
| Quán Chi | 420 / 540 / 600 | 0.8028 / 0.7626 / 0.6239 | 1 / 1 / 2 | 1560 | 520 / 600 | 0.7298 / 0.6239 |

1. **Min-sum chọn An rồi Chi.** Không có phạt nên so 460/1200, 540/1200 và 520/1200. An tiết kiệm tổng cộng 180 giây so với Chi, nhưng người 3 phải đi 16 phút.
2. **Min-max chọn Bình rồi Chi.** Chuyến dài nhất lần lượt là 960, 540 và 600 giây. Bình giữ mọi chuyến ở 9 phút, dù người 2 tránh công viên.
3. **Fair Pareto chọn Chi rồi Bình.** Vector (1, 1, 2) của Chi trội hơn (2, 2, 3) của An. Bình tốt nhất cho người 3 nên không bị Chi trội. Chi và Bình cùng mức 1, An mức 2. Pool vừa đủ hai nơi, cả hai đều có $p=1$, An có `null`. Chi thắng ở tiêu chí phá hòa đầu tiên vì $0.6239>0.4926$.

Khi chạy luồng chính cho nhóm hẹn 19:00 tại TP.HCM, Công viên Bình chịu khoản Daylight 0,01 nếu bộ tính ánh sáng xác nhận đã tối. Bộ ba điểm khi đó khoảng 0,6326 / 0,4826 / 0,7526. Thứ hạng cá nhân của công viên vẫn là 3 / 3 / 1 và Quán Chi vẫn đứng đầu, nên lượt giữ bảng điểm đã điều chỉnh. Ba thứ tự đối chứng ở trên dùng điểm cơ sở và seed `24679ac761bea818` với phản hồi giả lập. Ví dụ này cố ý cho pool vừa bằng k để thấy rõ vai trò phá hòa. [Ví dụ năm nơi](#s13) minh họa tình huống pool lớn hơn k và xác suất khác nhau.

<a id="s13"></a>

## 13. Ví dụ xuyên suốt với dữ liệu giả lập

### 13.1. Cách đọc các bảng

A–E là năm địa điểm. Mỗi chuỗi ba giá trị cách nhau bằng dấu `/` đọc từ trái sang phải theo thứ tự **An, Bình, Chi**, trừ cột có nhãn riêng như “trung bình / max / chênh”. Trong cột đánh giá, `4,5 / 999` nghĩa là 4,5 sao từ 999 lượt đánh giá. Bảng do chương trình in dùng dấu chấm thập phân.

| Cột | Ý nghĩa | Đọc thử ở địa điểm D |
|---|---|---|
| Gốc, ETA | Nhóm địa điểm và thời lượng đi dự kiến | `coffee`, lần lượt 300, 960, 360 giây, tức 5, 16, 6 phút |
| T, P | Điểm di chuyển và điểm sở thích riêng của mỗi người | Bình đi 16 phút nên T ≈ 0,4493. Bình thích cà phê nên P = 1 |
| Q | Điểm chất lượng dùng chung của địa điểm | 4,5/5 nhân hệ số 999 lượt đã đạt trần 1, nên Q = 0,9. Phần cộng vào điểm cá nhân là 0,09 |
| U, V | Điểm ban đầu và điểm dùng xếp hạng | Với Bình, U ≈ 0,2696 + 0,30 + 0,09 = 0,6596. Trong ví dụ này V = U |
| Hạng cá nhân | Vị trí của D khi mỗi người tự xếp cả năm nơi | `2 / 2 / 2` nghĩa là cả ba đều xếp D thứ hai |
| G, L | Điểm trung bình và thấp nhất của cả nhóm tại một nơi | D có G ≈ 0,7038 và L ≈ 0,6596 của Bình |
| Bị trội bởi, mức | Nơi được cả nhóm xếp ít nhất ngang bằng và có người xếp cao hơn. Mức bằng 1 cộng số nơi như vậy | D có 0 nơi trội hơn nên ở mức 1 |
| p | Tần suất vào ba vị trí đầu trong mô phỏng | D đạt 1.000/1.000. E nằm ngoài tập mô phỏng nên nhận `null` |

### 13.2. Từ dữ liệu đầu vào đến điểm từng người

**Dữ liệu giả lập.** An, Bình và Chi lần lượt ở $(10.770,106.690)$, $(10.770,106.700)$, $(10.770,106.710)$, cùng đi xe máy. Medoid và tâm trung bình đều trùng vị trí người 2 trong bố trí đối xứng này. Ví dụ cố định bán kính 3 km, chọn `ANY` và `OFF`, hẹn lúc 15:00 giờ Việt Nam, dùng tham số scorer production và giả định không có hạn đi, ngân sách hay tiện ích bất lợi. Hẹn ban ngày giúp minh họa các cột điểm gốc mà công viên C không chịu khoản trừ Daylight. Tệp cấu hình môi trường hiện hành được mô tả riêng tại [mục 18](#s18). [Mã tái hiện](#app-example) chạy validator, planner, scorer và ranker. Các tọa độ và ETA giả định minh họa biên provider, không phải phép đo ngoài đường.

| Người | food | coffee | park |
|---|---|---|---|
| 1 | high | normal | avoid |
| 2 | normal | high | normal |
| 3 | avoid | normal | high |

Coffee có ba người ủng hộ, food và park cùng hai. Planner cho các type `cafe`, `restaurant`, `park`, `tea_house` theo thứ tự. Giả lập Places trả bảy địa điểm và thêm một bản ghi trùng D. A–E nằm quanh tâm, F nằm ngoài 3 km và G đóng vĩnh viễn. Từ tám bản ghi, gộp còn bảy khóa, loại G theo trạng thái và F theo khoảng cách, còn năm nơi. `ANY` giữ các nơi này qua bước kiểm giờ và `OFF` bỏ bước dự báo. Mã tái hiện dùng máy lập lô cho 3 người đi xe máy và 5 đích, tạo một lô 15 phần tử, sau đó dùng ETA và khoảng cách tuyến giả lập. Trong fixture, mọi ô đều có tuyến và độ dài tuyến đặt 1.000 m để tách ảnh hưởng ETA.

| Nơi | Gốc | Rating / lượt | ETA 1 / 2 / 3 (giây) | $P$ theo người | $Q$ |
|---|---|---|---|---|---|
| A | food | 4,5 / 999 | 240 / 540 / 1140 | 1 / 0,6 / 0,1 | 0,9 |
| B | coffee | 4 / 99 | 660 / 600 / 600 | 0,6 / 1 / 0,6 | 0,5333 |
| C | park | 5 / 9 | 1080 / 420 / 180 | 0,1 / 0,6 / 1 | 0,3333 |
| D | coffee | 4,5 / 999 | 300 / 960 / 360 | 0,6 / 1 / 0,6 | 0,9 |
| E | food | thiếu cả hai | 900 / 1080 / 1560 | 1 / 0,6 / 0,1 | 0,6 |

Ví dụ người 2 ở D có $T=e^{-960/1200}=0.449329$, $P=1$, $Q=0.9$, suy ra $U=0.6(0.449329)+0.3+0.09\approx0.6596$. Phạt bằng 0 ở cả năm cột nên ma trận $V=U$. Các bảng dưới dùng dấu chấm thập phân như output và chỉ làm tròn lúc in.

| Nơi | $T$ theo người | $U=V$ theo người | Hạng cá nhân |
|---|---|---|---|
| A | 0.8187 / 0.6376 / 0.3867 | 0.8812 / 0.6526 / 0.3520 | 1 / 3 / 4 |
| B | 0.5769 / 0.6065 / 0.6065 | 0.5795 / 0.7173 / 0.5973 | 4 / 1 / 3 |
| C | 0.4066 / 0.7047 / 0.8607 | 0.3073 / 0.6361 / 0.8498 | 5 / 4 / 1 |
| D | 0.7788 / 0.4493 / 0.7408 | 0.7373 / 0.6596 / 0.7145 | 2 / 2 / 2 |
| E | 0.4724 / 0.4066 / 0.2725 | 0.6434 / 0.4839 / 0.2535 | 3 / 5 / 5 |

### 13.3. Từ hạng cá nhân đến ba địa điểm được đề xuất

Đọc cột hạng theo người thứ hai, Bình xếp B, D, A, C, E. D thua B với Bình nhưng lại thắng B với cả An và Chi. Vì vậy hai nơi cùng đi tiếp. So D với E, cả ba người đều xếp D cao hơn. A cũng trội E. E ở mức 3 và dừng trước mô phỏng vì bốn nơi mức 1 đã đủ cho ba vị trí.

| Nơi | ETA trung bình / max / chênh (s) | $G$ | $L$ | Bị trội bởi | Mức | Số lần vào Top-3 / 1000 | $p$ |
|---|---|---|---|---|---|---|---|
| D | 540 / 960 / 660 | 0.7038 | 0.6596 | Không | 1 | 1000 | 1 |
| B | 620 / 660 / 60 | 0.6313 | 0.5795 | Không | 1 | 902 | 0.902 |
| A | 640 / 1140 / 900 | 0.6286 | 0.3520 | Không | 1 | 708 | 0.708 |
| C | 560 / 1080 / 900 | 0.5977 | 0.3073 | Không | 1 | 390 | 0.390 |
| E | 1180 / 1560 / 660 | 0.4603 | 0.2535 | A và D | 3 | Ngoài pool | null |

Seed `ea18170e7a2adec0`, $k=3$. Bốn ứng viên mức 1 tạo pool. Tổng số lần được chọn là 3.000. Không có ứng viên mức 2.

| Strategy | Toàn bộ thứ tự | Ba nơi hiển thị |
|---|---|---|
| min-sum | D, C, B, A, E | D, C, B |
| min-max | B, D, C, A, E | B, D, C |
| fair-pareto-v1 | D, B, A, C, E | D, B, A |

**D** đứng thứ hai với cả ba người và không rơi khỏi Top-3 trong 1.000 mẫu. **B** đứng đầu với người 2 và có chuyến dài nhất chỉ 660 giây. **A** đứng đầu với người 1, lọt danh sách nhiều hơn C dù ETA trung bình cao hơn. C rất tốt cho người 3 nhưng xếp cuối với người 1. Kết quả cho thấy khác biệt giữa tần suất theo thứ hạng và tổng thời gian.

**Từ bảng hạng đến màn hình.** Trong fixture này, toàn bộ cột đủ tuyến đi thẳng từ điểm gốc qua xếp hạng cơ sở vì các khoản trừ đều bằng 0. D, B và A là ba nơi hiển thị ở thứ tự tương ứng, thời gian đi theo từng người và thống kê nhóm lấy từ các bảng trên. [Phụ lục B](#app-json) minh họa JSON để An nhìn thấy ba địa điểm D, B và A của chính ví dụ này. Phần diễn giải ở [mục 14](#s14) minh họa lời giải thích từ dữ kiện hiển thị.

<a id="s14"></a>

## 14. Giải thích kết quả

[ExplanationBuilder](../src/bounded-contexts/recommendations/application/services/explanation-builder.ts) tạo `summaryCode`, `facts` và `warnings` từ hạng, k, ETA, chỉ số nhóm và bằng chứng thời gian. Mỗi fact có key, value, unit và source. Mã `FAIR_PARETO_RANKED` cho biết chiến lược. [Presenter](../src/bounded-contexts/recommendations/application/services/recommendation-result.presenter.ts) lọc ba fact `groupUtility`, `candidateLeastMiseryUtility` và `inclusionProbability` khỏi kết quả thường. Nó không gửi toàn bộ hàng đặc trưng cho client.

### 14.1. Yêu cầu lời giải thích riêng

```mermaid
sequenceDiagram
  participant C as Người xem
  participant U as GetAiExplanations
  participant D as Membership và RunStore
  participant A as AiExplanationService
  participant R as Redis
  participant G as Gemini
  C->>U: GET ai-explanations
  U->>D: Kiểm tra accepted và COMPLETED
  loop Các place trong k, xử lý bằng Promise.all
    U->>A: Facts snapshot và ngôn ngữ
    A->>R: Đọc cache
    alt Cache hợp lệ
      R-->>A: text và factKeys
    else Cache miss và có bật AI
      A->>G: Rank, summaryCode, facts, warnings
      G-->>A: JSON
      A->>A: Kiểm tra schema và khóa
      opt Kết quả hợp lệ
        A->>R: Lưu với TTL
      end
    else Tắt hoặc lỗi
      A->>A: Tạo chuỗi theo luật
    end
    A-->>U: source, text và factKeys
  end
  U-->>C: runId và items theo rank
```

[Use case](../src/bounded-contexts/recommendations/application/use-cases/get-ai-explanations.use-case.ts) đọc các địa điểm đã hiển thị của run hoàn thành. Ngôn ngữ ưu tiên theo `language`, `locale`, rồi `Accept-Language`. Tiền tố `vi` chọn tiếng Việt. Tiếng Anh là mặc định.

[Bộ chuẩn bị nội dung](../src/bounded-contexts/recommendations/application/services/ai-explanation-context.ts) tạo các câu tóm lược từ thời gian di chuyển tổng hợp, độ chênh ETA của snapshot và giờ mở cửa tại giờ hẹn. Mốc dưới một phút có cách diễn đạt riêng. Các mốc còn lại làm tròn theo phút và dùng thêm giờ cho chuyến dài. Với trung bình 15 phút và người đi lâu nhất 40 phút, đoạn giải thích nêu cả hai để nhóm thấy sự chênh lệch. Chênh lệch giữa ETA lớn nhất và trung bình chỉ được dùng để quyết định có nên nêu cả hai giá trị. Nhận xét về mức đồng đều dựa trên khoảng ETA thực đã lưu.

[Prompt builder](../src/bounded-contexts/recommendations/application/services/ai-explanation-prompt.builder.ts) gửi các đoạn văn hoàn chỉnh do backend dựng bằng ngôn ngữ yêu cầu, cùng khóa bằng chứng. Gemini chọn đoạn phù hợp để ưu tiên thông tin di chuyển hoặc giờ mở cửa. Mỗi lựa chọn giữ đủ thông tin đã chọn và ý nghĩa của từng thời lượng. Điểm utility, xác suất, mã ranking, dữ liệu cá nhân và cảnh báo chung của run nằm ngoài prompt. Thời tiết vẫn hiển thị ở phần cảnh báo riêng.

[Service](../src/bounded-contexts/recommendations/application/services/ai-explanation.service.ts) chỉ chấp nhận nội dung Gemini hoặc Redis trùng với một đoạn đã dựng và có đúng tập khóa bằng chứng. Cách này giữ đúng trạng thái mở cửa, vai trò ETA và ngôn ngữ. Khi thiếu bằng chứng, nội dung trả về sai, hoặc Gemini và cache gặp lỗi, `rule_fallback` trả đoạn mặc định từ cùng dữ liệu. `source`, `text` và `factKeys` giữ kiểu hiện tại. Hai thẻ thông tin ở FE tiếp tục đọc từ recommendation result.

[Cache](../src/bounded-contexts/recommendations/infrastructure/adapters/redis-ai-explanation-cache.ts) giữ TTL cấu hình hiện tại. Khóa SHA-256 bao gồm run, địa điểm, thứ hạng, model, phiên bản nội dung, ngôn ngữ và các câu bằng chứng. Phiên bản nội dung mới tách cache khỏi lời giải thích kỹ thuật đã lưu. Cấu hình prompt `v1` vẫn được hỗ trợ. Cache hợp lệ vẫn được đọc trước khi kiểm tra cờ gọi Gemini. [Gemini adapter](../src/bounded-contexts/recommendations/infrastructure/adapters/gemini-ai-explanation.adapter.ts) tiếp tục áp dụng giới hạn retry và timeout hiện tại.

Ví dụ minh họa với thời gian trung bình và lớn nhất đều 91 giây, dữ kiện xác nhận mở tại thời điểm hẹn. Lời giải thích có thể đọc như sau.

> Nhóm mất khoảng 2 phút di chuyển trung bình. Thời gian đi của các thành viên khá đồng đều. Địa điểm dự kiến mở cửa vào giờ hẹn.

“Điểm nổi bật với bạn” và “Tóm tắt nhanh cho nhóm” tiếp tục sử dụng dữ liệu có cấu trúc của kết quả gợi ý. Snapshot và replay vẫn sử dụng structured facts của ranking. Bước diễn giải chỉ đọc kết quả đã lưu. Phép thử đơn vị nằm trong các file `ai-explanation*.spec.ts` và kiểm tra HTTP có DB test nằm trong `test/recommendation-runs.e2e-spec.ts`.

<a id="s15"></a>

## 15. Bình chọn, phản hồi và lịch sử

### 15.1. Từ hiển thị đến chốt

1. Client gửi impression sau khi thực sự hiển thị. [Ledger](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-feedback-ledger.ts) kiểm tra thành viên accepted, run thuộc meetup, khóa ứng viên tồn tại và rank nguyên dương. Nó không tự chứng minh rank gửi lên trùng rank lưu hay thuộc Top-K.
2. Mỗi bộ run, participant và khóa có một slot impression. Lặp slot trả event ID cũ. Dùng lại event ID với payload khác bị từ chối. Ghi trong transaction và xử lý cả xung đột khi insert.
3. [Vote](../src/bounded-contexts/meetups/application/use-cases/cast-meetup-vote.use-case.ts) dùng ID place hiển thị. Cùng lựa chọn có thể trả `changed=false`. Đổi lựa chọn cập nhật phiếu và phát `VoteUpdated.v1` cho số đếm liên quan. Tổng phiếu được đọc lại khi trình bày, không sửa điểm đã chụp.
4. [Finalize](../src/bounded-contexts/meetups/application/use-cases/finalize-meetup.use-case.ts) cho host chọn rõ một place hợp lệ. Nếu bỏ lựa chọn thì cần ít nhất một phiếu. [VoteWinnerDomainService](../src/bounded-contexts/meetups/domain/services/vote-winner.domain-service.ts) xét số phiếu giảm, ETA lớn nhất tăng, group utility giảm, hạng tăng rồi canonical key tăng.
5. [History reader](../src/bounded-contexts/recommendations/infrastructure/adapters/typeorm-recommendation-history-reader.ts) cung cấp dữ liệu kết quả cho luồng lịch sử. Sau thay đổi lịch, đọc một kết quả cũ không làm nó trở lại current.

### 15.2. Ý nghĩa sự kiện

| Loại | Diễn giải | Nhãn khi ghép được với impression |
|---|---|---|
| `MEETUP_PLACE_SELECTED` | Chọn cuối của cả nhóm | 3 |
| `PLACE_VOTED`, `VOTE_CHANGED` | Tín hiệu lựa chọn của cá nhân | 2 |
| `FAVORITE_ADDED`, `NAVIGATION_OPENED` | Quan tâm, chưa chứng minh đã tới | 1 |
| `MEETUP_COMPLETED` hoặc đã thấy nhưng không có tín hiệu dương | Không cho điểm dương | 0 |
| Không có impression | Không biết phản ứng | Không xuất hàng |

Khi feedback HTTP có khóa đích, ledger yêu cầu impression trước đó của người gửi, trừ `MEETUP_PLACE_SELECTED`. Khóa nguồn nếu có cũng phải thuộc run. Ghi một event không thực hiện chuyển trạng thái vote hay finalize. Cần phân biệt hành vi do server xác nhận và sự kiện do client khai báo khi phân tích dữ liệu.

[Favorite store](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-favorite-place-store.ts) tìm candidate mới nhất theo provider ID hoặc canonical key. Lưu riêng theo user và khóa. Khi insert mới và có membership accepted trong meetup của bản ghi tìm được, store ghi `FAVORITE_ADDED` cùng transaction. Cách nối theo bản ghi mới nhất có thể khác lượt người dùng đang xem. Xóa yêu thích không xóa lịch sử sự kiện. Danh sách yêu thích không phải đầu vào tự động của scorer.

<a id="s16"></a>

## 16. Lưu trữ, phiên bản và replay

### 16.1. Quan hệ dữ liệu

```mermaid
erDiagram
  meetup_sessions ||--o{ recommendation_runs : contains
  recommendation_runs ||--o{ recommendation_candidates : audits
  recommendation_runs ||--o{ recommendation_places : ranks
  recommendation_candidates ||--o| recommendation_places : produces
  recommendation_candidates ||--o{ recommendation_member_features : scores
  recommendation_runs ||--o{ recommendation_run_holds : protects
  recommendation_runs ||--o{ recommendation_impressions : tracks
  recommendation_runs ||--o{ recommendation_feedback_events : receives
  meetup_participants ||--o{ recommendation_impressions : sees
  meetup_participants o|--o{ recommendation_feedback_events : acts
```

Sơ đồ lược bớt FK kép để dễ đọc. Đối chiếu [entities](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/) và [migrations](../src/infrastructure/database/migrations/) khi thay schema.

| Bảng | Khóa chính, ràng buộc và chỉ mục quan trọng | Nội dung |
|---|---|---|
| `recommendation_runs` | UUID id, unique meetup_id + request_id, index meetup và thời điểm tạo | Chủ thể, payload hash, status, K, mốc giờ, snapshot vòng, versions, seed, warnings và bộ đếm |
| `recommendation_candidates` | UUID id, run_id + canonical_candidate_key duy nhất, index trạng thái và rank theo run | Nguồn, tag, tọa độ nơi đến, filter reason và bằng chứng |
| `recommendation_member_features` | UUID id, unique run + participant + key, index run + candidate | Liên kết candidate, ETA, khoảng cách, matchedTags, missingFlags, điểm gốc và điểm rank |
| `recommendation_places` | UUID id, unique run + candidate, unique rank trong run | Place đã xếp, chỉ số nhóm, ETA tổng hợp và explanation |
| `recommendation_impressions` | event_id, unique run + meetup participant + key | Rank đã hiển thị, shownAt và payload hash |
| `recommendation_feedback_events` | event_id, index run + participant và run + loại | Khóa nguồn và đích khi có, thời điểm, metadata, participant có thể null |
| `recommendation_run_holds` | Khóa ghép run_id + reason | Bảo vệ khỏi dọn tự động |
| `favorite_places` | ID riêng, unique user + canonical key | Bản ghi cá nhân độc lập với danh sách Top-K |

[Repository](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-run.repository.ts) dùng transaction preference hiện có nếu có. Lúc hoàn thành, khóa ghi run, lưu snapshot và outbox `RecommendationReady.v1` trong giao dịch. Chuyển sang failed có điều kiện trạng thái còn running. Không ghi lần lượt từng kết quả public trong lúc nhà cung cấp đang trả dữ liệu. Trường JSON giữ evidence và facts theo cấu trúc của phiên bản lúc ghi.

### 16.2. Tái lập

```mermaid
flowchart LR
  A[Run hoàn thành] --> B[Đọc snapshot theo quyền]
  B --> C{Có seed, k và phiên bản phù hợp?}
  C -->|Không| D[Từ chối replay]
  C -->|Có| E[Rank lại feature đã lưu]
  E --> F[Dựng lại explanation theo luật]
  F --> G{Khớp toàn bộ thứ tự và số liệu?}
  G -->|Có| H[Fingerprint và providerCalls bằng 0]
  G -->|Không| I[RECOMMENDATION_REPLAY_MISMATCH]
```

[ReplayRecommendationRunUseCase](../src/bounded-contexts/recommendations/application/use-cases/replay-recommendation-run.use-case.ts) nhận algorithm `fair-pareto-v1`, `recommendation-engine-v2` hoặc `recommendation-engine-v3`, schema `recommendation-features-v1` hoặc `recommendation-features-e1a-v1`. Strategy phải là `fair-pareto-v1`, config phải khớp runtime và travel shadow version nếu có phải được hỗ trợ. Không phải mọi field version lưu trong DB đều là điều kiện chặn replay.

So sánh cả phần ngoài Top-K theo khóa, hạng, $G,L,\ell,p$, ETA trung bình, lớn nhất, chênh lệch và explanation. Giá trị số bằng nhau hoặc lệch tuyệt đối dưới $10^{-12}$ được chấp nhận, null chỉ bằng null. `fullRankFingerprint` là SHA-256 của chuỗi JSON chứa rank, khóa và explanation theo thứ tự. Không gọi provider, không chấm lại từ rating mới. GET đọc dữ liệu đã lưu. Refresh tạo một lần tìm mới.

### 16.3. Thời hạn lưu

[Chính sách](../src/bounded-contexts/recommendations/application/recommendation-retention-policy.ts) `recommendation-retention-q13-v1` dùng `completed_at` làm mốc. Failed quá 7 ngày, completed chưa tương tác quá 30 ngày, completed có vote, được chọn, có impression hoặc feedback quá 180 ngày đủ điều kiện xét. Run đang chạy không thuộc tập này. Hold `replay`, `evaluation`, `export` hoặc `legal_hold` bảo vệ run.

[Worker](../src/bounded-contexts/recommendations/infrastructure/workers/recommendation-snapshot-retention.job.ts) đặt lịch 03 giờ 30 tại TP.HCM ngoài môi trường test, tối đa ba lượt thử. Mặc định dry-run. [Truy vấn](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-snapshot-retention.ts) lấy tối đa 100 hàng theo thứ tự tạo và ID, dùng `FOR UPDATE SKIP LOCKED` rồi loại hàng có hold. Khi bật xóa, xóa gốc run, FK cascade dọn bảng con. Tuổi đủ điều kiện không bảo đảm thời điểm xóa chính xác. Xem [runbook](recommendation_retention_runbook.md) trước khi vận hành.

<a id="s17"></a>

## 17. Hợp đồng HTTP

[Controller](../src/bounded-contexts/recommendations/presentation/http/recommendations.controller.ts) yêu cầu Bearer token và role `user`. Prefix mặc định `/api/v1` có thể đổi bằng `API_PREFIX`. Trong bảng, `M` là `/api/v1/meetups/:meetupId`, `R` là `M/recommendation-runs/:runId`. ID trên path là UUID. Không có query bắt buộc. JSON thành công là giá trị controller trả trực tiếp. Các mã dưới đây là HTTP thành công, xem [lỗi](#s19) cho trường hợp khác.

| Method và đường dẫn | Quyền, dữ liệu gửi | Mã và kết quả |
|---|---|---|
| `POST M/recommendations/candidates` | Host, không body | 201 theo mặc định POST của Nest. Trả meetupId, placeType, searchedAround và candidates |
| `POST M/preference-collection/reopen` | Host, expectedRound ≥ 1, preferenceDeadlineAt ISO có offset nếu gửi | 200, trạng thái vòng, cycle, revision, active ID và mốc hạn nếu có |
| `POST M/recommendation-runs` | Host, DTO [mục 6](#s6), dùng khóa idempotency | 200, tạo hoặc trả lại run theo viewer |
| `GET R` | Thành viên accepted | 200, metadata, contextStatus, phiếu hiện tại và results. Có thể phục hồi running quá hạn |
| `POST R/impressions` | Accepted, eventId, canonicalCandidateKey, rank, shownAt | 200, eventId và idempotent |
| `POST R/feedback-events` | Accepted, eventId, eventType, occurredAt, khóa đích và khóa cũ tùy trường hợp | 200, eventId và idempotent |
| `POST R/replay` | Accepted, run completed, không body | 200, phiên bản, seed, fingerprint, replayConsistent và providerCalls |
| `GET R/ai-explanations` | Accepted, completed, query `language=vi` hoặc `en`, hỗ trợ locale | 200, runId và items gồm rank, canonicalCandidateKey và explanation |
| `PUT R/vote` | Accepted, recommendationPlaceId UUID ở phần hiển thị | 200, ID, khóa, voteCount và changed |
| `POST R/finalize` | Organizer, recommendationPlaceId tùy chọn | 200, kết quả chọn, chosenById, chosenAt và voteCount |
| `GET /api/v1/favorites/places` | User đang đăng nhập | 200, mảng favorite của mình, mới trước |
| `POST /api/v1/favorites/places` | User, placeId chuỗi sau trim dài 1–300 | 201, id, provider, providerPlaceId, canonicalCandidateKey, placeName, createdAt |
| `DELETE /api/v1/favorites/places/:placeId` | User, provider ID hoặc khóa chuẩn đã mã hóa trong URL | 204, không body |

[Tìm nhanh](../src/bounded-contexts/recommendations/application/use-cases/find-place-candidates.use-case.ts) dùng trung bình tọa độ làm tròn 6 chữ số và thiết lập của meetup. Endpoint này không đi qua medoid, ma trận hay ranker. Controller có `ApiOkResponse` cho tìm nhanh nhưng không đặt `HttpCode(200)`. Phân biệt metadata Swagger với mặc định thực thi. Xem thêm [controller vote và chốt](../src/bounded-contexts/meetups/presentation/http/meetups.controller.ts), [favorites](../src/bounded-contexts/recommendations/presentation/http/favorite-places.controller.ts), [DTO sự kiện](../src/bounded-contexts/recommendations/application/dto/recommendation-feedback.dto.ts).

### 17.1. Tạo lượt như ví dụ

```http
POST /api/v1/meetups/22222222-2222-4222-8222-000000000002/recommendation-runs HTTP/1.1
Content-Type: application/json
Idempotency-Key: 11111111-1111-4111-8111-111111111111
```

```json
{
  "topK": 3,
  "categoryMode": "group_preferences",
  "filters": {
    "openingFilter": "ANY",
    "radiusMeters": 3000,
    "weatherPolicy": "OFF"
  }
}
```

Header Authorization được lược bỏ. [Response đầy đủ](#app-json) do presenter dựng trên dữ liệu giả. Khi mất kết nối, thử lại cùng khóa và cùng payload. Với thay đổi thật sự, cấp khóa mới. Không dùng eventId thay requestId.

### 17.2. Ví dụ thao tác tiếp theo

Các dòng dưới là body độc lập, không phải một batch. Thời gian dùng ISO 8601. Event ID là UUID, khóa ứng viên tối đa 300 ký tự. `fromCanonicalCandidateKey` ghi khóa cũ khi đổi lựa chọn.

| Thao tác | Body mẫu | Phản hồi minh họa, trích trường |
|---|---|---|
| Reopen | `{"expectedRound":1}` | `{"preferenceCollectionStatus":"COLLECTING"}` |
| Impression | `{"eventId":"33333333-3333-4333-8333-333333333333","canonicalCandidateKey":"google-places:D","rank":1,"shownAt":"2026-12-27T08:01:00Z"}` | `{"idempotent":false}` |
| Feedback | `{"eventId":"44444444-4444-4444-8444-444444444444","eventType":"NAVIGATION_OPENED","canonicalCandidateKey":"google-places:D","occurredAt":"2026-12-27T08:02:00Z"}` | `{"idempotent":false}` |
| Vote | `{"recommendationPlaceId":"22222222-2222-4222-8222-000000000020"}` | `{"voteCount":1,"changed":true}` |
| Chốt theo phiếu | `{}` | `{"canonicalCandidateKey":"google-places:D","voteCount":1}` |
| Thêm yêu thích | `{"placeId":"google-places:D"}` | `{"providerPlaceId":"D"}` |
| Replay | Không body | `{"replayConsistent":true,"providerCalls":0}` |
| Đọc AI | Không body, `?language=vi` | Trích explanation của một item bên dưới |

```json
{
  "source": "ai",
  "text": "Địa điểm đứng thứ nhất. Thời gian di chuyển trung bình là 9 phút.",
  "factKeys": ["rank", "avgEtaSeconds"]
}
```

Đây là ví dụ định dạng tự viết, chưa gọi Gemini. Khi mở lại vòng, không tiếp tục vote theo ID cũ trong bảng.

<a id="s18"></a>

## 18. Cấu hình và hành vi theo môi trường

Đọc cùng [config thuật toán](../src/bounded-contexts/recommendations/application/recommendation-config.ts), [config ứng dụng](../src/infrastructure/config/configuration.ts), [validation môi trường](../src/infrastructure/config/environment.validation.ts) và [wiring](../src/bounded-contexts/recommendations/recommendations.module.ts). Các hằng số dưới đây không phải tham số có thể tùy ý thêm vào body.

| Tham số | Mặc định hoặc giới hạn | Tác động |
|---|---|---|
| `version` | `recommendation-config-dev-v2` ngoài production, `recommendation-config-production-v2` trong production | Kiểm tương thích replay |
| `maxTopK`, `maxSearchRadiusMeters` | 5, 50.000 m | Trần request |
| `candidateTargetCount`, `candidateMaxCount` | 20, 30 | Dừng phân trang và cắt tập |
| `providerCallBudget`, `maxRequiredCategories` | 4 trang, 3 nhóm | Kế hoạch Places |
| `routeElementLimit` | 625 mỗi khối | Planner chia batch |
| `tauSeconds` | 1.200 giây | Suy giảm ETA và chuẩn hóa baseline |
| `preferenceScores`, `tagWeights` | high 1, normal 0,6, avoid 0,1. Map rỗng mặc định mỗi tag 1 | Tính $P$ |
| `pMissing`, `qMissing` | 0,6 mỗi loại | Điểm khi thiếu dữ kiện |
| `qualityReviewReference` | 999 lượt | Mốc bão hòa |
| `utilityWeights` | travel 0,6, preference 0,3, quality 0,1 | Tính $U$ |
| `utilityTieEpsilon`, `monteCarloSamples`, `randomAlgorithm` | $10^{-6}$, 1.000, `mulberry32-v1` | Hòa và xác suất |
| `closingPolicy` | Ngoài production bật `closing-policy-dev-v1`, 5.400 s và 0,15. Production tắt, cả hai giá trị bằng 0 | Điều chỉnh $V$ khi đủ evidence |

### 18.1. Điều kiện kích hoạt

| Tính năng đã có mã | Mặc định | Khi thay đổi | Có thể đổi danh sách chính |
|---|---|---|---|
| `RECOMMENDATION_SEARCH_POLICY` | `medoid-fixed` | Hai chế độ average yêu cầu budget | Có, qua tập tìm được |
| `ROUTES_ROUTING_PREFERENCE` | `TRAFFIC_UNAWARE` | `TRAFFIC_AWARE` có thể fallback | Có, qua ETA |
| Weather policy trên request | `WARN_ONLY` | `OFF` bỏ dự báo, `FILTER_OUTDOOR` lọc trước Routes | Chỉ nhánh lọc |
| Budget cá nhân | Đánh giá mặc định khi có ngân sách hợp lệ | Xin priceRange theo luồng hiện có | Chỉ trừ điểm khi có giá mỗi người đã xác minh và còn hiệu lực |
| `RECOMMENDATION_E1_TRAVEL_SHADOW_ENABLED` | false | Đo vượt thời gian cá nhân | Không |
| `RECOMMENDATION_PLACE_SUITABILITY_SHADOW_ENABLED` | false | Thu thập và so nhóm lớn, tiện ích, ánh sáng | Không |
| `AI_EXPLANATION_ENABLED` | false | Cần `GEMINI_API_KEY` cho lần sinh mới | Không |
| `AI_EXPLANATION_PROMPT_VERSION` | `v1` | Tách khóa cache, model `gemini-2.5-flash-lite`, TTL 86.400 s | Không |
| `RECOMMENDATION_RETENTION_ENABLED` | false | Chuyển từ mô phỏng sang xóa thật | Không đổi thứ tự, có thể mất khả năng đọc lại |

`GOOGLE_MAPS_API_KEY` được adapter Google sử dụng. Không có khóa có thể khởi động được ứng dụng nhưng thao tác cần Google có thể thất bại. Không ghi giá trị bí mật trong log hoặc dữ liệu mẫu.

### 18.2. Ngân sách nhà cung cấp

`RECOMMENDATION_PROVIDER_BUDGET_ENABLED=false` mặc định. Khi bật cần cung cấp **đủ** năm số nguyên sau. Khoảng hợp lệ không phải giá trị mặc định.

| Biến môi trường | Miền | Đơn vị |
|---|---|---|
| `RECOMMENDATION_PLACES_HTTP_ATTEMPTS` | 1–100 | lần gửi Places |
| `RECOMMENDATION_ROUTES_HTTP_ATTEMPTS` | 1–1.000 | lần gửi Routes |
| `RECOMMENDATION_ROUTES_TOTAL_ELEMENTS` | 1–100.000 | phần tử cộng dồn |
| `RECOMMENDATION_PROVIDER_CONCURRENCY` | 1–32 | attempt cùng lúc |
| `RECOMMENDATION_PROVIDER_DEADLINE_MS` | 1–100.000 | ms tính từ lúc khởi tạo accounting |

[ProviderAccounting](../src/bounded-contexts/recommendations/application/services/provider-accounting.ts) kiểm tra trước khi gửi. Trần đồng thời là chốt từ chối, không tạo thêm worker. Chế độ quan sát `observe-v1` vẫn đếm khi có instrumentation. `providerRequestOptionsVersion` kết hợp phiên bản Places, policy với các trần nếu bật và `price-all-v2` nếu yêu cầu giá. Đây là ngân sách tài nguyên của server, tách biệt với ngân sách VND của thành viên.

<a id="local-filters"></a>

### 18.3. Hành vi theo cấu hình của bản làm việc

Các giá trị dưới đây mô tả thiết lập từ tệp hoặc mặc định khi biến không được khai báo. Biến môi trường của tiến trình có thể ghi đè tệp. [Compose production](../compose.prod.yaml) tham chiếu `.env.production`. Bảng chưa xác nhận cấu hình của máy chủ đã triển khai.

| Thành phần | Mặc định trong source | `.env.example` | `.env` | `.env.production` |
|---|---|---|---|---|
| Môi trường | Theo `NODE_ENV` | `development` | `development` | `production` |
| Tâm và tìm kiếm | `medoid-fixed` | `medoid-fixed` | `average-adaptive` | `average-adaptive` |
| Nới bán kính | Tùy policy | Một mức | Tối đa hai bước +1 km, trần 50 km | Tối đa hai bước +1 km, trần 50 km |
| Ngân sách provider | Tắt | Tắt | Bật | Bật |
| Traffic | `TRAFFIC_UNAWARE` | Dùng mặc định | `TRAFFIC_AWARE` | `TRAFFIC_AWARE` |
| Giờ mở cửa | `openingFilter` bắt buộc | Do yêu cầu chọn | Do yêu cầu chọn | Do yêu cầu chọn |
| Sắp đóng cửa | Dev bật trong 90 phút, tối đa 0,15. Production tắt | Bật theo môi trường | Bật theo môi trường | Tắt theo môi trường |
| Thời tiết | `WARN_ONLY` khi bỏ trường | Do yêu cầu chọn | Do yêu cầu chọn | Do yêu cầu chọn |
| Lọc ngoài trời | Khi chọn `FILTER_OUTDOOR` | Do yêu cầu chọn | Do yêu cầu chọn | Do yêu cầu chọn |
| Travel Limit, Group Fit, Budget, Daylight, Parking | Tham gia tính điểm khi đủ chứng cứ | Theo mã | Theo mã | Theo mã |
| Đối chứng Travel và Suitability | Hai cờ mặc định `false` | Cả hai tắt | Cả hai bật | Cả hai bật |
| Fair Pareto, 1.000 lượt khi cần và bảo vệ hạng nhất | Trong mã | Theo mã | Theo mã | Theo mã |
| Lấy lời giải thích Gemini | Cờ mặc định tắt | Tắt | Bật | Bật |

Ngân sách provider của cả hai tệp đang sử dụng là 8 lần gửi Places, 16 lần gửi Routes, 2.500 phần tử, đồng thời 1 và thời hạn 30.000 ms. Số lần gửi khác số trang logic, vốn giới hạn ở 4 trong kế hoạch tìm. Chế độ traffic có thể quay về `TRAFFIC_UNAWARE` nếu gặp lỗi đủ điều kiện. Các trọng số và ngưỡng tính điểm theo bảng đầu chương và §11.

**Các bộ lọc có hoạt động không?** Bước kiểm trạng thái, bán kính, danh mục và đủ tuyến thuộc quy trình chuẩn. Kiểm giờ theo chính sách của từng lượt. Open-Meteo được nối trong module. Bỏ `weatherPolicy` dùng `WARN_ONLY`, chỉ bổ sung dự báo cho địa điểm ngoài trời trong Top-K. Muốn sàng lọc trước định tuyến, yêu cầu phải chọn `FILTER_OUTDOOR`. Số nơi thực tế bị loại còn phụ thuộc loại địa điểm và dự báo hợp lệ. Hai cờ shadow điều khiển phép đo đối chứng, còn năm khoản giảm điểm được tính trong luồng chính theo bằng chứng hiện có.

| Quan sát trên kết quả | Diễn giải |
|---|---|
| Requested và effective đều `FILTER_OUTDOOR` | Policy đã được chọn. Số địa điểm bị loại còn cần dữ liệu kiểm tra |
| Requested `FILTER_OUTDOOR`, effective `WARN_ONLY` và có `WEATHER_FILTER_RELAXED` | Bộ lọc sẽ loại hết tập nên hệ thống đã khôi phục danh sách trước lọc |
| `WEATHER_DATA_UNAVAILABLE` | Thiếu dữ liệu ở một phần luồng |
| `WARN_ONLY` và thiếu `weatherWarning` | Có thể Top-K không có nơi ngoài trời, xác suất dưới ngưỡng hoặc dự báo không khả dụng |
| Cần xác định một nơi bị loại vì thời tiết | Đối chiếu `recommendation_candidates.filter_reason` với `WEATHER_UNSUITABLE` và bằng chứng của run |

[Tệp kiểm tra biến môi trường](../src/infrastructure/config/environment.validation.ts) · [Nạp cấu hình](../src/infrastructure/config/configuration.ts) · [Đấu nối module](../src/bounded-contexts/recommendations/recommendations.module.ts).

<a id="s19"></a>

## 19. Lỗi và khả năng phục hồi

[AllExceptionsFilter](../src/presentation/http/filters/all-exceptions.filter.ts) trả DomainError với `statusCode`, `code`, `message`, `path` và `details` nếu có. DomainError không có ánh xạ riêng mặc định 409. HttpException giữ response riêng. Lỗi không xử lý trả 500. Bảng sau nhóm theo hành động phía client.

| HTTP và mã | Nguyên nhân và tác động | Cách xử lý |
|---|---|---|
| 400 `INVALID_INPUT`, `INVALID_RECOMMENDATION_REQUEST` | DTO, category, giới hạn hoặc scope refresh sai | Sửa payload, phân biệt nhóm và chỉ định |
| 400 `MEETUP_INSUFFICIENT_PARTICIPANTS`, `INSUFFICIENT_VALID_MEMBERS`, `RECOMMENDATION_INSUFFICIENT_LOCATIONS` | Không đủ người nhận lời hoặc vị trí dùng được | Kiểm tra membership và chia sẻ vị trí |
| 400 `INVALID_ROUTE_MATRIX_INPUT` | Trùng định danh, tọa độ hoặc K sai | Kiểm tra dữ liệu lập ma trận |
| 401, 403 `MEETUP_FORBIDDEN`, `RECOMMENDATION_RUN_FORBIDDEN` | Phiên hoặc quyền không hợp lệ | Xác thực lại, kiểm tra host và tư cách thành viên |
| 404 `MEETUP_NOT_FOUND`, `RECOMMENDATION_RUN_NOT_FOUND`, `RECOMMENDATION_CANDIDATE_NOT_FOUND` | Thiếu bản ghi, sai khóa hoặc cần một run completed | Đọc lại đúng meetup và run |
| 409 `MEETUP_SCHEDULE_REQUIRED`, `PREFERENCE_COLLECTION_OPEN` | Thiếu lịch hoặc còn thời gian nhận sở thích | Chốt lịch, chờ hết hạn hoặc đóng sớm nếu đủ điều kiện |
| 409 `PREFERENCE_ROUND_MISMATCH`, `MEETUP_SCHEDULE_REVISION_MISMATCH`, `MEETUP_COLLECTION_CYCLE_MISMATCH` | Client dùng phiên bản cũ | Đọc meetup trước khi thử lại |
| 409 `RECOMMENDATION_STALE_CONTEXT`, `MEETUP_VOTING_CLOSED` | Lượt không còn hợp lệ hoặc hết hạn vote | Ngừng vote lượt cũ, kiểm tra lịch và vòng hiện tại |
| 409 `IDEMPOTENCY_KEY_REUSED`, `RECOMMENDATION_EVENT_ID_REUSED` | Cùng ID khác nội dung | Chỉ dùng lại ID khi gửi cùng thao tác |
| 409 `RECOMMENDATION_NOT_SHOWN` | Không có impression phù hợp | Ghi nhận lần hiển thị có thật trước feedback |
| 409 `RECOMMENDATION_RUN_IN_PROGRESS`, `RECOMMENDATION_RUN_NOT_RUNNING` | Tranh chấp với lượt đang chạy hoặc đã kết thúc | Đọc trạng thái trước khi tạo mới |
| 409 `RECOMMENDATION_REPLAY_UNAVAILABLE`, `RECOMMENDATION_REPLAY_VERSION_MISMATCH`, `RECOMMENDATION_REPLAY_MISMATCH` | Thiếu seed hoặc k, khác runtime, kết quả lệch | Giữ snapshot để điều tra, không thay bằng run mới khi đối chiếu |
| 422 `INVALID_RECOMMENDATION_CONTEXT`, `INVALID_RECOMMENDATION_NUMERIC` | Mốc thời gian hoặc số liệu không hợp lệ | Kiểm tra nguồn và ghép cặp |
| 422 `NO_ELIGIBLE_CANDIDATES` | Không qua được bộ lọc | Xem lý do, cân nhắc thay phạm vi |
| 422 `NO_ROUTABLE_CANDIDATES` | Có nơi hợp lệ nhưng thiếu cột đầy đủ | Kiểm tra mode và vùng tuyến |
| 503 `PLACE_SEARCH_UNAVAILABLE`, `ROUTE_MATRIX_UNAVAILABLE` | Không lấy được dữ liệu bắt buộc | Xem attempt, quota và deadline trước khi thử lại |
| 503 `RECOMMENDATION_RUN_TIMEOUT` | Phát hiện lượt quá hạn | Đọc lại vòng và dùng request mới nếu cần |
| 500 `INVALID_RECOMMENDATION_CONFIG`, `INTERNAL_SERVER_ERROR` | Cấu hình hoặc lỗi ngoài dự kiến | Điều tra phía server, không lặp vô hạn |

[HTTP attempt](../src/bounded-contexts/recommendations/infrastructure/adapters/provider-http-attempt.ts) phân loại timeout, rate limit, lỗi client, server, mạng và phản hồi sai. Places và Routes mặc định tối đa hai lần, 8.000 ms mỗi lần, có thể rút ngắn theo deadline. Với HTTP dưới 500 trừ 429, adapter dừng thử tiếp. Khi bật budget, chờ 150 ms trước retry nếu còn giờ. Không cộng hai giới hạn thời gian để suy ra cam kết latency toàn run.

Lỗi một cột có thể chỉ giảm k. Thiếu dự báo hoặc AI thường làm mất thông tin bổ sung. Khi lỗi không thuộc `RecommendationError` phát sinh trong khối tính chính, use case có thể quy về `PLACE_SEARCH_UNAVAILABLE`. Vì vậy cần xem stage và lỗi DB, kể cả khi mã bên ngoài nói về Places. Giao dịch ghi kết quả lỗi phải rollback trước khi đánh dấu failed. Nếu chính DB không truy cập được, cần kiểm tra lại trạng thái sau phục hồi.

| Thiếu dữ kiện hoặc trường hợp đặc biệt | Cách xử lý trong luồng |
|---|---|
| Một người đã nhận lời thiếu vị trí | Có thể vẫn góp sở thích và số người dự kiến. Chỉ thành viên có vị trí hợp lệ được tính tuyến. Dừng khi tổng vị trí hợp lệ dưới yêu cầu |
| Thiếu sở thích hoặc đánh giá | Dùng điểm mặc định 0,6 cho thành phần thiếu và lưu dấu hiệu để đọc lại |
| Thiếu giá đủ chuẩn, thông tin đỗ xe hoặc độ phù hợp nhóm | Khoản trừ tương ứng bằng 0. Giá sai đơn vị hoặc mâu thuẫn giữ trung lập |
| Hai nơi bằng điểm ở một người | Dùng hạng cạnh tranh. Khi hạng cuối trùng tiêu chí chính thì dùng thứ tự phá hòa ở [§12](#s12) |
| Tập mô phỏng vừa đủ kết quả | Mọi nơi trong tập có tần suất 1. Phá hòa bằng chỉ số nhóm rồi khóa chuẩn |
| AI trả ngôn ngữ sai, thiếu chứng cứ hoặc không khả dụng | Dùng diễn giải dựng sẵn từ bằng chứng của lượt. Kết quả xếp hạng đã được lưu |

<a id="s20"></a>

## 20. Độ phức tạp và chi phí

Big-O mô tả cách lượng công việc tăng khi đầu vào lớn hơn. Gọi $n$ là số người có tuyến, $m$ số nơi đủ tuyến, $s$ số lượt mô phỏng, $a$ số bản ghi thô, $h$ số nơi gửi Routes, $f=|F|$ số nơi trong tập mô phỏng, $b$ số cặp kích thước khối hợp lệ và $u$ số tag tối đa trong một hàng. Ví dụ ba người và năm nơi tạo 15 ô tuyến; giữ năm nơi và tăng lên sáu người tạo 30 ô. Đếm quan hệ Pareto tăng theo số cặp địa điểm, nên tăng gấp đôi số nơi có thể gần gấp bốn số phép so cặp. Các ước lượng dưới đây giả thiết Map và Set tra cứu trung bình hằng số, comparator khóa có chi phí giới hạn và sắp xếp so sánh thông thường. Không gồm thời gian chờ mạng.

| Thao tác | Thời gian ước lượng | Bộ nhớ phụ hoặc dữ liệu chính |
|---|---|---|
| Medoid, average | $O(n^2+n\log n)$, $O(n\log n)$ do sắp | $O(n)$ |
| Kế hoạch nhóm | Duyệt $O(nu)$ và sắp nhóm, nhánh theo hỗ trợ | $O(nu)$ cho các tập hỗ trợ và tag |
| Gộp, lọc một mức | $O(a\log a)$ khi số type mỗi bản ghi bị chặn | $O(a)$ |
| Chọn kích thước và ghép tuyến | $O(nh+b\log b)$ với số mode cố định | $O(nh+b)$ |
| Xây đặc trưng và utility | $O(nmu\log(1+u))$ gồm sắp tag | $O(nmu)$ nếu giữ chi tiết tag |
| Hạng cá nhân | $O(mn^2+nm\log m)$ do `find` trong mỗi cột cho mỗi người | $O(nm)$ |
| Đếm dominance | $O(m^2n)$ cho mọi strategy | $O(nm+m)$ gồm hạng, không lưu ma trận cặp đầy đủ |
| Pool và phần đuôi | Tối đa $O(m^2)$ do lọc theo mức và `includes` | $O(m)$ |
| Monte Carlo | $O(sn f\log(1+f))$ vì comparator tính lại hai tổng có trọng số | $O(n+f)$ mỗi lần, không giữ tất cả mẫu |
| Sắp cuối | $O(m\log m)$ | $O(m)$ |
| Lưu snapshot | Số hàng cỡ $O(a+nm+m)$, thêm chi phí index và JSON | Tăng theo số cặp và độ rộng evidence |

Min-sum và min-max cũng tính hạng cá nhân và quan hệ lấn át để tạo chỉ số. Các giá trị này không tham gia tiêu chí sắp của hai chiến lược. Fair có thêm mô phỏng, đối chứng có thể gọi lại ranker. Khi $n$ lớn, số tuyến và tìm tuyến tính trong từng cột cùng tăng. Khi $f$ lớn, việc tính tổng lặp trong comparator là điểm cần đo trước khi tối ưu.

**Cách tính chi phí.** Một job có thể có nhiều trang. Vòng lặp gọi trang và các batch Routes dùng await lần lượt. Dự báo cho các ứng viên khi lọc và giải thích cho nhiều place có thể được thực hiện song song. Mỗi trang logic có thể phát sinh nhiều HTTP attempt. Mỗi attempt Routes mang tích số origin và destination của riêng batch. Tổng gửi thực là tổng các tích qua retry, fallback và các lần mở rộng, khác `routeElementCount` logic lưu trên run. Không dùng số job thay hóa đơn. Mức giá, SKU và hạn mức tài khoản phải tra theo cấu hình dịch vụ tại thời điểm đo.

<a id="s21"></a>

## 21. Quan sát và điều tra

[RecommendationObservabilityService](../src/bounded-contexts/recommendations/application/services/recommendation-observability.service.ts) định nghĩa bộ đếm, thời gian và dữ liệu pipeline. [ProviderAccounting](../src/bounded-contexts/recommendations/application/services/provider-accounting.ts) theo dõi logical calls, attempts, retries, profile, elements và lý do dừng. Chưa thể kết luận có dashboard bên ngoài chỉ từ việc tồn tại service này.

| Tín hiệu | Câu hỏi chẩn đoán |
|---|---|
| `recommendation_run_success_total`, `recommendation_run_failure_total` | Tăng lỗi ở giai đoạn nào, code gì? |
| `recommendation_end_to_end_latency_ms` và thời gian theo stage | Nút thắt là tìm, tuyến, rank hay lưu? |
| `recommendation_provider_http_attempts_total`, `recommendation_provider_http_outcomes_total` | Có 429, timeout hoặc dữ liệu không hợp lệ theo profile nào? |
| `recommendation_route_elements_total` và `recommendation_provider_route_elements_dispatched_total` | Ma trận logic nhỏ nhưng chi phí gửi lớn do đâu? |
| `recommendation_replay_consistency_total`, `recommendation_stale_context_total` | Khác phiên bản hay thay đổi meetup? |
| `recommendation_weather_unavailable_total`, `recommendation_weather_relaxed_total`, `recommendation_traffic_fallback_total` | Có dùng chính sách giảm cấp không? |

### 21.1. Trình tự điều tra theo run ID

| Triệu chứng | Kiểm tra theo thứ tự |
|---|---|
| Không có nơi | Tâm và bán kính → jobs và groups omitted → raw và unique → exclusions theo reason → cột đủ tuyến |
| Thiếu K | So requestedK với effectiveK, số người có tọa độ và NO_ROUTE. Kiểm tra điều kiện dừng adaptive |
| Hạng bất ngờ | Kiểm tag con, missingFlags, $U,V$, hạng lượng tử, số nơi trội, pool, seed và comparator |
| ETA bất thường | Kiểm đơn vị giây, mode, batch index, routing preference yêu cầu và thực tế, static duration và fallback |
| Chi phí tăng | So attempt với logical call theo profile. Tách retry, nhóm phương tiện, mức bán kính và traffic fallback |
| Replay lệch | So phiên bản và k trước, sau đó so hàng đầu tiên khác key, metrics hoặc facts theo thứ tự |
| AI không trả văn bản mong đợi | Kiểm source, locale, cache, enabled, timeout và factKeys. Không đưa khóa API vào trace |

Khi so hai lượt cần giữ cùng tập thành viên, input, policy và phiên bản dữ liệu. Ghi nhận thiếu bằng chứng nếu logging chưa bật. Không suy ngược thời tiết hoặc giá từ việc một nơi vắng mặt ở Top-K.

<a id="s22"></a>

## 22. Quyền truy cập và riêng tư

| Dữ liệu | Sử dụng và lưu | Phạm vi hiển thị hoặc gửi ra ngoài |
|---|---|---|
| Vị trí người tham gia | Tính tâm và origin | Places nhận tâm tìm, Routes nhận điểm đi và đến. Không có trường tọa độ gốc từng người trong `viewerFeature` |
| Địa điểm | Lưu ID, tên, tọa độ và dữ kiện | Client thấy thông tin nơi được trả. Open-Meteo dùng vị trí nơi đến và khoảng dự báo |
| Sở thích và ngân sách | Context và snapshot vòng có dữ liệu cá nhân | Presenter bỏ `roundPreferenceSnapshot` và `preferenceFingerprint`. Chỉ người xem có feature khớp mới có matchedTags và utility của mình |
| Di chuyển | ETA và khoảng cách theo cặp | `memberEtas` công khai trong nhóm các cặp participant ID và ETA có route OK, không chỉ ETA của viewer |
| Điểm nhóm | Ranker, place, explanation | Ba fact bị lọc khi đọc run. AI dùng facts nội bộ nên không suy rộng quy tắc lọc này sang AI |
| Phiếu và hành vi | Bảng phiếu, impression và feedback | Response có số phiếu và lựa chọn của viewer, không trả toàn bộ ledger |
| Định danh và metadata | Dùng truy vết và replay | Presenter trải metadata còn lại, gồm requester, request hash và seed nếu có. Không coi response là dữ liệu ẩn danh |

[GET run](../src/bounded-contexts/recommendations/application/use-cases/get-recommendation-run.use-case.ts) kiểm tra participant accepted và truyền participant ID vào presenter. Người có quyền đọc nhưng không có hàng feature có thể nhận `viewerFeature=null`. Tách quyền xem kết quả, tạo lượt và chốt. Cờ stale không thay thế kiểm tra quyền.

Không ghi token, key, tọa độ xuất phát hoặc prompt thô vào báo cáo sự cố. Dùng thông tin tổng hợp, mã run và lý do lỗi. Định danh giả vẫn cho phép nối dữ liệu giữa các hàng. Kiểm soát cả bản export và cache ngoài vòng đời snapshot. Tài liệu này không chứng nhận tuân thủ pháp lý.

<a id="s23"></a>

## 23. Dữ liệu và đánh giá ngoại tuyến

```mermaid
flowchart TD
  A[Run completed trong cửa sổ] --> B[Candidate và feature snapshot]
  A --> C[Impression và feedback]
  B --> D[Dataset builder]
  C --> D
  D --> E[JSONL và manifest]
  B --> F[Xếp lại bằng ba strategy]
  C --> G[Gán nhãn trên tập đã hiển thị]
  F --> H[Thứ tự mới của các impression]
  G --> H
  H --> I[Metrics và phân nhóm]
  I --> J[Report JSON]
  K[Kiểm tra cửa sổ train, validation, test] --> J
```

Hai nhánh xuất dữ liệu và đánh giá cùng đọc snapshot. Evaluator không huấn luyện mô hình từ tệp JSONL vừa xuất.

### 23.1. Dòng dữ liệu và tránh rò rỉ nhãn

[TypeORM source](../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-offline-evaluation-source.ts) chọn completed theo `requested_at` trong $[from,to)$ và có thể lọc algorithm hoặc config. [Builder](../src/bounded-contexts/recommendations/application/offline/offline-dataset-builder.service.ts) sắp ổn định, nối impression với candidate và feature của đúng người. Thiếu một trong hai làm tăng `incompleteSnapshotImpressionCount` và bỏ hàng. Candidate chưa hiển thị vẫn là unknown.

Một hàng ứng với một lượt, một thành viên và một địa điểm mà người đó đã thấy. Pseudonym gồm `p_` và 24 ký tự hex đầu của HMAC-SHA256 trên participant ID với salt của đợt xuất. Thay salt làm thay liên kết. Tệp vẫn có run ID và khóa địa điểm. Feature lấy từ snapshot lúc đề xuất. Nhãn và rawEvents đứng riêng, không đưa lượt vote, favorite hoặc kết quả chốt vào feature đầu vào.

[FeedbackLabelPolicy](../src/bounded-contexts/recommendations/application/offline/feedback-label.policy.ts) lấy mức cao nhất ở [bảng sự kiện](#s15). Ghép theo cùng candidate và cùng participant, riêng lựa chọn chung được áp dụng cho mọi người đã thấy nơi đó. Phép ghép này không tự kiểm tra thứ tự `occurredAt` so với `shownAt` hay đặt cửa sổ kết thúc cho nhãn. Khi sử dụng làm dữ liệu nghiên cứu, cần kiểm toán mốc thời gian và mức trưởng thành của nhãn.

### 23.2. Hai nghĩa khác nhau của chia thời gian

[Time split](../src/bounded-contexts/recommendations/application/offline/time-split.policy.ts) yêu cầu mỗi khoảng có đầu nhỏ hơn cuối, có thứ tự, không chồng lấn và dùng biên trái đóng, phải mở. [CLI](../src/scripts/recommendation-offline-evaluate.ts) kiểm tra khoảng ngoài bao trùm cả ba và ghi chúng vào report. Lời gọi `evaluator.evaluate` thực tế nhận khoảng ngoài và k. Báo cáo strategy là tổng hợp cho khoảng ngoài, không tự động là điểm test riêng. Muốn đánh giá một khoảng độc lập phải lọc tập vào phù hợp và đối chiếu timestamp.

[OfflineEvaluatorService](../src/bounded-contexts/recommendations/application/offline/offline-evaluator.service.ts) chạy lại ba strategy trên toàn bộ feature với seed và effectiveK của từng run. Sau đó chỉ ghép các khóa có impression, dùng hạng mới để sắp và giữ `originalRank`. Tham số CLI `--k` thay ngưỡng metric, không thay kích thước pool của lượt cũ. Lỗi thiếu thông tin tái lập có thể khiến một strategy báo `UNAVAILABLE`. Trình đánh giá dùng config runtime, cần đối chiếu version khi gộp nhiều đợt.

### 23.3. Nguồn dữ liệu và phạm vi suy luận

| Nguồn | Dùng để kiểm tra | Giới hạn |
|---|---|---|
| [Bộ OSM](recommendation_osm_test_dataset.md) | Phân bố địa lý và kịch bản nhóm | POI và vị trí mô phỏng không xác nhận kết quả hay giá Google |
| [Đặc tả dataset V2](recommendation_dataset_v2_vi.md) và [runner](../test/support/dataset-v2/run.ts) | Ca giả lập, oracle, trace, replay, so strategy | Cần tách số thiết kế, ca chạy và số biến thể |
| [Fixture offline](../test/support/recommendation-offline-dataset.fixture.ts) | Tạo snapshot và tương tác có kiểm soát | Hành vi được sinh theo kịch bản |
| [Bằng chứng giá](recommendation_budget_shadow_evidence.md) và [taxonomy](recommendation_e1_report.md) | Kiểm tra độ phủ trường và type quan sát được | Có trường giá không đồng nghĩa biết đơn vị từng người |
| Snapshot từ cơ sở dữ liệu được chọn | Đánh giá phản hồi đã quan sát | Có thiên lệch do chính danh sách từng hiển thị. Không mặc định là dữ liệu production |

### 23.4. Xuất trên cơ sở dữ liệu thử nghiệm

Cần cấu hình kết nối test chỉ đọc và `OFFLINE_DATASET_PSEUDONYMIZATION_SALT` ở môi trường chạy. Lệnh PowerShell sau minh họa các mốc hợp lệ. Chọn tệp đích mới trong thư mục được phép lưu dữ liệu.

```powershell
npm.cmd run recommendation:offline-evaluate -- --from 2026-09-01T00:00:00Z --to 2026-12-01T00:00:00Z --train-from 2026-09-01T00:00:00Z --train-to 2026-10-01T00:00:00Z --validation-from 2026-10-01T00:00:00Z --validation-to 2026-11-01T00:00:00Z --test-from 2026-11-01T00:00:00Z --test-to 2026-12-01T00:00:00Z --algorithm-version recommendation-engine-v2 --config-version recommendation-config-dev-v2 --k 3 --output ./tmp/meetup-eval.jsonl
```

[Writer](../src/bounded-contexts/recommendations/infrastructure/offline/offline-evaluation-artifact-writer.ts) ghi file đích, thêm `.manifest.json` và `.report.json` vào tên đó. Kiểm nguồn, số hàng, phiên bản nhãn, checksum, dữ liệu thiếu và trạng thái strategy trước khi đọc metrics. Nếu không có impression đánh giá được, xem `NO_EVALUABLE_IMPRESSIONS_IN_WINDOW`. Hướng dẫn chi tiết ở [offline evaluation](recommendation_offline_evaluation.md).

<a id="s24"></a>

## 24. Chỉ số và kết quả đánh giá

### 24.1. Chỉ số có trong evaluator

[rankingMetrics](../src/bounded-contexts/recommendations/application/offline/offline-metrics.service.ts) nhóm theo **run và participant** trên các hàng shown có nhãn. Do đó `evaluableRunCount` đếm nhóm quan sát, có thể nhiều hơn số run duy nhất. Gọi $y_r$ là nhãn vị trí thứ $r$ sau khi sắp tập đã thấy theo hạng của strategy, $q$ là cutoff metric.

$$
\operatorname{Hit}@q=\mathbf{1}\{\max_{1\le r\le q}y_r>0\},\qquad
\operatorname{DCG}@q=\sum_{r=1}^{\min(q,N)}\frac{2^{y_r}-1}{\log_2(r+1)},\qquad
\operatorname{NDCG}@q=\frac{\operatorname{DCG}@q}{\operatorname{IDCG}@q}.
$$

$N$ là số hàng của nhóm. IDCG dùng nhãn xếp giảm. HitRate là trung bình Hit trên nhóm có ít nhất một nhãn dương. NDCG chỉ lấy nhóm có IDCG dương. Cả hai nằm trong $[0,1]$, cao hơn tốt hơn. Mẫu số rỗng cho null. Coverage bằng số nhóm đánh giá được chia tổng nhóm có hàng shown và nhãn, null khi không có nhóm. Đây không phải tỷ lệ mọi ứng viên được hiển thị.

Ví dụ nhãn theo hạng là 0, 2, 1. Với $q=2$, Hit bằng 1, DCG bằng $3/\log_2(3)$, IDCG bằng $3+1/\log_2(3)$ và NDCG xấp xỉ 0,5213. Nếu cả ba bằng 0, nhóm bị loại khỏi trung bình thay vì ghi NDCG bằng 0.

`averageEtaSeconds`, `averageGroupUtility` và `averageLeastMiseryUtility` ở evaluator lấy trung bình trên **hàng impression ghép được**. Một nơi xuất hiện cho nhiều người đóng góp nhiều lần. Đọc breakdown theo group size, category và cặp algorithm/config. Nếu mọi nhóm đều đã thấy tối đa q nơi thì HitRate trên các nhóm có tương tác dương có thể luôn bằng 1. Không dùng riêng con số đó để quyết định strategy.

### 24.2. Chỉ số phân tích bổ sung

Các định nghĩa sau giúp phân tích một danh sách $S$ mà không mặc định có sẵn field cùng tên trong report.

| Đại lượng | Cách tính và diễn giải |
|---|---|
| MeetUp list utility của người $i$ | $B_i(S)=\sum_{r=1}^k d_r U_{i,j_r}/\sum_{r=1}^k d_r$, với $d_r=1/\log_2(r+1)$ và $j_r$ là nơi hạng $r$ |
| Bảo vệ người ít hài lòng | $\min_i B_i(S)$, khác với $L_j$ của một nơi |
| Trung bình list utility | $\sum_i B_i(S)/n$, cao hơn tốt hơn |
| Độ chênh ETA | $D_j$ tính bằng giây, xem cùng max và mean vì chênh nhỏ vẫn có thể đi xa |
| Vote coverage | Số người đã xem và có phiếu hợp lệ chia số người đã xem trong cùng lượt |
| Selection conversion | Tỷ lệ lượt có địa điểm được chốt trong các lượt đã hoàn thành và được hiển thị cùng cửa sổ quan sát |
| Jaccard Top-K | Kích thước giao chia kích thước hợp, đo trùng tập chứ không đo thứ tự |

Với D, B, A ở [ví dụ](#s13), điểm danh sách có chiết khấu theo hạng của ba người xấp xỉ 0,724, 0,675 và 0,595. Mức thấp nhất khoảng 0,595, khác với $L_D=0,6596$ của riêng nơi đầu tiên. Lấy trung bình các $L_j$ cũng không tương đương với lấy minimum sau khi tính điểm danh sách theo người. Với danh sách hoặc mẫu số rỗng, báo không xác định.

### 24.3. So sánh Top-1 trên 150 kịch bản tổng hợp

Chạy [ranker-sim-v1](../test/support/dataset-v2/offline.ts) ngày 27/12/2026 ở `72bd6ed`, config `recommendation-config-dev-v2`, seed sinh dữ liệu `20261218`, 50 ca mỗi nhóm, 2–6 người, 4–9 địa điểm và k bằng 3. Mỗi dòng là trung bình trên 50 nơi **đứng đầu** của strategy. Cột max là trung bình của chuyến dài nhất mỗi ca. Bảng này không dùng mẫu số impression của mục 24.1.

| Nhóm | Strategy | ETA trung bình (s) ↓ | ETA max (s) ↓ | Least misery ↑ |
|---|---|---:|---:|---:|
| Cân bằng | fair-pareto-v1 | 477,50 | 558,82 | 0,6214 |
| Cân bằng | min-sum | 472,85 | 564,22 | 0,6197 |
| Cân bằng | min-max | 477,50 | 558,82 | 0,6214 |
| Một người ở xa | fair-pareto-v1 | 987,48 | 1657,70 | 0,4030 |
| Một người ở xa | min-sum | 903,05 | 1752,96 | 0,3924 |
| Một người ở xa | min-max | 1048,37 | 1453,50 | 0,4245 |
| Sở thích xung đột | fair-pareto-v1 | 531,16 | 621,86 | 0,4714 |
| Sở thích xung đột | min-sum | 467,72 | 556,22 | 0,4846 |
| Sở thích xung đột | min-max | 476,41 | 552,62 | 0,4831 |

Trong nhóm có người ở xa, min-max giảm trung bình chuyến dài nhất 299,46 giây so với min-sum, đồng thời tăng ETA trung bình 145,32 giây. Fair chọn khác min-sum ở 21/50 ca nhóm này. Khi sở thích xung đột, fair có least misery trung bình thấp hơn cả hai phương án so sánh. Tần suất theo hạng không đồng nhất với tối đa hóa điểm nhỏ nhất. Các ca này không có nhãn người dùng, không đủ kết luận strategy nào được ưa thích hơn.

Dấu vết tái hiện `snapshotsSha256` là `f8e3790c5e682e5ae90416d450829ffc59f5485c9762f73da31a419064bd833c`. Xem lệnh ở [kiểm thử](#s25).

### 24.4. Bằng chứng về tìm kiếm và chi phí

[Báo cáo ba search policy](recommendation_e3_evidence.md) dùng fixture Nest HTTP với PostgreSQL và Redis local, Google giả lập, 4 trang logic, trần 8 và 12 attempts, 300 phần tử, concurrency 1, deadline 30 giây. Mỗi cặp kịch bản và policy chỉ chạy một lượt. Trường hợp một người ở xa tại bán kính 2 km cho 0 nơi đủ tuyến ở medoid và 1 nơi ở cả hai nhánh average. Không thể suy ra tỷ lệ thành công tổng thể từ một lượt.

[Bằng chứng weather và mode](recommendation_e4_evidence.md) tách phép đo provider thật khỏi fixture. Trong lần chạy mock của mục 25, ca so sánh thời tiết ghi 6 phần tử khi tắt và 4 khi lọc. Hai phần tử tránh gửi là kết quả của đúng ca này, không phải tỷ lệ tiết kiệm chung.

<a id="s25"></a>

## 25. Kiểm thử và tái hiện

| Phạm vi | Tệp tiêu biểu | Điều có thể xác nhận |
|---|---|---|
| Utility, thiếu dữ liệu và biên | [member utility](../src/bounded-contexts/recommendations/application/services/member-utility.service.spec.ts), [closing](../src/bounded-contexts/recommendations/application/services/closing-soon.evaluator.spec.ts) | Công thức, kiểm số và mốc đóng |
| Pareto, hòa và seed | [group ranker](../src/bounded-contexts/recommendations/application/services/group-ranker.service.spec.ts) | Đối chiếu tính tay và lặp lại thứ tự |
| Tìm kiếm và tuyến | [candidate](../src/bounded-contexts/recommendations/application/services/candidate-generator.spec.ts), [planner](../src/bounded-contexts/recommendations/application/services/route-batch-planner.spec.ts), [matrix](../src/bounded-contexts/recommendations/application/services/route-matrix.service.spec.ts) | Phân trang, giới hạn và lỗi từng phần |
| Ngữ cảnh | [orchestration](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.spec.ts), [weather](../src/bounded-contexts/recommendations/application/services/weather-policy.spec.ts) | Luồng ứng dụng với provider thay thế |
| Quyền hiển thị và AI | [presenter](../src/bounded-contexts/recommendations/application/services/recommendation-result.presenter.spec.ts), [AI service](../src/bounded-contexts/recommendations/application/services/ai-explanation.service.spec.ts) | ETA chung, điểm riêng và cache hoặc fallback |
| Offline | [evaluation](../src/bounded-contexts/recommendations/application/offline/offline-evaluation.spec.ts), [scenarios](../src/bounded-contexts/recommendations/application/offline/offline-evaluation-scenarios.spec.ts) | Nhãn, định danh giả, split và strategy |
| HTTP đơn lập | [candidate-only](../test/recommendations.e2e-spec.ts) | Ánh xạ năm lỗi HTTP với use case mock |
| PostgreSQL | [integration](../test/recommendations.integration-spec.ts) | Migration lên xuống, atomicity, rollback, retention, dataset |
| HTTP kết hợp DB | [recommendation runs](../test/recommendation-runs.e2e-spec.ts) | Nest, PostgreSQL, Redis, provider giả lập, lịch, vote và replay |

Từ thư mục backend đã cài dependency, dùng PowerShell. Thư mục tạm riêng giữ kết quả các lần chạy không ghi đè nhau.

```powershell
node node_modules/jest/bin/jest.js --runInBand --testPathPatterns=bounded-contexts/recommendations --silent
node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-e2e.json --runInBand --runTestsByPath test/recommendations.e2e-spec.ts
$out = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
node -r ts-node/register/transpile-only -r tsconfig-paths/register test/support/dataset-v2/run.ts mock "$out/mock" --verify
node -r ts-node/register/transpile-only -r tsconfig-paths/register test/support/dataset-v2/run.ts offline "$out/offline"
```

Đọc `mock-report.json` và `offline-report.json` trong hai thư mục tương ứng. Trong lần đo lịch sử ngày 27/12/2026 ở revision `72bd6ed`, 32 suite unit với 194 test và 5 ca HTTP đơn lập đạt. Lượt unit đầu có một test thời tiết vượt 5 giây, các lượt chạy lại với 30 giây và với mặc định đều đạt. Mock chạy 266 kịch bản, 267 lượt với biến thể, 1.103/1.103 assertion đạt. Runner ghi 272 mục thiết kế, 6 mục experimental, 5 nhóm nhánh còn thiếu bằng chứng. Không diễn giải số assertion như phần trăm bao phủ source.

Hai lệnh dưới cần **PostgreSQL và Redis thử nghiệm riêng** theo cấu hình test. Suite có thao tác migration và dọn dữ liệu. Không dùng DB đang phục vụ người dùng. Chúng không nằm trong số test đã chạy nêu trên.

```powershell
npm.cmd run test:integration -- --runTestsByPath test/recommendations.integration-spec.ts
npm.cmd run test:e2e -- --runInBand --runTestsByPath test/recommendation-runs.e2e-spec.ts
```

<a id="s26"></a>

## 26. Quyết định thiết kế và đánh đổi

Bảng phân tích hệ quả từ mã hiện hành. Các lý do dưới đây là diễn giải kỹ thuật, không thay thế biên bản quyết định của nhóm.

| Bối cảnh | Cách giải quyết | Lợi ích và chi phí |
|---|---|---|
| Đường đi khác khoảng cách thẳng | Dùng tâm để tìm, ETA để chấm | Giảm số tuyến phải hỏi nhưng nơi tốt ngoài bán kính có thể bị bỏ qua |
| Nhiều tiêu chí khác đơn vị | Đưa về cùng thang trước khi cộng | Dễ truy vết, phụ thuộc trọng số và điểm mặc định |
| Mức hài lòng khác nhau | Pareto trên hạng, Monte Carlo trên trọng số | Giảm phụ thuộc vào một bộ trọng số người cố định, mất thông tin về độ chênh điểm |
| Cần so sánh phương pháp | Chung ranker và dữ liệu cho ba strategy | Hạn chế chênh do cách ghép dữ liệu, baseline vẫn tốn bước tính Pareto |
| Chất lượng dữ liệu giá và tiện ích không đều | Chỉ trừ điểm khi đủ bằng chứng, kiểm tra hạng nhất và đo đối chứng riêng | Giữ phương án có dữ liệu thiếu, đồng thời có thể phân tích tác động của từng tín hiệu. Đổi lại cần đọc thêm trường và tính thêm thứ tự |
| Provider thay đổi theo thời gian | Lưu feature, version và seed | Kiểm chứng hạng không cần gọi lại, tăng dung lượng và trách nhiệm bảo vệ dữ liệu |
| Nhu cầu giải thích | Facts theo luật và AI theo yêu cầu | Có fallback xác định, cần kiểm soát khác biệt dữ liệu giữa hai projection |
| Hành vi đến sau kết quả | Tách ledger và offline evaluation | Hạn chế rò rỉ nhãn vào scoring, vẫn có thiên lệch do tiếp xúc |

<a id="s27"></a>

## 27. Giới hạn của hệ thống và của phép đánh giá

- **Phạm vi tìm kiếm.** Ngân sách trang và điều kiện dừng khi đủ một cột có thể làm danh sách ngắn hoặc thiếu nhóm sở thích thiểu số. Đánh giá độ phủ theo từng nhóm hữu ích hơn chỉ đếm địa điểm.
- **Dữ liệu.** Thiếu sở thích và chất lượng cùng có thể dẫn tới điểm 0,6. Cần đọc missingFlags khi phân tích người mới. Đơn vị giá và forecast thiếu không chứng minh phù hợp.
- **Thời gian.** ETA tại lúc gọi có thể lệch đáng kể so với lúc đi. Việc dự báo khởi hành cho từng người cần dữ liệu và kiểm định riêng.
- **Công bằng.** Việc chuyển sang hạng làm hai phương án cách xa nhau về điểm có thể chỉ chênh một bậc. Kiểm tra độ nhạy theo trọng số, seed và nhóm có người ở xa trước khi diễn giải kết quả.
- **Đánh giá.** Lượt chưa hiển thị thiếu nhãn. Vote phụ thuộc thứ tự hiển thị, cơ hội tham gia và quyết định của host. Tách thời gian thực sự và kiểm soát phản hồi đến muộn là điều kiện cho nghiên cứu learning-to-rank. Chưa có bước train, triển khai model hay tự cập nhật tham số trong pipeline này.
- **Vận hành.** Replay phụ thuộc snapshot còn lưu và runtime tương thích. Kết quả benchmark giả lập không cho biết độ trễ, chi phí tiền tệ hoặc độ tin cậy trên production.

<a id="s28"></a>

## 28. Kết luận

MeetUp chuyển ngữ cảnh của nhóm thành tập nơi có thể đi được, tính điểm từng người và trả một danh sách ngắn có thể giải thích. Khi kiểm tra một đề xuất, cần tách ba câu hỏi. Địa điểm có được tìm thấy và qua lọc không? Mỗi thành viên xếp nó ở đâu? Nó có thường vào Top-K khi thay đổi trọng số hay không? Snapshot trả lời hai câu sau trong phạm vi dữ liệu đã lưu. Trace tìm kiếm và bằng chứng provider bổ sung cho câu đầu. Phiếu bầu và quyết định chốt vẫn thuộc về nhóm.

<a id="s29"></a>

## 29. Tài liệu tham khảo

### Nguồn gốc công thức và tham số

| Thành phần | Căn cứ và phạm vi áp dụng |
|---|---|
| Haversine, trung bình, medoid, Min-Sum, Min-Max, quan hệ Pareto và mô phỏng Monte Carlo | Các phương pháp đã biết. Mục 8–12 diễn đạt lại cách backend triển khai. Công trình Sacharidis bên dưới là tài liệu đối chiếu về công bằng nhóm |
| Hàm mũ theo thời lượng, hệ số logarit theo số đánh giá, trọng số và điểm `avoid` | [Bộ tính điểm](../src/bounded-contexts/recommendations/application/services/member-utility.service.ts) và [tham số dự án](../src/bounded-contexts/recommendations/application/recommendation-config.ts). Các mốc 1.200 giây và 999 lượt là lựa chọn của dự án |
| Cách đếm mức Pareto, lấy trọn mức, mô phỏng hạng và phá hòa | [Bộ xếp hạng](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts). Đây là tổ hợp quy tắc cụ thể của MeetUp |
| Mức trừ và kiểm tra hạng nhất | [Quy tắc điều chỉnh](../src/bounded-contexts/recommendations/domain/ranking-penalties.ts) và [điều phối](../src/bounded-contexts/recommendations/application/services/rank-with-penalties.ts). Thử nghiệm giúp đo tác động của các quy tắc trong phạm vi kịch bản đã chạy |

Ký hiệu toán học trong báo cáo diễn đạt các phép tính trong mã. Các ví dụ được dựng để kiểm tra lại từng bước. Mã nguồn xác nhận giá trị đang dùng. Bằng chứng hiện có chưa xác định được một bộ trọng số tối ưu cho mọi nhóm hoặc nguồn học thuật riêng cho từng hằng số.

### Nghiên cứu

- Dimitris Sacharidis, [Top-N Group Recommendations with Fairness](https://dsachar.net/publication/2019-sac-s/), SAC 2019. Cơ sở đối chiếu cho thứ hạng nhóm và công bằng ở mục 3 và 12.
- Thi Ngoc Trang Tran, Alexander Felfernig và Viet Man Le, [An overview of consensus models for group decision-making and group recommender systems](https://link.springer.com/article/10.1007/s11257-023-09380-z), User Modeling and User-Adapted Interaction 34, 2024. Tổng quan cách tổng hợp sở thích và đồng thuận.
- Kalervo Järvelin và Jaana Kekäläinen, [Cumulated Gain-based Evaluation of IR Techniques](https://researchportal.tuni.fi/en/publications/cumulated-gain-based-evaluation-of-ir-techniques/), 2002. Cơ sở của đánh giá theo độ lợi tích lũy. Mục 24 ghi riêng hàm gain trong mã MeetUp.

### Hợp đồng provider

- Google Maps Platform, [Text Search (New)](https://developers.google.com/maps/documentation/places/web-service/text-search) và [Get a route matrix](https://developers.google.com/maps/documentation/routes/compute_route_matrix). Đối chiếu query, origin, destination và phần tử tuyến ở mục 8–10.
- Open-Meteo, [Weather Forecast API](https://open-meteo.com/en/docs). Đối chiếu trường lượng mưa và xác suất theo giờ ở mục 9.
- Google, [Structured outputs](https://ai.google.dev/gemini-api/docs/structured-output). Đối chiếu schema sinh lời giải thích ở mục 14.

### Bằng chứng nội bộ

- [Đếm lần gọi và chi phí](recommendation_e0_baseline.md), [độ phủ taxonomy](recommendation_e1_report.md), [giá và đơn vị](recommendation_budget_shadow_evidence.md).
- [Tâm và bán kính](recommendation_e3_evidence.md), [thời tiết, tiện ích và mode](recommendation_e4_evidence.md).
- [Xuất dữ liệu](recommendation_offline_evaluation.md), [vận hành retention](recommendation_retention_runbook.md), [lịch hẹn](23_meetup_scheduling_summary.md).

Các báo cáo nội bộ phản ánh phiên bản và fixture ghi trong từng tệp. Khi kiểm chứng hành vi hiện hành, xem trực tiếp symbol được liên kết bên dưới.

<a id="app"></a>

## Phụ lục A. Tra cứu từ đầu vào đến kết quả

| Câu hỏi | Điểm vào mã nguồn | Bất biến hoặc dữ liệu để đối chiếu |
|---|---|---|
| Sở thích lấy từ đâu? | [MeetupPreferenceReader](../src/bounded-contexts/meetups/application/public/meetup-preference-reader.ts) → [adapter](../src/bounded-contexts/recommendations/infrastructure/adapters/meetups-preference.adapter.ts) | Ưu tiên bộ sở thích meetup, khi chưa gửi dùng profile fallback, không lấp từng tag thiếu tùy ý |
| Ai được chấm? | [RecommendationContextBuilder](../src/bounded-contexts/recommendations/application/services/recommendation-context.builder.ts) | So acceptedMemberCount với số người có vị trí |
| Vì sao có địa điểm này? | [planGroupCategories](../src/bounded-contexts/recommendations/application/services/group-category-plan.ts) → [filterCandidatesWithAudit](../src/bounded-contexts/recommendations/application/services/candidate-filter.ts) | Tra nguồn query, primary type, tag, bán kính và filter reason |
| Tại sao $P$ thấp? | [FeatureBuilder](../src/bounded-contexts/recommendations/application/services/feature-builder.ts) → [matchGroupPreferences](../src/bounded-contexts/recommendations/application/services/group-taxonomy.ts) | Với taxonomy evidence áp dụng ưu tiên tag con, nhánh tương thích thiếu evidence dùng normalizedTags |
| Điểm có đúng không? | [score](../src/bounded-contexts/recommendations/application/services/member-utility.service.ts) → [applyClosingPenalty](../src/bounded-contexts/recommendations/application/services/closing-soon-adjuster.ts) | Mỗi cặp có một hàng. Tách $U$ và $V$, kiểm đơn vị thời gian |
| Thứ tự có đúng không? | [GroupRankerService](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts) | Hạng cá nhân có thể hòa. FinalRank liên tục từ 1, tổng xác suất trong pool bằng k |
| Vì sao chỉ thấy k nơi? | [presentForViewer](../src/bounded-contexts/recommendations/application/services/recommendation-result.presenter.ts) | Mỗi place trả về phải nối được candidate eligible, rank không vượt effectiveK |
| Chọn đúng điều kiện và lỗi? | [Bảng cấu hình](#s18), [mã lỗi](#s19), [exception filter](../src/presentation/http/filters/all-exceptions.filter.ts) | Không đổi policy qua field DTO ngoài danh sách |
| Có thể kiểm tra lại không? | [Replay](../src/bounded-contexts/recommendations/application/use-cases/replay-recommendation-run.use-case.ts) → [offline evaluator](../src/bounded-contexts/recommendations/application/offline/offline-evaluator.service.ts) | Replay kiểm cùng thứ tự. Đánh giá so được nhiều strategy nhưng chỉ có nhãn cho nơi đã thấy |

<a id="app-json"></a>

## Phụ lục B. JSON trả về cho người thứ nhất

Ví dụ lấy từ `presentForViewer` với snapshot dựng trong bộ nhớ. Điểm, ETA, seed và thứ tự D, B, A tương ứng với mục 13. Các ID, tọa độ ứng viên và metadata provider minh họa phép trình bày của API. A–E được thêm tiền tố provider, các ID người giữ thứ tự 1, 2, 3. `contextStatus` giả định current, chưa có phiếu. Đây là kiểm chứng phép chiếu response, không phải bản ghi HTTP thu trên production.

<details>
<summary>Xem phản hồi đầy đủ với ba kết quả D, B, A</summary>

```json
{
  "id": "22222222-2222-4222-8222-000000000001",
  "meetupId": "22222222-2222-4222-8222-000000000002",
  "requestId": "11111111-1111-4111-8111-111111111111",
  "payloadHash": "3d44600e20e8b1bb5bab78315956ccd653f9e31aab198158c38935a0948005b6",
  "requestedById": "22222222-2222-4222-8222-000000000003",
  "requestedK": 3,
  "status": "COMPLETED",
  "failureCode": null,
  "rankingStrategy": "fair-pareto-v1",
  "algorithmVersion": "recommendation-engine-v3",
  "configVersion": "recommendation-config-production-v2",
  "featureSchemaVersion": "recommendation-features-e1a-v1",
  "providerMappingVersion": "google-group-taxonomy-v4-unified",
  "providerRequestOptionsVersion": "google-places-text-search-v2-scheduled-opening",
  "preferenceRound": 1,
  "openingFilter": "ANY",
  "openingEvaluatorVersion": "scheduled-opening-evaluator-v1",
  "routingPreferenceRequested": "TRAFFIC_UNAWARE",
  "routingPreferenceEffective": "TRAFFIC_UNAWARE",
  "weatherPolicyRequested": "OFF",
  "weatherPolicyEffective": "OFF",
  "weatherPolicyVersion": "weather-policy-v2",
  "closingPolicyVersion": "closing-policy-off-v1",
  "requestedAt": "2026-12-27T08:00:00.000Z",
  "scheduledAtSnapshot": "2027-01-01T08:00:00.000Z",
  "scheduleRevisionSnapshot": 1,
  "collectionCycleSnapshot": 1,
  "createdAt": "2026-12-27T08:00:00.000Z",
  "completedAt": "2026-12-27T08:00:02.000Z",
  "effectiveK": 3,
  "warnings": [],
  "randomSeed": "ea18170e7a2adec0",
  "routeBatchCount": 1,
  "routeElementCount": 15,
  "contextStatus": "CURRENT_CONTEXT",
  "myVoteRecommendationPlaceId": null,
  "results": [
    {
      "recommendationPlaceId": "22222222-2222-4222-8222-000000000020",
      "voteCount": 0,
      "rank": 1,
      "canonicalCandidateKey": "google-places:D",
      "candidate": {
        "canonicalCandidateKey": "google-places:D",
        "provider": "google-places",
        "providerPlaceId": "D",
        "name": "D",
        "latitude": 10.77,
        "longitude": 106.703,
        "rating0To5": 4.5,
        "userRatingCount": 999
      },
      "avgEtaSeconds": 540,
      "maxEtaSeconds": 960,
      "etaRangeSeconds": 660,
      "memberEtas": [
        {
          "participantId": "22222222-2222-4222-8222-000000000031",
          "etaSeconds": 300
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000032",
          "etaSeconds": 960
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000033",
          "etaSeconds": 360
        }
      ],
      "viewerFeature": {
        "participantId": "22222222-2222-4222-8222-000000000031",
        "matchedTags": [
          {
            "tagCode": "coffee",
            "level": "normal",
            "weight": 1
          }
        ],
        "travelUtility": 0.7788007830714049,
        "preferenceUtility": 0.6,
        "placeQualityUtility": 0.9,
        "memberUtility": 0.7372804698428429
      },
      "scheduledOpeningStatus": null,
      "closingEvidence": {
        "policyVersion": "closing-policy-off-v1",
        "status": "UNKNOWN",
        "nextClosingAt": null,
        "secondsUntilClose": null,
        "closingRisk": 0,
        "closingPenalty": 0,
        "reason": "POLICY_DISABLED"
      },
      "explanation": {
        "summaryCode": "FAIR_PARETO_RANKED",
        "facts": [
          {
            "key": "rank",
            "value": 1,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "effectiveK",
            "value": 3,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "avgEtaSeconds",
            "value": 540,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "maxEtaSeconds",
            "value": 960,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "paretoLevel",
            "value": 1,
            "unit": "COUNT",
            "source": "ENGINE"
          }
        ],
        "warnings": []
      }
    },
    {
      "recommendationPlaceId": "22222222-2222-4222-8222-000000000021",
      "voteCount": 0,
      "rank": 2,
      "canonicalCandidateKey": "google-places:B",
      "candidate": {
        "canonicalCandidateKey": "google-places:B",
        "provider": "google-places",
        "providerPlaceId": "B",
        "name": "B",
        "latitude": 10.77,
        "longitude": 106.70100000000001,
        "rating0To5": 4,
        "userRatingCount": 99
      },
      "avgEtaSeconds": 620,
      "maxEtaSeconds": 660,
      "etaRangeSeconds": 60,
      "memberEtas": [
        {
          "participantId": "22222222-2222-4222-8222-000000000031",
          "etaSeconds": 660
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000032",
          "etaSeconds": 600
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000033",
          "etaSeconds": 600
        }
      ],
      "viewerFeature": {
        "participantId": "22222222-2222-4222-8222-000000000031",
        "matchedTags": [
          {
            "tagCode": "coffee",
            "level": "normal",
            "weight": 1
          }
        ],
        "travelUtility": 0.5769498103804866,
        "preferenceUtility": 0.6,
        "placeQualityUtility": 0.5333333333333334,
        "memberUtility": 0.5795032195616253
      },
      "scheduledOpeningStatus": null,
      "closingEvidence": {
        "policyVersion": "closing-policy-off-v1",
        "status": "UNKNOWN",
        "nextClosingAt": null,
        "secondsUntilClose": null,
        "closingRisk": 0,
        "closingPenalty": 0,
        "reason": "POLICY_DISABLED"
      },
      "explanation": {
        "summaryCode": "FAIR_PARETO_RANKED",
        "facts": [
          {
            "key": "rank",
            "value": 2,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "effectiveK",
            "value": 3,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "avgEtaSeconds",
            "value": 620,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "maxEtaSeconds",
            "value": 660,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "paretoLevel",
            "value": 1,
            "unit": "COUNT",
            "source": "ENGINE"
          }
        ],
        "warnings": []
      }
    },
    {
      "recommendationPlaceId": "22222222-2222-4222-8222-000000000022",
      "voteCount": 0,
      "rank": 3,
      "canonicalCandidateKey": "google-places:A",
      "candidate": {
        "canonicalCandidateKey": "google-places:A",
        "provider": "google-places",
        "providerPlaceId": "A",
        "name": "A",
        "latitude": 10.77,
        "longitude": 106.7,
        "rating0To5": 4.5,
        "userRatingCount": 999
      },
      "avgEtaSeconds": 640,
      "maxEtaSeconds": 1140,
      "etaRangeSeconds": 900,
      "memberEtas": [
        {
          "participantId": "22222222-2222-4222-8222-000000000031",
          "etaSeconds": 240
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000032",
          "etaSeconds": 540
        },
        {
          "participantId": "22222222-2222-4222-8222-000000000033",
          "etaSeconds": 1140
        }
      ],
      "viewerFeature": {
        "participantId": "22222222-2222-4222-8222-000000000031",
        "matchedTags": [
          {
            "tagCode": "food",
            "level": "high",
            "weight": 1
          }
        ],
        "travelUtility": 0.8187307530779818,
        "preferenceUtility": 1,
        "placeQualityUtility": 0.9,
        "memberUtility": 0.881238451846789
      },
      "scheduledOpeningStatus": null,
      "closingEvidence": {
        "policyVersion": "closing-policy-off-v1",
        "status": "UNKNOWN",
        "nextClosingAt": null,
        "secondsUntilClose": null,
        "closingRisk": 0,
        "closingPenalty": 0,
        "reason": "POLICY_DISABLED"
      },
      "explanation": {
        "summaryCode": "FAIR_PARETO_RANKED",
        "facts": [
          {
            "key": "rank",
            "value": 3,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "effectiveK",
            "value": 3,
            "unit": "COUNT",
            "source": "ENGINE"
          },
          {
            "key": "avgEtaSeconds",
            "value": 640,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "maxEtaSeconds",
            "value": 1140,
            "unit": "SECOND",
            "source": "ROUTES"
          },
          {
            "key": "paretoLevel",
            "value": 1,
            "unit": "COUNT",
            "source": "ENGINE"
          }
        ],
        "warnings": []
      }
    }
  ]
}
```

</details>

<a id="app-example"></a>

## Phụ lục C. Mã tái hiện ví dụ số

Tại root backend, chạy đoạn dưới trong PowerShell. Lệnh truyền JavaScript qua stdin, không ghi DB và không cần API key. Dữ liệu bắt đầu từ tọa độ, phản hồi Places và các tuyến giả lập. Script kiểm tra tâm, lọc ứng viên, lô định tuyến và số liệu xếp hạng bằng các thành phần backend. Nó tạo cả thứ tự đối chứng lẫn thứ tự chính qua `rankWithPenalties`.

```powershell
@'
const app = './src/bounded-contexts/recommendations/application/'
const service = file => require(app + 'services/' + file)
const cfg = require(app + 'recommendation-config').recommendationConfigForEnvironment('production')
const score = new (service('member-utility.service').MemberUtilityService)(cfg)
const ranker = new (service('group-ranker.service').GroupRankerService)(cfg)
const input = {requestId:'11111111-1111-4111-8111-111111111111', topK:3,
  categoryMode:'group_preferences', filters:{openingFilter:'ANY', radiusMeters:3000, weatherPolicy:'OFF'}}
const {rankingSeed,payloadHash} = service('recommendation-request-validator').validateRecommendationRequest(input,'demo',cfg)
const preferences = [['high','normal','avoid'],['normal','high','normal'],['avoid','normal','high']]
const tags = ['food','coffee','park']
const members = preferences.map((levels,i)=>({participantId:String(i+1),
  tags:tags.map((tagCode,j)=>({tagCode,level:levels[j]}))}))
const plan = service('group-category-plan').planGroupCategories(members,3,4)
const rows = [
  ['A',0,4.5,999,240,540,1140],
  ['B',1,4,99,660,600,600],
  ['C',2,5,9,1080,420,180],
  ['D',1,4.5,999,300,960,360],
  ['E',0,null,null,900,1080,1560]]
const assert = require('node:assert/strict')
const centers = require(app + '../domain/group-search-center')
const origins = [106.69,106.70,106.71].map((longitude,i)=>({
  participantId:String(i+1), travelMode:'TWO_WHEELER', latitude:10.77, longitude
}))
const center = centers.calculateAverageSearchCenter(origins)
assert.equal(rankingSeed,'ea18170e7a2adec0')
assert.equal(payloadHash,'3d44600e20e8b1bb5bab78315956ccd653f9e31aab198158c38935a0948005b6')
assert.ok(Math.abs(center.longitude-106.70) < 1e-9)
assert.deepEqual(centers.searchRadiusLevels(2000,cfg.maxSearchRadiusMeters,1000,2),[2000,3000,4000])
const candidate = (key,root,offset=0,closed=false) => ({
  provider:'demo',providerPlaceId:key,name:key,latitude:10.77+offset,longitude:106.70,
  providerTypes:[['restaurant','cafe','park'][root]],sourceCategory:tags[root],
  sourcePage:1,businessStatus:closed?'CLOSED_PERMANENTLY':'OPERATIONAL'
})
const raw = [...rows.map(([key,root],i)=>candidate(key,root,0.001*i)),
  candidate('D',1,0.003),candidate('F',0,0.04),candidate('G',0,0,true)]
const {eligible,filtered} = service('candidate-filter')
  .filterCandidatesWithAudit(raw,center,3000,tags)
assert.deepEqual(eligible.map(c=>c.providerPlaceId),['A','B','C','D','E'])
assert.deepEqual(filtered.map(c=>c.reason),['OUTSIDE_RADIUS','CLOSED_PERMANENTLY'])
const planner = new (service('route-batch-planner').RouteBatchPlanner)(625)
assert.deepEqual(planner.plan(origins,eligible).map(b=>b.elementCount),[15])
const features = rows.flatMap(([key,j,rating0To5,userRatingCount,...eta]) =>
  members.map(({participantId,tags:preferences},i)=>score.score({
    participantId, canonicalCandidateKey:key, etaSeconds:eta[i], distanceMeters:1000,
    placeTags:[tags[j]], preferences, rating0To5, userRatingCount})))
console.log(rankingSeed,plan.jobs.map(j=>j.includedType))
const selected = service('rank-with-penalties').rankWithPenalties({
  features,
  candidates:eligible.map(c=>({...c,canonicalCandidateKey:c.providerPlaceId})),
  members:origins, budgets:new Map(), prices:new Map(), amenities:new Map(),
  expectedAttendeeCount:3, scheduledAt:new Date('2027-01-01T08:00:00Z'),
  evaluatedAt:new Date('2027-01-01T06:00:00Z'),
  ranker,strategy:'fair-pareto-v1',topK:3,seed:rankingSeed
})
assert.strictEqual(selected.ranking,selected.baseline)
assert.deepEqual(selected.ranking.map(r=>r.inclusionProbability),[1,.902,.708,.390,null])
const expected = {'min-sum':'DCBAE','min-max':'BDCAE','fair-pareto-v1':'DBACE'}
for(const strategy of ['min-sum','min-max','fair-pareto-v1']){
  const ranked=ranker.rank(features,strategy,3,rankingSeed)
  const order = ranked.map(x=>x.canonicalCandidateKey).join('')
  assert.equal(order,expected[strategy])
  console.log(strategy,order)
  if(strategy==='fair-pareto-v1') for(const x of ranked){
    const fs=features.filter(f=>f.canonicalCandidateKey===x.canonicalCandidateKey)
    const triple=k=>fs.map(f=>f[k].toFixed(4)).join(' / ')
    console.log(x.canonicalCandidateKey,triple('travelUtility'),triple('memberUtility'),
      Object.values(x.memberRanks).join('/'),x.avgEtaSeconds,x.maxEtaSeconds,x.etaRangeSeconds,
      x.groupUtility.toFixed(4),x.leastMiseryUtility.toFixed(4),x.paretoLevel,x.inclusionProbability)
  }
}
'@ | node -r ts-node/register/transpile-only -r tsconfig-paths/register
```
