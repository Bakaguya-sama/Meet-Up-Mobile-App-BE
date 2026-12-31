# MeetUp · Từ vị trí của nhóm đến danh sách địa điểm

Đọc từ trên xuống theo đường liền. Đường nét đứt biểu diễn yêu cầu riêng hoặc phép đo đối chứng. Mỗi cột trong bảng tuyến là một địa điểm. Mỗi ô là một cặp thành viên và địa điểm. [Báo cáo và ví dụ tính tay](12_meetup_group_recommendation_engine.md#s13).

```mermaid
flowchart TD
  subgraph context["1 · Chuẩn bị yêu cầu"]
    A[Meetup dùng gợi ý lưu loại địa điểm và bán kính] -.-> FAST[Tìm nhanh theo loại và tâm trung bình]
    FAST --> QUICK[Trả ứng viên tìm nhanh]
    A --> FE[FE lấy bán kính meetup, giới hạn 100 đến 50.000 m]
    FE --> POST[Gửi số kết quả K, danh mục hoặc chế độ nhóm, giờ mở và thời tiết]
    POST --> VALID{Yêu cầu, quyền và vòng hợp lệ?}
    VALID -->|Không| ERR[Trả lỗi theo nguyên nhân]
    VALID -->|Có| PREP[Chuẩn bị vị trí và kiểm tra lại dưới khóa]
    PREP --> SAME{Đã có khóa yêu cầu?}
    SAME -->|Có| CHECK{Đúng chủ thể và nội dung?}
    CHECK -->|Không| ERR
    CHECK -->|Có| OLD[Đọc trạng thái và dữ liệu đã lưu]
    SAME -->|Chưa| OK{Lịch, phiên bản, thành viên và ít nhất hai vị trí hợp lệ?}
    OK -->|Không| ERR
    OK -->|Có| RUN[Chụp sở thích, phương tiện, ngân sách, hạn đi và giữ lượt]
  end
  subgraph search["2 · Xác định tâm và tìm địa điểm"]
    RUN --> CENTER{Chính sách tâm}
    CENTER -->|medoid-fixed| MD[Thử từng vị trí, chọn tổng khoảng cách Haversine nhỏ nhất]
    CENTER -->|Hai chế độ average| AVG[Tính trung bình vĩ độ và kinh độ ]
    MD --> CT[Tính khoảng cách xa nhất đến tâm để thống kê]
    AVG --> CT
    CT --> CAT{Chọn danh mục thế nào?}
    CAT -->|Nhóm| PREF[Đếm high và normal, xét tối đa ba nhóm]
    CAT -->|Chỉ định| EX[Ánh xạ danh mục yêu cầu]
    EX --> PLAN[Lập truy vấn, bán kính ban đầu và ngân sách bốn trang]
    PREF --> PLAN
    PLAN --> PLACES[Places tìm quanh tâm, gửi openNow nếu cần, hỏi lịch và tiện ích theo điều kiện]
    PLACES -->|Có phản hồi| RAW[Tích lũy dữ liệu, giá và tiện ích]
    PLACES -->|Hết khả năng thử lại| FAIL[Ghi nhận lượt thất bại và trả lỗi]
  end
  subgraph filter["3 · Sàng lọc theo thứ tự"]
    RAW --> MERGE[Bỏ dữ liệu lỗi, gộp theo nhà cung cấp và ID, xác định nhóm và tag]
    MERGE --> LOCAL[Loại lần lượt nơi đóng vĩnh viễn, ngoài bán kính, sai danh mục]
    LOCAL --> HOURS{Kiểm theo giờ hẹn?}
    HOURS -->|Có| OPEN[Đổi giờ địa phương, loại nơi xác nhận đóng, giữ và cảnh báo khi thiếu lịch]
    OPEN --> LIMIT[Áp giới hạn ứng viên và tính bằng chứng sắp đóng]
    HOURS -->|Không| LIMIT
    LIMIT --> WEATHER{Yêu cầu lọc ngoài trời?}
    WEATHER -->|Có| FORECAST[Dự báo tại nơi ngoài trời vào giờ hẹn, giữ nơi thiếu dữ liệu]
    FORECAST --> RAIN["Loại nếu điểm mưa ≥ 0,4 hoặc lượng mưa ≥ 5 mm"]
    RAIN --> RELAX{Loại hết tập có dữ liệu sau khi lọc mưa?}
    RELAX -->|Có| RESTORE[Khôi phục tập trước lọc mưa và ghi cảnh báo]
    RELAX -->|Không| LEFT
    RESTORE --> LEFT
    WEATHER -->|Không| LEFT{Còn nơi để tính tuyến?}
  end
  subgraph route["4 · Kiểm tra tuyến và mở rộng vùng tìm"]
    LEFT -->|Có| MODE[Nhóm điểm đi theo ô tô hoặc xe máy, chia lô tối đa 625 cặp]
    MODE --> ROUTES[Tra tuyến chưa có, ghép từng phản hồi vào đúng ô]
    ROUTES -->|Lỗi đủ điều kiện| RETRY[Thử lại theo ngân sách hoặc hạ chế độ giao thông và tính lại]
    RETRY -->|Còn lượt| ROUTES
    RETRY -->|Thất bại| FAIL
    ROUTES -->|Lỗi không phục hồi| FAIL
    ROUTES -->|Có kết quả| FULL[Giữ cột có tuyến cho mọi thành viên có vị trí]
    FULL --> ANY{Có ít nhất một cột đủ tuyến?}
    ANY -->|Không| MORE
    LEFT -->|Không| MORE{Vừa xét lại dữ liệu cũ và còn trang?}
    MORE -->|Có| PLACES
    MORE -->|Không| EXPAND{Tìm thích nghi và còn mức?}
    EXPAND -->|Có| NEXT[Tăng 1 km, tối đa hai lần, trần 50 km, giữ nguyên tâm]
    NEXT --> MERGE
    EXPAND -->|Không| EMPTY[Phân biệt hết ứng viên và thiếu tuyến]
    EMPTY --> FAIL
    ANY -->|Có| K["k = min giữa K và số cột đủ tuyến, cảnh báo nếu thiếu"]
  end
  subgraph score["5 · Tính điểm cho từng cặp người và địa điểm"]
    K --> T["T = exp của âm ETA giây chia 1.200"]
    K --> P["P từ tag khớp, high 1, normal 0,6, avoid 0,1, thiếu 0,6"]
    K --> Q["Q = số sao chia 5 nhân hệ số log số đánh giá, thiếu 0,6"]
    T --> U["U = 0,6 T + 0,3 P + 0,1 Q"]
    P --> U
    Q --> U
    U --> CLOSE[Trừ khoản sắp đóng nếu đủ điều kiện, chặn điểm trong khoảng 0 đến 1]
    CLOSE --> BASE[Giữ ma trận điểm cơ sở]
    CLOSE --> PERSONAL[Tính vượt hạn đi và vượt ngân sách đã xác minh cho từng người]
    PERSONAL --> SHARED[Xét độ phù hợp nhóm và ánh sáng ngoài trời cho cả nhóm]
    SHARED --> PARK[Xét đỗ xe cho người đi ô tô nếu đủ bằng chứng]
    PARK --> ADJ[Trừ tổng năm khoản, chặn dưới ở 0]
  end
  subgraph ranking["6 · Fair Pareto cho mỗi ma trận cần xếp"]
    BASE --> RANK[Xếp hạng cá nhân sau làm tròn theo bước một phần triệu]
    ADJ -->|Chỉ xếp thêm nếu điểm đổi| RANK
    RANK --> METRIC[Tính điểm trung bình, điểm thấp nhất và thống kê ETA]
    METRIC --> DOM[So từng cặp hạng, mức bằng 1 cộng số nơi lấn át]
    DOM --> POOL[Lấy trọn các mức từ thấp đến cao đến khi có ít nhất k nơi]
    POOL --> SAMPLE[Sinh trọng số thành viên từ seed và chuẩn hóa tổng bằng 1]
    SAMPLE --> WEIGHT[Tính tổng hạng có trọng số, sắp tăng và phá hòa theo khóa]
    WEIGHT --> COUNT[Cộng một lượt cho k nơi đầu]
    COUNT --> DONE{Đủ 1.000 lượt?}
    DONE -->|Chưa| SAMPLE
    DONE -->|Đủ| PROB[Chia số lượt được chọn cho 1.000, sắp tần suất giảm dần]
    PROB --> TIE[Hòa thì ưu tiên điểm thấp nhất cao, điểm trung bình cao, ETA lớn nhất thấp, rồi khóa]
    TIE --> TAIL[Nối phần ngoài tập theo mức và quy tắc phá hòa]
  end
  subgraph output["7 · Chọn bảng hạng, lưu và trả kết quả"]
    TAIL --> CHANGE{Có thứ tự điều chỉnh và đổi hạng nhất?}
    CHANGE -->|Có| GUARD{Tăng số người vượt hạn, tổng giây vượt, ETA lớn nhất quá 120 giây hoặc giảm điểm thấp nhất quá 0,03?}
    GUARD -->|Có| REVERT[Dùng toàn bộ thứ tự cơ sở]
    GUARD -->|Không| ACCEPT[Dùng thứ tự điều chỉnh]
    CHANGE -->|Không| KEEP[Ưu tiên thứ tự điều chỉnh nếu có, còn lại dùng cơ sở]
    KEEP --> TOP[Chọn k kết quả hiển thị]
    ACCEPT --> TOP
    REVERT --> TOP
    TOP -.-> OBS[Đo đối chứng theo cấu hình]
    TOP --> WARN{Yêu cầu ban đầu là WARN_ONLY?}
    WARN -->|Có| DISPLAY[Lấy dự báo nơi ngoài trời trong Top-k, bổ sung cảnh báo]
    DISPLAY --> SAVE[Kiểm tra quyền hoàn tất, lưu điểm, kết quả, lý do và cảnh báo]
    WARN -->|Không| SAVE
    SAVE -->|Lỗi| FAIL
    SAVE -->|Thành công| VIEW[Trả dữ liệu theo người xem]
    VIEW -.-> AI[GET giải thích từ dữ kiện đã lưu, cache, Gemini hoặc câu dự phòng]
    VIEW -.-> VOTE[Ghi nhận hiển thị, bình chọn và chốt địa điểm]
  end
```

**Cách đọc nhánh xếp hạng.** Một lượt luôn có bảng cơ sở. Khi điểm đổi, cả hai bảng được xếp với cùng k và seed. Điều kiện bảo vệ so mức **tăng** của ETA lớn nhất với 120 giây và mức **giảm** của điểm thấp nhất với 0,03 trên thang cơ sở. Hai tiêu chí vượt hạn được kiểm tra riêng, mỗi tiêu chí chỉ cần tăng là đủ để quay lại thứ tự cũ.

**Đối chiếu mã nguồn.** [Điều phối](../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case.ts) · [Điều chỉnh và bảo vệ hạng nhất](../src/bounded-contexts/recommendations/application/services/rank-with-penalties.ts) · [Xếp hạng và mô phỏng](../src/bounded-contexts/recommendations/application/services/group-ranker.service.ts). Min-Sum và Min-Max là hai phương pháp đối chứng được trình bày trong [mục 12](12_meetup_group_recommendation_engine.md#s12).
