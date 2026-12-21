# Recommendation dataset v2

Chạy từ thư mục gốc backend với Node.js theo `package.json`. Kế hoạch và phạm vi ở [đặc tả v2](../../docs/recommendation_dataset_v2_vi.md). Schema của kịch bản xuất ra ở [scenario.schema.json](scenario.schema.json). Nguồn fixture có kiểu dữ liệu và oracle ở [test/support/dataset-v2](../../test/support/dataset-v2).

## Benchmark mock

```powershell
npm run recommendation:dataset-v2 -- acceptance tmp/dataset-v2-acceptance --verify
npm run recommendation:dataset-v2 -- mock tmp/dataset-v2-mock --verify
npm run recommendation:dataset-v2 -- inspect tmp/dataset-v2-mock search-reuse-after-expansion:baseline google-places:a
```

Lô nghiệm thu có 15 kịch bản chạy được và một đặc tả E5. Toàn bộ benchmark có sáu đặc tả E5. Runner dùng create/get/replay use case với fixture và store bộ nhớ. Một số ca gọi adapter Google/Open-Meteo qua HTTP giả lập trong tiến trình. Ca khác thay thế ở application port. Kiểm thử HTTP/PostgreSQL/Redis của repo là phép đối chiếu bổ sung, vì store bộ nhớ không mô phỏng khóa giao dịch và rollback của PostgreSQL.

Các file xuất gồm manifest, kịch bản và fixture, trace, assertion, crosswalk, ma trận coverage, danh sách khoảng trống và các bảng JSONL theo stage. Kết quả xuất vào thư mục chỉ định từ CLI. Lệnh verify chạy lại mỗi kịch bản, chuẩn hóa UUID runtime theo thứ tự xuất hiện và so toàn bộ evidence. Ba phép thử phá oracle/trace chạy trên bản sao.

| Chỉ số | Đơn vị và cách đọc |
|---|---|
| Số thiết kế, execution, assertion | Đếm riêng. E5 mới có đặc tả. Số assertion đạt chỉ mô tả các quyết định có oracle đã liệt kê. |
| ETA, khoảng cách, thời tiết | Giây, mét và mm. Forecast probability là phần trăm. Khi thiếu forecast, dùng availability và warning đã quan sát. |
| Tuyến hoặc ma trận | Phần tử bằng số origin × số destination. Trace phân biệt gọi logic với attempt ở HTTP khi có adapter fixture. |
| Độ phủ nhánh | Đọc `coverage-matrix.csv` cùng `coverage-gaps.csv`. Cần driver của từng giai đoạn mới xác nhận được nhánh tương ứng. |

Ba ID tra cứu mẫu:

- `ranking-tie:baseline` và `google-places:a` cho top-1, full rank và top-K.
- `search-reuse-after-expansion:baseline` và `google-places:a` cho quyết định ngoài 2.000 m rồi xét lại ở 3.000 m.
- `run-late:baseline` và `google-places:a` cho lịch đổi trong lúc Routes đang chờ và kết quả đọc stale.

## Đối chứng offline

```powershell
npm run recommendation:dataset-v2 -- offline tmp/dataset-v2-offline
```

Đầu ra gồm input trước ranker, full rank cho ba thuật toán và báo cáo theo ba tầng, mỗi tầng 50 nhóm. ETA trung bình, ETA lớn nhất và utility nhỏ nhất lấy trên top-1 của từng ca, sau đó trung bình trong tầng. Tỷ lệ đổi top-1 lấy số ca đổi chia số ca đã so. Jaccard tính giao chia hợp của hai tập top-3 trong mỗi ca, sau đó lấy trung bình. Đợt này mọi tập đều có ba ứng viên. Pareto level bằng 1 cộng số ứng viên chi phối. Các kết quả mô tả phân bố mô phỏng. Bộ này không có lượt hiển thị hoặc nhãn phản hồi thật.

## Pilot thật

```powershell
npm run recommendation:dataset-v2 -- pilot tmp/dataset-v2-pilot-report tmp/dataset-v2-acceptance/mock-report.json
```

Để bắt đầu bằng hai ca thăm dò, thêm `--smoke`. Sau khi đọc báo cáo, chạy `--remaining` với thư mục đầu ra khác để chạy bốn ca tiếp theo. Hai lệnh dùng chung sổ hạn mức. [Kết quả pilot đã thực hiện](PILOT.md)

Truyền credential test qua `MEETUP_V2_PILOT_GOOGLE_KEY` từ nơi giữ secret của dự án. Sau khi kiểm project test, mức dùng tháng theo SKU, quota và cảnh báo ngân sách, đặt `MEETUP_V2_PILOT_BILLING_VERIFIED=yes`. Dùng `MEETUP_V2_PILOT_WEATHER_TERMS=non-commercial` khi pilot đủ điều kiện gọi endpoint miễn phí. Với gói thương mại, cần cấu hình endpoint/gói đã được duyệt trước.

Pilot dừng trước dispatch nếu vượt 60 request Places, 400 phần tử Routes, 60 request Weather hoặc mức duyệt 15 USD. Sổ dùng tích lũy cố định ở `tmp/recommendation-dataset-v2-pilot/usage.json`, gồm cả attempt lỗi hoặc retry. Report ghi `blocked` và lý do khi chưa đủ điều kiện. Report pilot giữ bộ đếm và dữ liệu tổng hợp; giữ nội dung provider theo điều kiện lưu trữ áp dụng.

## Đối chiếu với engine

- Hết ngân sách Routes được trả ra ở use case với mã `ROUTE_MATRIX_UNAVAILABLE`. Ca fixture kiểm mã công khai và nguyên nhân nội bộ `attempt_limit` hoặc `element_limit` trong accounting.
- Timestamp mưa theo giờ của Open-Meteo đánh dấu giờ kết thúc của khoảng tích lũy. Fixture theo giờ hẹn 00:30 gửi mẫu timestamp 01:00 theo cùng múi giờ và kiểm dự báo thực sự được dùng để lọc.
- Root culture tồn tại trong classifier nhưng migration catalog tạo tag culture ở trạng thái inactive. Benchmark chỉ dùng tập con các tag active đã đối chiếu với migrations.
- Regression HTTP thật có thể chạy bằng test sẵn có của repo trên PostgreSQL và Redis test đã migrate. Dùng `PREFERENCE_TEST_DATABASE_URL` và `PREFERENCE_TEST_REDIS_URL` để tách khỏi môi trường của ứng dụng.

```powershell
npm run test -- --runInBand recommendation-request-validator.spec.ts create-recommendation-run.use-case.spec.ts route-batch-planner.spec.ts
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts --testNamePattern 'gates a new run|keeps a late run stale|benchmarks three search policies|rechecks membership after vote|POST persists a completed run|same persisted viewer-aware|recover.*expired RUNNING|rolls back snapshots|validation error'
```
