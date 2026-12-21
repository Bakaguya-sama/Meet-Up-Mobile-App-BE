# Kế hoạch xây dựng dataset v2 cho recommendation engine Meet-Up

**Đích bàn giao** là một bộ benchmark có thể chạy lại từ sở thích thành viên đến kết quả hiển thị. Người đọc phải giải thích được vì sao một địa điểm đứng đầu, vì sao một địa điểm bị loại và vì sao một ca dừng trước khi gọi provider. Tài liệu này là đặc tả công việc. Các số lượng dưới đây là phân bổ đề xuất.

## 1. Chốt phạm vi và đơn vị đếm

**Quyết định đã chốt**. V2 có pilot provider thật sau khi lô mock đạt, với mức duyệt tối đa 15 USD cho Google Places và Routes. E5 giữ ở mức đặc tả kiểm thử trong đợt này, theo trạng thái hoãn trên roadmap.

- Mọi request tạo recommendation dùng `categoryMode: "group_preferences"`, có `filters` và bỏ trường `filters.categories`. Các ca đầu vào chưa sẵn sàng vẫn dùng contract này. Dùng ID mới và fixture tổng hợp, không cần chuyển 41 ca OSM.
- Một **scenario** có bối cảnh, bộ dữ liệu và một câu hỏi kiểm thử chính. Một **variant** thay đổi một yếu tố đã chỉ định, chẳng hạn weather policy. Một **execution** là một lần thực hiện variant. Một **family** gom các scenario có chung cấu trúc hoặc cùng xuất phát từ một fixture.
- Lấy khoảng 300 mục thiết kế làm mục tiêu; chốt số cuối theo độ phủ nhánh và khả năng thực thi. Gắn thêm nhánh phụ vào coverage. Một ca chạy ba policy vẫn chiếm một suất. Chỉ đổi tên, seed hoặc ID thì tái sử dụng scenario.
- Bàn giao ba đầu ra. Benchmark mock kiểm đúng/sai qua entry point tạo/đọc run. Bộ đối chứng offline so ba ranker trên cùng đầu vào trước ranking. Pilot thật kiểm adapter, tích hợp, độ trễ và mức dùng dịch vụ. Ghi rõ chế độ trên từng kết quả.
- Kiểm thử AI tạo giải thích nằm ngoài phạm vi v2. Giữ 6–8 ca regression contract cho chế độ category legacy trong test backend và đếm riêng. Rà test hiện có trước khi bổ sung ca legacy hợp lệ, thiếu categories, category lạ/trùng/vượt cap và group_preferences gửi kèm categories, kể cả mảng rỗng.
- Luồng chính dùng `fair-pareto-v1`. E5 là thí nghiệm đang hoãn trong roadmap. Ghi riêng trạng thái triển khai và kết quả thực thi. Các ca E5 chưa chạy vẫn xuất hiện trong mẫu số kế hoạch và được liệt kê khi công bố coverage.

## 2. Chuẩn bị dữ liệu và hợp đồng cho runner

| Đầu vào cần chuẩn bị | Nội dung bắt buộc | Kiểm tra trước khi chạy |
|---|---|---|
| Catalog và taxonomy | Phiên bản catalog, tag active, root, subtype, tổ hợp Google types, nguồn quan sát/tổng hợp | Đối chiếu tag với catalog backend. Lưu riêng tag nhập, type dự định query và primaryType/types thực trả. |
| Bối cảnh meetup | Thành viên, trạng thái tham gia, vị trí giả lập, mode, mức ưu tiên/avoid, sở thích hiệu lực, giờ hẹn, revision, collection cycle, preference round | Kiểm tra ai góp sở thích và ai cần tuyến. Thiếu dữ liệu có chủ đích phải khai báo trong ca. |
| Request và config | Top-K, bán kính, opening filter, policy tìm kiếm/weather/traffic, cap, budget, timeout, weights, seed, phiên bản các shadow | Ghi giá trị sau khi resolve theo môi trường. Đóng băng đồng hồ, dùng giờ có offset và timezone Asia/Ho_Chi_Minh. |
| Fixture Places | Response theo query, tâm, radius, vòng, page token; ID/tên/tọa độ giả; types, lịch mở, chất lượng, giá và trường bị thiếu | Script xác định khi nào trả trang tiếp, bản trùng, lỗi hoặc kết quả rỗng. Query ngoài kịch bản làm ca fail và in request ngoài dự kiến. |
| Fixture Routes | Origin/destination theo batch, mode, preference, index, duration/staticDuration tính bằng giây, khoảng cách, trạng thái từng phần tử, lỗi theo attempt | Ghép bằng index trong batch. Có response đảo thứ tự, thiếu phần tử, không có tuyến, batch đầu thành công rồi batch sau lỗi. |
| Fixture Weather | Forecast theo vị trí và giờ hẹn, xác suất %, lượng mưa mm, availability, lỗi/timeout; hỗ trợ forecast đơn và batch | Kiểm được tập địa điểm thực sự được hỏi, thời điểm hỏi và dữ liệu gắn vào từng ứng viên. |
| Oracle | Assertion viết trước khi chạy, nguồn kỳ vọng, stage, giá trị chính xác/khoảng dung sai, tập được phép, quan hệ giữa variants | Dùng phép tính tay, contract hoặc quan hệ đã định. Snapshot do engine xuất là kết quả quan sát. |

Snapshot Nearby HCMC có 1.000 bản ghi. Classifier đã gán root cho 707 bản ghi thuộc 11 nhóm. Có 293 bản ghi chưa xác định root; 21 outdoor, 35 indoor và 944 exposure chưa rõ trên toàn snapshot. Trong 707 bản ghi có root, 651 có exposure chưa rõ. Dùng các tổ hợp này để chọn fixture, bổ sung ca chủ đích cho movie (4 mẫu) và live_music (1 mẫu). Phân bố này mô tả snapshot Nearby đã thu; tỷ lệ ca v2 phục vụ độ phủ kiểm thử.

## 3. Phân bổ mục tiêu và quy tắc báo cáo số lượng

| Nhóm | Số ca | Phân bổ chi tiết đề xuất |
|---|---:|---|
| Bối cảnh và planner | 40 | 12 đồng thuận/xung đột/avoid/rỗng; 10 thành viên và sở thích hiệu lực; 10 cạnh tranh root/subtype, cap và thứ tự query; 8 điều kiện dừng như thiếu giờ hoặc vị trí. |
| Search và taxonomy | 50 | 12 medoid/average và bán kính; 10 phân trang, trùng và cap; 16 primary/secondary, subtype, root hiếm và mơ hồ; 12 nới vòng, ngoài bán kính, kết quả rỗng và lỗi Places. |
| Opening, chất lượng và weather | 55 | 15 giờ gọi/giờ hẹn, qua ngày và sát giờ đóng; 8 rating, số review, giá thiếu hoặc đơn vị chưa rõ; 20 policy × exposure × ngưỡng mưa; 12 thiếu forecast, timeout, ngoài khoảng dự báo và nới lọc. |
| Routes, traffic và E5 | 55 | 14 mode và routing preference; 12 batch, index và cache qua nhiều vòng; 14 lỗi cặp/lỗi batch, retry và fallback; 9 budget, ranh giới element limit; 6 đặc tả E5. |
| Utility, ranking và shadow | 60 | 14 T/P/Q và giá trị thiếu; 16 nhóm lệch khoảng cách, xung đột, Pareto và baseline; 12 hòa, tie epsilon, seed, effective K; 18 shadow chia đều cho budget, travel và suitability. |
| Vòng đời và hiển thị | 40 | 10 persist full rank và đọc top-K theo viewer; 10 idempotency/replay; 12 stale, thay đổi revision, kết quả về muộn, lỗi ghi/concurrency; 8 impression, vote, đổi vote và chốt gắn đúng run. |

Chọn dữ liệu theo biên có ý nghĩa: ít/nhiều thành viên, nhóm ở gần/xa, xe máy/ô tô/hỗn hợp, vừa đủ/thiếu K, cap − 1/cap/cap + 1, giờ cuối ngày. Mỗi dòng trong ma trận ghi điều kiện kích hoạt, fixture đáp ứng, sự kiện quan sát và assertion. Nhánh chưa nhìn thấy trong trace mang trạng thái chưa chứng minh.

| Số liệu | Cách tính | Ví dụ nếu giữ phân bổ hiện tại |
|---|---|---|
| Mục thiết kế | Scenario gốc, gồm đặc tả E5 | Khoảng 300, gồm 16 ca nghiệm thu và 6 đặc tả E5 |
| Ca baseline dự kiến | Mục thiết kế thuộc baseline | 294 nếu tổng giữ ở 300 và chỉ 6 ca E5 nằm ngoài baseline |
| Ca và số lượt đã chạy | Đếm scenario đã thực thi, variant và execution theo ba cột riêng | Báo số thực tế và trạng thái thiếu driver hoặc chưa chạy |
| Độ phủ nhánh | Nhánh có bằng chứng và assertion đạt / nhánh baseline bắt buộc đã kiểm kê | Báo kèm số nhánh chưa chạy, thiếu trace, lỗi mới và lỗi đã biết |

Bộ đối chứng offline 150 nhóm, regression contract legacy và lượt pilot có bộ đếm riêng. Khi pilot chạy lại scenario đã có, liên kết về ID gốc.

## 4. Quy định nghiệm thu theo từng bước engine

1. **Planner.** Từ sở thích cá nhân liệt kê thành viên hợp lệ, root được chọn, subtype cạnh tranh, thứ tự query và phần bị bỏ do cap. Ca không đủ điều kiện ghi mã dừng và số lần gọi từng provider bằng 0.
2. **Places.** Ghi mỗi lần xuất hiện của địa điểm trước dedup. Kiểm 4 trường hợp taxonomy gồm primary đã biết thắng secondary khác root, primary lạ nhưng secondary cùng root, secondary đa root, mọi type đều lạ. Phân biệt không có evidence với evidence mơ hồ. Kiểm tâm, bán kính, query, trang, lý do dừng vòng và số ứng viên duy nhất.
3. **Opening và chất lượng.** Cố định cả giờ gọi lẫn giờ hẹn. Với lịch qua nửa đêm ghi rõ ngày bắt đầu/kết thúc. Kiểm bằng chứng giờ mở, điều kiện giữ/loại, closing penalty thực truyền vào ranker, giá trị thay thế khi rating/giá thiếu. Có cặp cấu hình closing bật/tắt vì config dev và production khác nhau.
4. **Weather.** Dùng park, mall và địa điểm đã biết root nhưng exposure chưa rõ. OFF có 0 lần hỏi weather. WARN_ONLY kiểm forecast batch sau ranking cho outdoor thực hiển thị, đối chiếu cùng thứ hạng với OFF. FILTER_OUTDOOR kiểm danh sách đích thực gửi Routes. Với 2 mm mưa, xác suất 39/40/41% tạo severity 0,39/0,40/0,41. Park bị loại từ 40% khi còn mall. Thêm ca 5 mm và xác suất thấp để kích hoạt điều kiện lượng mưa. Nếu toàn bộ ứng viên bị lọc, kiểm khôi phục tập ứng viên, warning WEATHER_FILTER_RELAXED và effective policy WARN_ONLY. Tách provider vắng, timeout từng địa điểm, forecast thiếu hoặc ngoài khoảng.
5. **Routes.** Cặp hợp lệ có đúng người, đích, mode và ETA dùng để rank. Giữ cả request logic và attempt vật lý. Khi aware lỗi dẫn tới fallback, mọi tuyến dùng để rank trong tập đích hiện tại phải mang policy unaware, kể cả tuyến đã thành công ở batch trước. Cho ETA hai policy khác nhau để lộ việc trộn. Hết budget kiểm đường lỗi riêng. Phân biệt ROUTE_NOT_FOUND có mã với element vắng mặt. Qua vòng bán kính, kiểm tái sử dụng đích cùng khóa/tọa độ và tính lại khi tọa độ đổi.
6. **E5.** Viết đặc tả cho sáu ca và phác thảo dữ liệu hai lượt gồm ETA ban đầu, shortlist, giờ khởi hành suy từ giờ hẹn trừ ETA, bucket theo mode/time, ánh xạ index và ETA lượt hai. Ghi assertion dự kiến cho departureTime, thời điểm rơi vào quá khứ, phần tử dư, chi phí và fallback toàn lượt. Đánh dấu `experimental` và `not_run`. Đợt này triển khai và chạy benchmark trên luồng ETA hiện hành. Sáu đặc tả E5 nằm trong 300 mục kế hoạch và được loại khỏi mẫu số nghiệm thu baseline.
7. **Ranking.** Đóng băng toàn bộ tập ứng viên hợp lệ, feature theo người, penalty, K, config và seed. Chạy lại cả ba chiến lược. Với hai thành viên, A có ETA [5,25] phút và B có [16,16] phút, penalty bằng 0: min-sum chọn A (15 phút trung bình), min-max chọn B (16 phút tối đa). Kiểm thêm biến thể chỉ đổi penalty. Với fair-pareto lưu hạng theo người, số ứng viên chi phối, xác suất top-K và tie-break. Trong code hiện hành paretoLevel bằng 1 cộng số ứng viên chi phối. Với mỗi shadow, kiểm được cả delta giả định và top-K chính thực hiển thị.
8. **Run và phản hồi.** Đối chiếu full rank đã ghi với top-K API trả theo viewer. Gửi lại cùng key/cùng payload, kiểm số run và provider attempt phát sinh. Kiểm replay từ snapshot riêng với retry HTTP. Đổi giờ sau khi bắt đầu run, mô phỏng kết quả cũ về muộn, kiểm revision/freshness và run hiển thị. Lỗi ghi giữa chừng phải kiểm trạng thái sau retry. Liên kết impression, vote và chốt với run/candidate đúng. Chỉ coi ứng viên đã hiển thị là có cơ hội nhận phản hồi.

**Nhóm lớn và giới hạn Routes.** Thêm fixture 11, 20 và 26 người, có ca cùng mode và hỗn hợp. Ví dụ 26 người cùng mode × 25 địa điểm tạo 650 cặp. Chạy mock để kiểm chia batch theo giới hạn 625 của luồng hiện hành, kiểm từng cặp xuất hiện đúng một lần trong kế hoạch và ETA ghép đúng người–đích. Thử sát giới hạn và tách riêng lần gọi lại. Với Google, `TRANSIT` và `TRAFFIC_AWARE_OPTIMAL` có giới hạn 100 phần tử mỗi request. Ca 650 cặp chỉ dành cho mock trong phạm vi pilot này.

## 5. Bộ file bàn giao và khóa truy vết

| File hoặc bảng | Một dòng đại diện cho | Nội dung dùng khi điều tra |
|---|---|---|
| scenarios-v2.json và schema | Scenario cùng variants | ID, family, mục tiêu, điều kiện đầu, request, tham chiếu fixture/config, assertion và nguồn oracle. |
| taxonomy-crosswalk.csv | Một tổ hợp sở thích/query/response được kiểm | Tag active, planned type, primaryType/types, root/tags/exposure kỳ vọng, nguồn, lý do chưa phân loại. |
| coverage-matrix.csv | Một assertion cho một nhánh và variant | Nhóm chính, stage, điều kiện kích hoạt, evidence cần thấy, bắt buộc/thí nghiệm và split. |
| fixtures/, manifest và từ điển chỉ số | Fixture, bản phát hành và định nghĩa đo | Phiên bản, commit, checksum, seed, clock, config, đơn vị, chiều tốt/xấu, công thức, mẫu số và xử lý thiếu. |
| stage_events.jsonl | Sự kiện theo thứ tự, gồm mở và kết thúc execution | execution_id, run_id nếu đã tạo, stage, sequence, thời điểm, policy yêu cầu/thực tế, outcome, reason. Đây là nguồn quan sát của runner. |
| provider_attempts | Một lần gọi thực | Provider, logical_call_id, attempt, query/page/radius hoặc batch, mode/policy, status, latency, elements. |
| candidate_decisions, route_elements | Quyết định theo stage và từng cặp trong attempt | ID quan sát, canonical key, vòng, lý do giữ/loại/khôi phục; participant, batch/index, ETA, lỗi và cờ dùng để rank. |
| member_features, rankings, shadow_results | Người × ứng viên hoặc chiến lược × ứng viên | T/P/Q, utility gốc/dùng rank, penalty, thứ hạng cá nhân, chỉ số nhóm, rank cuối và thay đổi shadow. |
| assertions, báo cáo đối chứng | Kỳ vọng so với thực tế và kết quả tổng hợp | expected/actual, pass/fail, tham chiếu evidence, ca thiếu trace, sai lệch theo nhóm/family. |

Mọi bảng kết quả nối qua execution_id tới scenario_id, variant_id, family_id và manifest. Dùng candidate key xuyên các stage, participant ID giả cho từng cặp. run_id có thể rỗng trước khi persist. Với ứng viên xuất hiện ở nhiều trang, giữ occurrence ID và liên kết về canonical key. Tách trường experimental của thiết kế khỏi trạng thái chạy passed/failed/not_run để một thí nghiệm chạy lỗi vẫn xuất hiện trong thống kê.

Runner ghi sự kiện tại điểm quyết định của engine và tại biên adapter. Sinh các bảng kết quả từ JSONL bằng script theo nhu cầu. Oracle và manifest được khai báo độc lập trước khi chạy. Bộ xuất tối thiểu của lô 16 ca gồm trace JSONL, lệnh tra theo execution + địa điểm, kết quả assertion và báo cáo độ phủ cơ bản.

## 6. Chỉ số và phương pháp so sánh

| Câu hỏi | Cách đo |
|---|---|
| Benchmark đã đi qua nhánh nào? | Số nhánh bắt buộc có event và assertion đạt / tổng nhánh bắt buộc đã định. Báo thêm fail, chưa chạy, thiếu evidence, cùng số scenario/variant/execution riêng biệt. |
| Mất ứng viên ở đâu? | Đếm số lần xuất hiện, số ID duy nhất, số còn sau mỗi filter, số đủ tuyến, full rank và số thực hiển thị. Giải thích chênh lệch theo reason. |
| Weather tiết kiệm bao nhiêu tuyến? | Lấy tổng elements thực gửi ở OFF trừ FILTER trên cùng fixture. Báo thêm retry, nới lọc và cache. |
| Traffic thay đổi gì? | Chênh ETA theo cùng cặp và chênh top-K. Báo tỷ lệ fallback theo số lượt yêu cầu aware, số batch, attempt và element. |
| Ranker đánh đổi gì cho nhóm? | Với top-1 mỗi chiến lược, tính ETA trung bình, ETA lớn nhất, utility nhỏ nhất trong nhóm. So cặp theo scenario; ghi tỷ lệ đổi top-1 và Jaccard top-K. Tập rỗng hai phía ghi N/A. |
| Có bằng chứng từ người dùng không? | Tính HitRate/NDCG trên tập có impression và nhãn đủ điều kiện theo evaluator hiện hữu. Báo số nhóm bị loại khỏi mẫu số. Feedback giả chỉ kiểm được phép nối và công thức. |
| Pilot tích hợp hoạt động ra sao? | Độ phủ trường, lỗi/timeout, p50/p95 độ trễ kèm số quan sát, request, elements và đơn vị tính phí. Tách chi phí ước tính khỏi chi phí đối soát thực. |

### Bộ đối chứng ranker offline

- Sinh 150 nhóm có seed cố định, khởi đầu với ba tầng, mỗi tầng 50 nhóm. Tầng 1 có ETA tương đối cân bằng. Tầng 2 có một thành viên ở xa. Tầng 3 có sở thích xung đột. Lưu quy tắc phân tầng, phiên bản generator và checksum. Rà generator v1 để tái sử dụng logic phù hợp.
- Xuất một snapshot đầy đủ trước ranking cho mỗi nhóm. Chạy `fair-pareto-v1`, `min-sum` và `min-max` offline trên cùng ứng viên, feature, penalty và K. Ấn định seed trước khi thử. Kiểm lại bằng oracle tính tay từ lô nghiệm thu. Báo theo từng tầng và ghi rõ cách tổng hợp; kết quả mô tả phân bố mô phỏng.
- Chạy toàn bộ ca kiểm thử đúng/sai ở mỗi kỳ nghiệm thu. Nếu có vòng tinh chỉnh tham số như trọng số utility hoặc phá hòa, khóa holdout offline theo họ kịch bản trước khi tinh chỉnh. Báo config, tham số đã chỉnh và kết quả trên tập giữ lại. Nếu dùng holdout để sửa tiếp, ghi nhận việc đã dùng và chuẩn bị tập độc lập mới.

## 7. Trình tự thực hiện và điều kiện hoàn tất

| Mốc | Công việc | Đầu ra để chuyển bước |
|---|---|---|
| 1. Kiểm kê | Đối chiếu contract, config, taxonomy, adapter, evaluator và test đang có. Lập danh sách evidence lấy được và phần cần instrument trong runner. | Bản đồ stage → assertion → nguồn evidence, đánh dấu rõ E5 và phần chỉ có ở pilot. |
| 2. Khóa thiết kế | Chốt schema, định danh, đơn vị, danh mục nhánh, mục tiêu khoảng 300 mục và quy tắc seed/checksum/oracle. | Manifest và validator phát hiện ID trùng, fixture thiếu, tag không hợp lệ và nhánh chưa có ca. |
| 3. Làm runner tối thiểu | Dựng provider fixture, seed bối cảnh, chạy qua create/read, ghi trace, xuất snapshot trước ranker và kiểm assertion. | Một ca thành công truy được từ sở thích tới top-1; một ca dừng sớm có trace và 0 provider call. |
| 4. Nghiệm thu lô nhỏ | Dùng 16 mục trong ma trận cuối cùng: 2 planner/dừng sớm, 2 taxonomy/search, 1 opening qua đêm, 3 weather, 3 Routes, 2 ranking/shadow, 2 replay/stale và 1 đặc tả E5. | Cố ý sửa expected ETA, sửa expected quyết định lọc và xóa sự kiện vòng 1 của địa điểm vẫn có top-K đúng. Runner phải báo đúng lỗi trong cả ba lần. E5 ghi đúng trạng thái. Đo công sức làm driver/fixture/oracle để ước lượng phần còn lại. |
| 5. Mở rộng | Ưu tiên nới bán kính, fallback toàn ma trận, nhóm lớn, lỗi ghi/stale và regression contract. Bổ sung ca theo lỗ hổng coverage trước khi mở rộng các biến thể tương tự. | Mỗi ca có mục tiêu, oracle, fixture và liên kết coverage. Báo số cuối và các nhánh chưa chứng minh được. |
| 6. Chạy đối chứng | Chạy ba ranker trên một snapshot chung cho mỗi nhóm mô phỏng theo mục 6. | Báo cáo offline theo tầng, chỉ số và mẫu số, manifest seed và checksum. |
| 7. Chạy pilot thật | Sau khi lô nghiệm thu mock đạt, chạy tập con chủ đích với Places Text Search, Google Routes và Open-Meteo theo mục 9. Có thể thực hiện song song với phần mở rộng mock khi hạn mức đã chốt. | Trace, báo cáo tích hợp, số request/element và chi phí hoặc số liệu ước tính. |
| 8. Phát hành | Đóng phiên bản dataset mock, runner, config và oracle. Bàn giao lệnh tái lập, báo cáo coverage, lỗi và ca chưa chạy. Bàn giao báo cáo offline và pilot riêng theo tiến độ. | Phát hành mock khi harness và oracle đã được kiểm chứng, trace đầy đủ trên ca nghiệm thu và kết quả tái lập được. Cổng đánh giá engine đạt baseline yêu cầu mọi nhánh bắt buộc có bằng chứng và assertion đạt. |

Khi rerun, so output nghiệp vụ sau khi loại các trường biến thiên đã khai báo như execution_id và latency. Khi thay taxonomy, policy hoặc oracle, tăng version và ghi ảnh hưởng lên ca cũ. Nếu holdout làm lộ lỗi rồi được dùng để sửa engine, ghi nhận việc đã sử dụng tập này và chuẩn bị family giữ lại mới cho lần đánh giá độc lập tiếp theo.

## 8. Phạm vi bảo đảm và truy vết từng địa điểm

### Độ phủ có thể chứng minh

300 là số kịch bản dự kiến. Chỉ có thể cam kết tái hiện các hành vi đã liệt kê cho commit, cấu hình và phạm vi được khóa trong manifest. Dữ liệu live thay đổi, tổ hợp đầu vào chưa biết và sự cố ngoài fixture có thể sinh thêm tình huống.

- Kiểm kê từng nhánh ở cấp use case, filter, adapter và persistence. Mỗi dòng ghi điểm quyết định trong code, các kết quả có thể xảy ra, điều kiện kích hoạt, kịch bản và variant, assertion, bằng chứng thực thi và trạng thái. Ghi rõ nhánh ngoài phạm vi và lý do, gồm E5 đang hoãn. Duyệt lại danh mục khi code hoặc config đổi.
- Bắt buộc kiểm biên dưới/đúng/trên ngưỡng, dữ liệu thiếu/malformed, retry, fallback, race theo thứ tự có kiểm soát và giao nhau có rủi ro như nới bán kính × cache tuyến × traffic fallback. Dùng coverage code theo nhánh để tìm khoảng trống. Một nhánh chỉ được xác nhận khi assertion kiểm đúng quyết định và kết quả phía sau.
- Ghi lỗi engine đã xác nhận dưới trạng thái `known_failure` cùng mã theo dõi, phạm vi ảnh hưởng, actual/expected và evidence. Assertion vẫn báo sai và nhánh vẫn chưa đạt baseline. Benchmark mock có thể phát hành cùng danh sách lỗi này. Khi phát hiện thiếu ca, thêm variant hoặc scenario và cập nhật manifest theo số lượng thực tế.

### Trace bắt buộc của runner

Use case hiện gom số đo và ghi snapshot ứng viên theo kết quả của vòng được chọn khi run thành công. Snapshot giúp xem kết quả xếp hạng và một số lý do loại. Trace của benchmark cần ghi thêm mọi lần xuất hiện, các quyết định ở vòng trước, các attempt thất bại và cả execution kết thúc trước khi lưu run. Thu trace tại nơi engine thực hiện quyết định hoặc tại biên adapter cho request/response thực nhận. Các event cho candidate phải có `execution_id`, thứ tự, stage, vòng, `occurrence_id` nếu có và canonical key khi đã xác định.

| Điểm truy vết | Bằng chứng tối thiểu |
|---|---|
| Lập kế hoạch và chọn tâm | Thành viên có vị trí hợp lệ, tọa độ fixture của từng người, chính sách tìm, tâm tính được, bán kính ban đầu và danh sách bán kính dự kiến. Với average-adaptive, tính tâm từ tọa độ hợp lệ rồi nới bán kính theo cấu hình. |
| Gọi Places | Root/subtype kích hoạt query, query và trang thực gọi, tâm và bán kính thực gửi, các occurrence trả về. Khi một fixture place vắng mặt, chỉ kết luận từ request và response đã quan sát hoặc nhánh query bị bỏ. |
| Chuẩn hóa, gộp và lọc | PrimaryType/types, root, tags, exposure, occurrence nào gộp vào khóa nào. Ghi khoảng cách so với tâm, bán kính hiện tại, phép so sánh và kết quả. Với từng filter ghi bằng chứng, trạng thái giữ/loại/bỏ qua, reason và trạng thái ở vòng kế tiếp nếu được xét lại. |
| Tính tuyến | Danh sách đích thực gửi, mode, policy, batch, attempt, cặp thành viên–địa điểm, duration/staticDuration hoặc lỗi, nguồn cache hay gọi mới. Chỉ rõ ETA cuối được dùng hoặc cặp nào khiến địa điểm không đủ tuyến. |
| Utility và rank | Các thành phần T/P/Q theo người, giá trị thay thế khi dữ liệu thiếu, trọng số, penalty, utility thực dùng, hạng/Pareto/xác suất nếu có và hạng cuối. Ghi K và seed. |
| Persist và hiển thị | Candidate ID lúc lưu nếu có, kết quả đọc theo viewer, lý do nằm ngoài top-K hoặc run đã stale. Với lỗi, giữ trace đến điểm dừng và gắn run_id nếu đã có. |

**Ca nghiệm thu truy vết qua hai vòng.** Đặt bán kính đầu 2.000 m, bán kính kế tiếp 3.000 m, theo cấu hình cho phép nới 1.000 m. Places trả A cách tâm khoảng 2.300 m ngay vòng đầu. Đặt fixture để vòng đầu không có ứng viên đủ tuyến. Khi nới, engine phải xét lại A từ dữ liệu đã thu. Trace của A cần cho thấy: tọa độ nhóm → tâm trung bình → query/trang trả A → khoảng cách ngoài 2.000 m → đủ điều kiện khoảng cách tại 3.000 m → lọc mở cửa/thời tiết → ETA của từng người → utility → hạng → nằm trong hoặc ngoài top-K. Nếu A đủ tuyến sau khi xét lại, kiểm engine có thể kết thúc vòng mà không cần gọi Places lần nữa. Ca đối chứng giữ nguyên A nhưng trả lỗi không có tuyến cho một thành viên và kiểm lý do A không vào ranking.

**Kiểm tính đầy đủ của trace.** Từ một lệnh tra cứu theo execution và ID địa điểm, dựng được toàn bộ lịch sử trên từ dữ liệu xuất. Mọi occurrence Places phải nối được với canonical key hoặc một lý do loại trước khi tạo key. Mọi địa điểm được Routes hoặc ranker xử lý phải nối về nguồn Places. Mỗi địa điểm kết thúc với hạng/hiển thị, lý do loại, hoặc bước cuối đã tới và lý do cả execution dừng. Cho lô nghiệm thu fail nếu một mắt xích bắt buộc bị thiếu, kể cả khi top-K đúng.

## 9. Pilot provider thật

**Mục tiêu chi thực tế là 0 USD** nếu tài khoản thanh toán còn đủ lượng miễn phí tháng ở từng SKU. Hạn mức đợt đầu dưới đây tính cho toàn bộ pilot, gồm cả hai ca thăm dò, phân trang, retry và fallback.

| Provider | Hạn mức đợt đầu | Ước tính trước thuế nếu hết lượt miễn phí |
|---|---:|---:|
| Google Places Text Search | 60 request | 2,40 USD nếu toàn bộ request dùng Enterprise + Atmosphere, với giá 40 USD/1.000 request. |
| Google Compute Route Matrix | 400 phần tử | 6,00 USD nếu toàn bộ phần tử dùng Enterprise, với giá 15 USD/1.000 phần tử. |
| Open-Meteo | 60 request | 0 USD nếu đủ điều kiện phi thương mại. Nếu cần mua gói thương mại riêng, dự toán thuê bao trước khi chạy và tính riêng khỏi mức duyệt Google. |
| **Tổng Google** | | **8,40 USD** theo giả định trên. Mức duyệt **15 USD** dành cả phần dự phòng cho thuế, tỷ giá và lượt bổ sung có mục đích. |

1. **Chọn tập con.** Chạy hai ca thăm dò ở HCMC với dữ liệu thành viên giả lập, gồm một ca đi trọn luồng và một ca nhóm hỗn hợp có địa điểm outdoor. Dùng số request và phần tử đã quan sát để mở rộng lên khoảng 6–8 kịch bản gốc tổng cộng nếu còn trong hạn mức. Ưu tiên nhóm nhiều root/subtype, nới bán kính, park/mall và giờ hẹn có forecast. Ghi scenario, variant và mục đích mỗi lượt. Lỗi, ngưỡng mưa và fallback theo kịch bản vẫn được nghiệm thu bằng mock.
2. **Kiểm hạn mức trước mỗi attempt.** Kiểm mức dùng tháng theo SKU trên tài khoản thanh toán, kể cả từ các script khác. Đặt thêm quota API phù hợp cho project pilot ở mức cấu hình được và cảnh báo ngân sách Google Cloud. Runner ghi hạn mức và mức dùng tích lũy trong manifest pilot. Trước mỗi lần gửi, trừ một request Places/Open-Meteo hoặc số phần tử Routes bằng `origins × destinations` của batch. Áp dụng cả với retry và fallback. Dừng khi lần gọi kế tiếp vượt hạn mức đợt đầu hoặc khiến chi phí ước tính vượt mức duyệt. Báo ca chưa chạy vì hạn mức. Chỉ phân bổ phần dự phòng khi có mục đích cụ thể và đã cập nhật hạn mức trong manifest.
3. **Chạy và ghi evidence.** Giữ field mask baseline của adapter, gồm rating và số review. Chỉ lấy các trường nâng lên Enterprise + Atmosphere như `goodForGroups`, `reservable` và `parkingOptions` trong ca cần đánh giá suitability. Ghi thời điểm, config, field mask, tâm/bán kính, số request, lỗi, fallback và policy thực tế. Chỉ chạy cặp TRAFFIC_AWARE/TRAFFIC_UNAWARE ở ca cần đo chênh ETA, dùng cùng tập đích với mode được provider hỗ trợ. Ghi rõ trường hợp không chạy được theo mode. Với weather, đối chiếu khả năng lấy forecast tại giờ hẹn và quyết định engine. Xử lý dữ liệu lưu hoặc chia sẻ theo điều kiện của từng provider.
4. **Bàn giao báo cáo.** Báo độ phủ trường, độ trễ, số request/element, lần dừng vì hạn mức, chi phí thực nếu có và ước tính riêng. Xuất số liệu tổng hợp và ví dụ trace dùng ID giả theo execution. Kiểm điều kiện lưu giữ trước khi lưu payload hoặc giá trị dẫn xuất từ provider, kể cả hash. Với traffic, ghi mode, thời điểm và ETA theo cặp đã quan sát. Để đo sai số ETA cần thời gian chuyến đi thật. Với weather, báo chuỗi mẫu số: ứng viên duy nhất → outdoor theo taxonomy → có forecast → vượt ngưỡng → bị loại sau khi xét nới lọc → chênh số phần tử Routes thực gửi ở các lượt so sánh tương ứng. Báo riêng nếu tập ứng viên live thay đổi giữa hai lượt. Tỷ lệ exposure chưa rõ trong snapshot Nearby dùng làm bối cảnh; đo độ phủ và tác động trên tập Text Search của pilot.

## Điểm đối chiếu trong repo

- [Request group_preferences](../src/bounded-contexts/recommendations/application/services/recommendation-request-validator.ts) · [Taxonomy](../src/bounded-contexts/recommendations/application/services/group-taxonomy.ts) · [Cấu hình theo môi trường](../src/bounded-contexts/recommendations/application/recommendation-config.ts)
- [Weather trước Routes](../src/bounded-contexts/recommendations/application/services/weather-policy.ts) · [Forecast cho địa điểm hiển thị](../src/bounded-contexts/recommendations/application/services/displayed-place-weather.ts) · [Routes và fallback](../src/bounded-contexts/recommendations/application/services/route-matrix.service.ts)
- [Ba chiến lược ranking](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts) · [Evaluator và nhãn phản hồi](recommendation_offline_evaluation.md) · [Roadmap E5](13_implementation_plan.md)
- [Tính tâm và các mức bán kính](../src/bounded-contexts/recommendations/domain/group-search-center.ts) · [Vòng tìm kiếm và ghi kết quả](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts)
- [Google Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search) · [Compute Route Matrix](https://developers.google.com/maps/documentation/routes/compute_route_matrix) · [Chính sách dữ liệu Places](https://developers.google.com/maps/documentation/places/web-service/policies)
- [Bảng giá Google Maps Platform](https://developers.google.com/maps/billing-and-pricing/pricing) · [Cách tính phí Routes](https://developers.google.com/maps/documentation/routes/usage-and-billing) · [Điều khoản Open-Meteo](https://open-meteo.com/en/terms)
- [Giới hạn phần tử Route Matrix](https://developers.google.com/maps/documentation/routes/compute_route_matrix#request-limits) · [Cảnh báo ngân sách Google Cloud](https://docs.cloud.google.com/billing/docs/interactive-tutorials)
