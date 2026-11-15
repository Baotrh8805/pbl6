from pathlib import Path
from docx import Document
R=Path(__file__).parent
p=R/'SRS_hoan_thien.docx';d=Document(p)
for x in d.paragraphs:
 t=x.text
 if t.startswith('Trong khi đó, các nền tảng ghi nhớ ngắt quãng phổ biến hiện nay'):
  x.text='Các công cụ học bằng flashcard cung cấp nhiều cách tổ chức học liệu, ghi nhớ và tự kiểm tra. Khi học từ tài liệu riêng, người học vẫn cần xác định một quy trình phù hợp để chọn nội dung, kiểm tra nghĩa và cách đọc, biên tập thẻ, lập lịch và theo dõi kết quả. Báo cáo này không thực hiện một phép so sánh tính năng cập nhật giữa các sản phẩm thương mại, vì vậy không kết luận rằng những sản phẩm đó thiếu toàn bộ chức năng mà đề tài đề xuất. Phạm vi nghiên cứu tập trung vào cách NihonGen kết nối xử lý tài liệu tiếng Nhật, dữ liệu từ điển, học liệu cá nhân và lớp học. Âm Hán-Việt là một nguồn thông tin hỗ trợ liên tưởng; hiệu quả ghi nhớ thực tế cần được đánh giá bằng nghiên cứu người học riêng, không thể suy ra chỉ từ việc giao diện có hiển thị âm đọc.'
 elif t.startswith('Xuất phát từ khoảng trống đó, nhóm đề xuất'):
  x.text='Từ các nhu cầu trên, nhóm xây dựng NihonGen để kết nối các công đoạn tiếp nhận tài liệu, phân tích ngôn ngữ, rà soát nội dung, tạo thẻ, ôn tập và kiểm tra. Mỗi công đoạn có đầu vào, đầu ra và điều kiện lỗi riêng. Người học có thể chỉnh sửa kết quả trước khi lưu; giáo viên có thể tổ chức học liệu theo buổi và theo dõi bài nộp trong lớp. Các chức năng cảnh báo mâu thuẫn dùng dữ liệu từ điển và nguồn tri thức được cấu hình để chỉ ra những mục cần xem xét, không thay thế hoàn toàn việc thẩm định của người sử dụng. Việc chấm luyện viết, phát âm, trọng âm và dự đoán độ nhớ dựa trên thuật toán cùng dữ liệu tham chiếu của từng chức năng. Các điểm số hỗ trợ phản hồi khi học, không được coi mặc nhiên là phép đánh giá năng lực chuẩn hóa hoặc bằng chứng về hiệu quả giáo dục dài hạn.'
 elif t.startswith('Về định hướng kỹ thuật, nhóm chọn kết hợp'):
  x.text='Về định hướng kỹ thuật, nhóm kết hợp các công cụ và dữ liệu mở như Tesseract, SudachiPy, JMdict, JLPT, Unihan, KanjiVG, KRADFILE và kanjium với các thành phần mô hình được cấu hình theo nhiệm vụ. Dịch câu sử dụng HY-MT local; Gemini còn phục vụ một số tác vụ dịch nghĩa, OCR dự phòng, mẹo nhớ và hỏi đáp qua API. Các cơ chế dự phòng chỉ áp dụng tại những đường xử lý có triển khai tương ứng. Nếu thiếu dữ liệu, trọng số hoặc dịch vụ, một chức năng có thể giảm khả năng hoặc trả lỗi; không khẳng định mọi chức năng luôn hoạt động đầy đủ. Chi phí và thời gian xử lý phụ thuộc tài nguyên máy cùng dịch vụ được sử dụng.'
d.save(p)
