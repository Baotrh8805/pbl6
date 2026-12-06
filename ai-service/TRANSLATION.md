# Dịch câu local: cấu hình và kiểm tra tốc độ

Tab Câu & Dịch sử dụng model HY-MT đã fine-tune trong `models/translation`.
Mỗi lần bấm Dịch thực sự đều suy luận lại. Không cache bản dịch, không chuyển sang
Gemini/M2M100 và không cắt ngầm câu nguồn hoặc trả đoạn mới dịch được một phần.

## Runtime nhanh trên máy Windows CPU

Từ thư mục gốc dự án:

```powershell
ai-service/venv/Scripts/python.exe ai-service/scripts/prepare_translation_runtime.py
```

Script kiểm SHA-256 của hai gói **llama.cpp b11960** trong `ai-service/models/runtime`, tải lại gói thiếu rồi giải nén tại chỗ. Sau đó script chuyển
**chính model.safetensors local** thành `translation-f16.gguf`, và lưu SHA-256 của
nguồn/đích vào `translation-runtime.json`. Không tải model gốc Tencent để thay thế
model đã train. Không lượng tử hóa INT8/INT4; bản F16 giữ độ chính xác lưu trữ của
trọng số gốc. Cần thêm khoảng 4 GiB trống khi chuyển; môi trường chuyển cần các
thư viện ML đã dùng để chạy model (torch, transformers, numpy, sentencepiece...).

Sau đó khởi động lại AI service và backend, rồi tải lại frontend. Cây mã nguồn và binary đã giải nén, trọng số và GGUF là tệp cục bộ.
Hai gói nén được lưu cùng repo để Windows có thể chuẩn bị runtime khi thiếu mạng.

Script chuẩn bị tự tải công cụ cho Windows x64. Linux có thể dùng converter và
llama-server của [llama.cpp](https://github.com/ggml-org/llama.cpp), rồi đặt hai biến
`TRANSLATION_LLAMA_SERVER` và `TRANSLATION_GGUF_PATH` tới file tương ứng.

## Cách chọn runtime

- `TRANSLATION_BACKEND=auto` (mặc định): ưu tiên PyTorch CUDA khi khả dụng; trên CPU
  dùng llama.cpp nếu đã có công cụ và GGUF hợp lệ, còn lại dùng PyTorch.
- `TRANSLATION_BACKEND=torch`: ép dùng bản safetensors qua Transformers.
- `TRANSLATION_BACKEND=llama_cpp`: ép dùng GGUF; thiếu hoặc cũ thì báo lỗi.
- `TRANSLATION_DEVICE=auto|cpu|cuda`: lựa chọn thiết bị cho PyTorch. `cuda` tường minh
  sẽ dùng PyTorch; trên máy có CUDA cần cài PyTorch hỗ trợ CUDA.
- `TRANSLATION_THREADS=8`: số luồng CPU, giới hạn theo số CPU của máy. Giảm luồng
  hoặc bật batching không mặc nhiên nhanh hơn; cần đo trên đúng máy.
- `TRANSLATION_BATCH_SIZE=2`: số câu chạy cùng một lô trên native CPU (1–4).
  Mặc định hai câu đã được đo trên máy phát triển; PyTorch vẫn chạy từng câu.
- `TRANSLATION_QUEUE_WAIT_S=2`: chờ tối đa để nhận lượt suy luận. Khi bận trả trạng
  thái `BUSY`, giữ thời gian chờ có giới hạn thay vì xếp hàng 150 giây.
- `TRANSLATION_PRELOAD=1`: nạp/làm nóng model và NLP khi startup trước khi service
  sẵn sàng. Đặt `0` để nạp khi có yêu cầu.
- `TRANSLATION_WARMUP=1`: chạy câu ngắn làm nóng worker native trong preload;
  đặt `0` để bỏ bước sinh câu làm nóng.
- `TRANSLATION_MODEL_DIR`: thư mục model, mặc định `models/translation`.

Worker llama.cpp tồn tại giữa các request, chỉ lắng nghe trên `127.0.0.1`, có khóa
nội bộ ngẫu nhiên, không mở Web UI, và được đóng khi AI service shutdown. Mỗi worker
AI service có bộ model riêng; trên laptop nên chạy **một worker** để tránh tăng RAM.

Nếu thay trọng số/tokenizer/config, chạy lại script với `--force`, rồi restart
service. GGUF cũ hơn file nguồn sẽ không được tự động sử dụng.

## Các thay đổi giảm thời gian chờ

- Native CPU worker đọc model bằng cơ chế mmap và kernel CPU chuyên dụng, tránh
  nạp thêm bản PyTorch BF16 trên đường dịch CPU khi GGUF đã sẵn sàng.
- Token dừng khai báo đủ EOS, EOT và PAD giống notebook train. Chỉ dùng EOS có thể
  khiến runtime mới tiếp tục sinh sau khi câu đã xong.
- Ghép tối đa hai câu vào một lô native, giữ thứ tự kết quả và xuống dòng. Lô có
  đầu ra bị cắt sẽ không được trả như một đoạn dịch thành công.
- Không dùng prompt cache của worker khi dịch lại; các phép đo lặp vẫn chạy model.
- Giao diện hoãn dispatch một lượt event loop để vòng setup/cleanup của React
  StrictMode không gửi request thừa; khi đang dịch không nhận thêm lần bấm Dịch.
- Giữ lượt suy luận cho toàn bộ đoạn, không để request khác chen giữa các câu.
- Ghi thời gian xếp hàng, xử lý prompt, sinh token và phân tích câu vào logger;
  không ghi nội dung câu người dùng vào các log thời gian này.
- PyTorch fallback giữ công thức alpha-based RoPE của HunYuan 4.56 khi chạy với
  Transformers 5, thay vì để generic dynamic NTK bỏ qua `alpha`.
  [Mã tham chiếu bản train](https://github.com/huggingface/transformers/blob/v4.56.0/src/transformers/models/hunyuan_v1_dense/modeling_hunyuan_v1_dense.py).

## Đo lại bằng model thật

```powershell
# Đo đúng đoạn văn về giải đấu, ba lượt sau khi đã nạp model; có cả phân tích câu
ai-service/venv/Scripts/python.exe ai-service/scripts/check_translation.py --api --preload --only sports_tournament --repeat 3 --output translation-speed.json

# Bộ câu dài hai chiều, đoạn xuống dòng và câu vượt giới hạn token
ai-service/venv/Scripts/python.exe ai-service/scripts/check_translation.py --api --preload --output translation-check.json
```

JSON ghi thời gian preload riêng, thời gian từng request, runtime, bản dịch và các
log thời gian chi tiết. Không chạy benchmark cùng bài test/ứng dụng nặng khác nếu
muốn so sánh tốc độ. Kết quả còn phụ thuộc tải CPU, RAM, paging và chế độ nguồn.
Phép kiểm tra kỹ thuật không bảo đảm bản dịch đúng nghĩa hoàn toàn; model vẫn có
thể dịch sai tên riêng, thời gian hoặc mệnh đề.

## Kaggle

Notebook `notebooks/kaggle_translation_gpu.ipynb` dành cho phép đo GPU miễn phí,
ép dùng `TRANSLATION_BACKEND=torch`. Chỉ upload safetensors, các JSON tokenizer/config
và chat template; không cần upload GGUF hoặc runtime Windows. Tạo lại snapshot
notebook sau khi thay bộ suy luận bằng:

```powershell
ai-service/venv/Scripts/python.exe ai-service/scripts/build_kaggle_translation_notebook.py
```
