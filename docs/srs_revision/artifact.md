# Hợp đồng biên soạn báo cáo

Nguồn gốc: D:\University\PBL6\SRS.docx. Bản nguồn 282 trang, 3 section A4, lề trên/dưới 2 cm, trái 3 cm, phải 2 cm; 1467 đoạn cấp thân, 194 bảng, 83 hình inline. Bản render tham chiếu: reference.pdf; mẫu bố cục: reference_overview.png. Văn bản đầy đủ và cấu trúc bảng được giữ ở old_report.txt và old_structure.json.

Giữ thông tin trường, đề tài, giảng viên và thành viên nhóm; giữ logo và bìa; cập nhật tháng báo cáo. Giữ cấu trúc ba chương cũ, hệ thống style, numbering, trang đầu riêng và số trang; bổ sung Chương 4. Nội dung được sửa trực tiếp trên bản sao báo cáo cũ. Các phần mô tả đã thay đổi, bảng số liệu không có bằng chứng và hình cơ chế dịch cũ được thay thế. Không bảo toàn nguyên văn các nội dung sai so với mã nguồn.

Chương 1: cập nhật phạm vi và nghiệp vụ lớp học, bỏ khẳng định khảo sát định lượng chưa có dữ liệu gốc, tách mục tiêu chất lượng khỏi số đo.
Chương 2: giữ mã UC001 đến UC060 để dễ đối chiếu; sửa UC054 thành sơ đồ chữ Hán, UC055 ghi rõ chỉ còn API, UC060 dùng HY-MT; thêm UC061 đến UC068 cho lớp học.
Chương 3: cập nhật V1..V42 và 50 bảng được khai báo, dịch local, SRS, API graph tồn tại riêng; bổ sung thiết kế lớp học, schema V39..V42, luồng trạng thái và giới hạn thực thi.
Chương 4: môi trường, dữ liệu minh họa riêng, kịch bản, ảnh thật, quan sát và giới hạn. Không dùng số liệu trang quảng bá như kết quả đo.

Nguồn sự thật: commit 4fca2ea và các thay đổi local đã có của người dùng sau khi được giữ lại qua git stash apply. Source code đọc trực tiếp có ưu tiên cao hơn README và báo cáo cũ. Không sửa mã nguồn nghiệp vụ chỉ để làm hình minh họa đẹp.

Chữ mới dùng Times New Roman 12 pt; tiêu đề đen dùng Heading 1/2/3 có sẵn; Caption dùng style gốc. Bảng mới có header nhạt, viền xám, hàng lặp lại, cho phép xuống dòng, không đặt chiều cao cố định. Hình mới PNG độ phân giải cao, giữ tỷ lệ, rộng không quá 15.6 cm; giới hạn chiều cao để caption cùng trang.

Kiểm tra: renderer đóng gói đã thử nhưng thiếu LibreOffice trên runtime Windows. Dùng Word COM xuất PDF, cập nhật fields và TOC trên bản sao, rồi pypdfium2 tạo PNG để kiểm tra trực quan. Chỉ xuất bản DOCX cuối; PDF/PNG QA không phải sản phẩm bàn giao riêng.
