# Tích hợp dịch câu HY-MT local — 03/11/2026

Tab Dịch Nhật ↔ Việt dùng trọng số tại `ai-service/models/translation`.
Mỗi request hợp lệ chạy model lại; không đọc/ghi cache bản dịch, không gọi Gemini
hoặc M2M100 dự phòng và không tính quota Gemini. Chống gửi dồn vẫn được giữ.
Dịch ví dụ và dịch nghĩa từ ở các chức năng khác giữ luồng hiện có.

## Chạy

Trong môi trường Python của AI service, cài `requirements-ml.txt` và chạy service
như bình thường. Máy hiện tại đã có thư viện cần thiết.

- `TRANSLATION_MODEL_DIR`: tùy chọn, đổi thư mục model; mặc định `models/translation`.
- `TRANSLATION_DEVICE=auto`: mặc định; dùng CUDA nếu bản PyTorch và thiết bị hỗ trợ,
  nếu không dùng CPU. Có thể đặt `cpu` hoặc `cuda` để chỉ định.
- PyTorch hiện tại là bản CPU, nên việc có card đồ họa riêng chưa đủ để chạy CUDA;
  muốn dùng CUDA cần cài bản PyTorch tương ứng trong môi trường triển khai.
- Model nạp khi nhận yêu cầu đầu tiên, giữ trong RAM cho các lượt sau. CPU dùng
  BF16 để giảm bộ nhớ và giữ khoảng biểu diễn số lớn hơn FP16. FP32 đã hết bộ nhớ
  khi thử trên máy này; BF16 đã dịch thực tế thành công.
- Dùng một worker AI service trên máy ít RAM: mỗi worker nạp một bản model riêng.
- Ngân sách xử lý là 150 giây cho cả đoạn; HTTP backend dùng client tác vụ dài
  (`AI_SERVICE_READ_TIMEOUT` mặc định `PT3M`), trình duyệt chờ 200 giây. Nếu đổi
  cấu hình triển khai hoặc dùng reverse proxy, cần giữ thời gian chờ đủ dài.
  Dừng sinh là cơ chế hợp tác giữa các token, không thể ngắt cứng việc nạp trọng số
  hoặc một phép tính CPU/GPU đang chạy.

## Quy trình suy luận

Theo các cell `ChatFormat`, `translate_batch` và `translate_paragraph` trong notebook:

1. Dùng hướng dịch người dùng chọn hoặc nhận diện từ đầu vào.
2. Chia theo câu, giữ xuống dòng; không thay tên người Nhật bằng romaji.
3. Tạo instruction `Translate the following segment into Vietnamese/Japanese,
   without additional explanation.` và đóng gói bằng chat template đã xuất.
4. Không sampling, một beam, repetition penalty 1.05; giải mã phần mới sinh,
   dừng theo suffix/EOS/PAD của tokenizer và loại token đặc biệt.
5. Giới hạn vận hành mỗi câu: 128 token đầu vào tính cả prompt, 128 token mới.
   Đây là giới hạn bảo thủ cho tích hợp ban đầu, không phải giới hạn kiến trúc.
   Notebook fine-tune lọc tổng prompt + đích ≤128 token; chất lượng câu dài hơn
   phân phối train cần đánh giá riêng.
6. Câu vượt giới hạn đầu vào yêu cầu rút ngắn. Nếu thiếu token kết thúc, không trả
   bản dịch cụt. Nếu một câu lỗi, không trả một đoạn chỉ được dịch một phần.
7. Sudachi/từ điển cung cấp cách đọc, romaji, JLPT và nghĩa tham khảo. Không gắn
   nghĩa từ điển với lời khẳng định là nghĩa đúng theo ngữ cảnh của model.

## Kiểm tra model thật với câu dài

Nguồn, bản dịch và thời gian đầy đủ ở `translation-long-sentences.json`.
Đây là kiểm tra mẫu, chưa phải đánh giá chất lượng trên tập test độc lập.

| Mẫu | Ký tự nguồn | Kết quả | Thời gian CPU |
|---|---:|---|---:|
| Một câu Nhật nhiều mệnh đề, điều kiện chuyến bay | 118 | Sinh hết, có lỗi nghĩa | 72,25 giây, gồm nạp model |
| Một câu Việt nhiều mệnh đề về kiểm thử ứng dụng | 362 | Sinh hết, có chỗ diễn đạt lệch | 34,12 giây |
| Đoạn Nhật ba câu, có dòng trống | 153 | Sinh hết, giữ dòng trống | 34,53 giây |
| Đoạn Việt ba câu, tên riêng, giờ và ngày | 325 | Sinh hết, giữ dòng trống, có lỗi giờ/nghĩa | 29,84 giây |
| Một câu Nhật vượt giới hạn token | 485 | `input_too_long`, không cắt nguồn | Dưới 0,01 giây khi model đã nạp |

Các lỗi thấy khi đối chiếu:

- `欠航` (chuyến bay bị hủy) bị dịch thành “máy bay bị hỏng”.
- Ý “tôi có thể trình bày trực tuyến” bị đổi thành “họ có thể thông báo trực tuyến”.
- “nhiều mệnh đề” được dịch thành `複数の項目` (nhiều mục).
- “15 giờ” bị dịch thành `午前15時`, sai cách diễn đạt giờ.
- “bỏ sót thông tin” có chỗ thành “không nhận diện được văn bản”, lệch nghĩa.

Vì vậy, tích hợp chạy được câu dài trong giới hạn, nhưng không thể khẳng định model
dịch chính xác hoàn toàn. Code phát hiện lỗi kỹ thuật/cắt đầu ra; không tự sửa nghĩa
bằng Gemini hay thay thế kết quả của model. Cải thiện các lỗi nghĩa cần đánh giá và
điều chỉnh model/dữ liệu riêng.

Chạy lại từ thư mục gốc dự án:

```powershell
ai-service/venv/Scripts/python.exe ai-service/scripts/check_translation.py --output translation-check.json
ai-service/venv/Scripts/python.exe ai-service/scripts/check_translation.py --api --output translation-api-check.json
```

Chế độ `--api` gọi FastAPI với model thật và phần phân tích câu. Script kiểm tra mã
lỗi dự kiến, có đầu ra và giữ xuống dòng; không chấm đúng/sai ngữ nghĩa tự động.

## Xác minh qua API thật

Cả 5 mẫu đã đi qua FastAPI và model thật, kết quả kỹ thuật đều đạt kỳ vọng.
`translation-api-results.json` lưu toàn bộ response quan trọng và thời gian:
46,64 giây (câu Nhật dài, gồm nạp), 33,33 giây (câu Việt dài),
36,72 giây (đoạn Nhật), 30,34 giây (đoạn Việt), 0,09 giây (từ chối câu quá dài).
Các mẫu thành công đều có `engine=local`, phần phân tích câu và giữ xuống dòng.
“Đạt” ở đây là điều kiện kỹ thuật; các lỗi nghĩa đã nêu vẫn xuất hiện.

Kiểm thử tự động: 58 bài Python qua, 18 bài DictionaryIT backend qua; frontend
build và self-check qua. Node 22.14 trên máy này cần chạy self-check bằng
`node --experimental-strip-types scripts/selfCheck.ts`.
