# Tiến trình cập nhật SRS

## Yêu cầu mới nhất ngày 10/11/2026
Chỉ hoàn thiện nội dung Word và sơ đồ theo code. Không chạy/chụp thêm chương trình để làm Chương 4. Giữ các ảnh và kết quả đã có; phần chưa kiểm chứng ghi rõ giới hạn.

## Mã nguồn
Đã cập nhật nhánh translation tới 4fca2ea (origin/main tại lần fetch ngày 09/11). Giữ nguyên các sửa local về HY-MT và file untracked, không push. Stash sao lưu còn giữ.

## Báo cáo
- Nguồn gốc: D:\University\PBL6\SRS.docx, SHA256 881bdf1a422c92e718f60f4e19cccccbf4984670368b668e14c3bd1a190d201f.
- Đã sao lưu: D:\University\PBL6\SRS_truoc_cap_nhat_2026-11-10.docx, hash khớp nguồn.
- Bản đang hoàn thiện: docs/srs_revision/SRS_hoan_thien.docx.
- Script: build_report.py + revision_v2.py; diagrams.py tạo 15 sơ đồ.
- Danh mục và đặc tả đủ UC001–UC068; thêm lớp học, DDL V40–V42, API, quyền, quiz, parser giáo trình.
- Đối chiếu sửa dịch câu HY-MT local, sơ đồ chữ Hán local, API Neo4j/GraphRAG riêng; bỏ các khẳng định benchmark/khảo sát cũ chưa có bằng chứng.
- Bản xây dựng gần nhất: 1881 đoạn cấp thân, 222 bảng, 119 hình nhúng; có 26 ảnh ứng dụng đã chụp được đưa vào Chương 4.
- Chương 4 ghi rõ những gì đã chạy và chưa chạy; không bịa số đo chất lượng hoặc coi điểm quiz mẫu là độ chính xác AI.

## Kiểm tra đã thực hiện trước yêu cầu dừng chạy ứng dụng
Smoke auth và CRUD đạt; frontend build đạt (cảnh báo bundle); selfcheck đạt với --experimental-strip-types trên Node 22.14. Đã chụp kết quả quiz 100/100, 5/5 theo đáp án mẫu; dịch HY-MT mẫu; lộ trình PROCESSING→DRAFT→ACTIVE. Có ảnh các màn học liệu, SRS, lớp, từ điển, sơ đồ, quản trị. Đây là dữ liệu e2e riêng ngày 09/11.

## Kiểm tra tài liệu
Đã xuất bản QA đầu 335 trang và xem toàn bộ qua các trang tổng hợp. Phát hiện và đã sửa:
- Chú thích bảng trước chương đầu làm chương bị lệch thành 2–5: không đánh số bảng danh mục từ viết tắt.
- Heading 4 luồng xử lý dùng hệ số không phù hợp: chuyển sang đoạn in đậm.
- Sơ đồ tổng quan còn thiếu lớp học: vẽ lại và bổ sung 8 dòng vào danh mục UC.
- Mô tả cache/Gemini/M2M100 còn sót, phát biểu âm thanh không rời thiết bị, số liệu Neo4j cũ: sửa theo phạm vi thực.
- Đầu đề ảnh chụp tách sang trang trước: giữ đoạn thao tác cùng ảnh.
- TIMESTAMP WITH TIME ZONE: giữ đủ tên kiểu trong bảng DDL.
Word đang cập nhật mục lục và xuất final_qa_v2.pdf qua word_export.py (session 51972). Chưa bàn giao trước khi kiểm tra bản này.

## Bước tiếp theo
1. Đợi Word export hoàn tất; chạy qa_final.py bằng bundled Python để tạo trang QA và summary, kiểm chương 1–4, không lỗi tham chiếu, không trang trắng.
2. Xem bản dựng cuối, nhất là mục lục, UC mới, sơ đồ, bảng DDL, đầu trang ảnh Chương 4.
3. Copy SRS_hoan_thien.docx sang D:\University\PBL6\SRS.docx (require_escalated, người dùng đã yêu cầu); kiểm hash hai bản khớp.
4. Ghi trạng thái hoàn thành ở đây và trả link file Word. Không cần chạy thêm ứng dụng.

## Công cụ
Runtime Python: C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1105-1297-0_26.1105.1297.0_x64__3k8sg7r9htsxt\dependencies\python\python.exe.
Marker Documents edit đã chạy một lần, không lặp. render_docx.py thiếu LibreOffice trên Windows; dùng Word COM xuất PDF rồi pypdfium2 dựng PNG. Chỉ bàn giao DOCX, PDF/PNG là QA nội bộ.

## Chốt nội dung lần cuối
Đã kiểm bản full 338 trang, số chương đúng 1–4, không lỗi tham chiếu. finish_layout.py gộp 3 đoạn đóng field rỗng để bỏ trang trắng ở danh mục; Word xác nhận 337 trang, PDF 30 trang đầu không trang trắng. final_prose.py bỏ nhận định so sánh Anki/Quizlet/Memrise chưa có bằng chứng và khẳng định mọi chức năng luôn chạy đầy đủ; đang cập nhật lại số trang bằng export_front.py (session 92648). Bộ dựng đã chuyển sang ưu tiên bản sao lưu nguồn để tránh đọc nhầm SRS hoàn thiện khi chạy lại.
Để dựng lại: diagrams.py → build_report.py → Word cập nhật fields/TOCs → finish_layout.py → final_prose.py → export_front.py. Không chạy lại ứng dụng dự án.

## HOÀN THÀNH
Đã lưu bản hoàn thiện vào D:\University\PBL6\SRS.docx ngày 10/11/2026 sau khi người dùng yêu cầu tiếp tục. Hash bản đích khớp bản đã kiểm tra: B330D2B89246A79F59F4C7F092F8183BB64D8EF0F8FEC0B4F0F3ECE3EF2A8A0C.
Báo cáo 337 trang, 4 chương, 68 use case; 15 sơ đồ được tạo/cập nhật; Chương 4 giữ 26 ảnh minh họa đã có. Đã kiểm mục lục, đánh số và bố cục; bản xuất 30 trang đầu cuối không còn trang trắng hoặc lỗi field. Không chạy thêm ứng dụng sau yêu cầu đổi phạm vi.
Bản gốc giữ tại D:\University\PBL6\SRS_truoc_cap_nhat_2026-11-10.docx. Không còn bước lưu báo cáo nào đang chờ.
