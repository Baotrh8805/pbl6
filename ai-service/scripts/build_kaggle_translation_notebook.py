"""Build a standalone Kaggle GPU benchmark from the actual service inference code."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "notebooks" / "kaggle_translation_gpu.ipynb"


def build() -> Path:
    runtime = (ROOT / "app" / "extract" / "local_translation.py").read_text(encoding="utf-8")
    original_hash = hashlib.sha256(runtime.encode()).hexdigest()
    # The notebook does not need the web application's NLP dependencies.
    runtime = runtime.replace("    from app.extract.jachars import has_japanese\n", "")
    cells = []

    def markdown(text):
        cells.append({"cell_type": "markdown", "metadata": {}, "source": text.strip() + "\n"})

    def code(text):
        cells.append({"cell_type": "code", "execution_count": None, "metadata": {},
                      "outputs": [], "source": text.strip() + "\n"})

    markdown("""
# Đo tốc độ model dịch Nhật ↔ Việt trên Kaggle GPU

Notebook chạy **model đã fine-tune của bạn**, không train lại, không tải model gốc
và không mở API/tunnel. Mục tiêu là đo đúng đoạn văn đang mất khoảng 46 giây trên CPU.

Trước khi chạy:
1. Tạo **Dataset riêng tư** trên Kaggle, tải lên các file trong thư mục
   `ai-service/models/translation`: `model.safetensors`, `config.json`,
   `generation_config.json`, `tokenizer.json`, `tokenizer_config.json`,
   `special_tokens_map.json`, `chat_template.jinja`. Không upload file GGUF hoặc notebook train.
2. Tạo notebook mới → Import Notebook → chọn file này.
3. Add Input → chọn Dataset model vừa tạo.
4. Settings → Accelerator → **GPU T4 x2**; bật Internet để cài thư viện.
5. Chạy lần lượt từ trên xuống. Notebook dùng GPU đầu tiên; không cần chia model
   qua hai GPU. Dừng phiên sau khi đo để tiết kiệm quota.

Kết quả tốc độ chỉ xuất hiện sau khi chạy trên tài khoản Kaggle của bạn.
""")
    code("""
import os
import torch

if not torch.cuda.is_available():
    raise RuntimeError("Chưa có CUDA. Chọn Accelerator = GPU T4 x2 rồi khởi động lại phiên.")
torch.cuda.set_device(0)
for i in range(torch.cuda.device_count()):
    p = torch.cuda.get_device_properties(i)
    print(f"GPU {i}: {p.name}, VRAM {p.total_memory / 1024**3:.1f} GiB")
print("PyTorch:", torch.__version__)
print("Notebook sẽ chạy trên cuda:0.")
os.environ["HF_HUB_DISABLE_PROGRESS_BARS"] = "1"
""")
    markdown("""
## Cài thư viện suy luận

Dùng Transformers 4.56.0 như notebook train. Giữ nguyên PyTorch hỗ trợ CUDA của
Kaggle; không cài `requirements-ml.txt` vì file đó chọn nguồn gói CPU cho máy local.
Nếu Kaggle yêu cầu restart session sau khi cài, restart rồi chạy lại từ cell đầu.
""")
    code("""
import subprocess
import sys
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q",
                       "transformers==4.56.0", "safetensors>=0.4", "sentencepiece>=0.2"])
""")
    markdown("""
## Tìm thư mục model trong Dataset

Nếu chỉ gắn một model, để `MODEL_PATH` trống. Nếu có nhiều model, điền đường dẫn
thư mục chứa `config.json` và `model.safetensors` vào biến bên dưới.
""")
    code("""
from pathlib import Path
import json

MODEL_PATH = ""  # Ví dụ: /kaggle/input/ten-dataset/translation
required = ("config.json", "model.safetensors", "tokenizer.json", "tokenizer_config.json")
if MODEL_PATH:
    candidates = [Path(MODEL_PATH)]
else:
    candidates = sorted({p.parent for p in Path("/kaggle/input").rglob("config.json")
                         if all((p.parent / name).is_file() for name in required)})
if len(candidates) != 1:
    raise RuntimeError(f"Tìm thấy {len(candidates)} thư mục model: {candidates}. "
                       "Gắn Dataset model hoặc điền MODEL_PATH chính xác.")
model_path = candidates[0]
if not all((model_path / name).is_file() for name in required):
    raise RuntimeError("Thiếu file model/tokenizer. Hãy tải đủ file trong models/translation.")
config = json.loads((model_path / "config.json").read_text())
if config.get("model_type") != "hunyuan_v1_dense":
    raise RuntimeError("Đã chọn nhầm model: cần hunyuan_v1_dense.")
os.environ["TRANSLATION_MODEL_DIR"] = str(model_path)
os.environ["TRANSLATION_DEVICE"] = "cuda"
os.environ["TRANSLATION_BACKEND"] = "torch"
print("Model:", model_path)
print("Trọng số:", round((model_path / "model.safetensors").stat().st_size / 1024**3, 2), "GiB")
""")
    markdown(f"""
## Bộ suy luận từ code ứng dụng

Cell sau chứa bản chụp bộ suy luận đang dùng trong dự án (SHA-256 `{original_hash}`).
Prompt, giới hạn token, cách chia câu và token dừng giữ nguyên. Chỉ thay hàm nhận
diện chữ Nhật bằng bản độc lập để không cần cài toàn bộ AI service.
""")
    code("import re\nimport types\n"
         "runtime = types.ModuleType('kaggle_local_translation')\n"
         "runtime.__file__ = '/kaggle/working/local_translation.py'\n"
         "runtime.has_japanese = lambda s: bool(re.search(r'[ぁ-ゖァ-ヺー一-鿿㐀-䶿々〆ヶ]', s))\n"
         f"RUNTIME_SOURCE = {runtime!r}\n"
         "exec(compile(RUNTIME_SOURCE, runtime.__file__, 'exec'), runtime.__dict__)")
    markdown("""
## Nạp model và làm nóng GPU

Tách thời gian nạp khỏi thời gian dịch. T4 dùng FP32 theo bộ nạp hiện tại để tránh
lỗi tràn số FP16 đã được notebook train ghi nhận. Chưa tự chuyển INT8 hoặc chia GPU.
""")
    code("""
import time

torch.cuda.synchronize()
started = time.perf_counter()
with runtime._lock:
    tokenizer, model, formatter = runtime._load()
torch.cuda.synchronize()
load_seconds = time.perf_counter() - started
print(f"Nạp model: {load_seconds:.2f}s; device={model.device}; dtype={model.dtype}")
print(f"VRAM đang cấp phát: {torch.cuda.memory_allocated() / 1024**3:.2f} GiB")
if model.device.type != "cuda":
    raise RuntimeError("Model chưa nằm trên GPU.")
warmup = runtime.translate("私は学生です。", "ja-vi", deadline=time.monotonic() + 150)
torch.cuda.synchronize()
print("Làm nóng:", warmup)
""")
    markdown("""
## Đo đúng đoạn văn đang chậm — ba lượt sau khi model đã nạp

Mỗi lượt đều chạy model lại, không dùng cache kết quả. Tự phát hiện đầu ra bị cắt
hoặc quá hạn; không coi đầu ra rỗng là thành công. Hãy đọc cả bản dịch để kiểm tra nghĩa.
""")
    code("""
import statistics

TEXT = "Giải đấu là dịp để viên chức, người lao động các đơn vị giao lưu, kết nối và lan tỏa tinh thần rèn luyện thể dục thể thao. Những thành tích đạt được không chỉ là niềm vui, niềm tự hào của đoàn Bách khoa mà còn góp phần khẳng định tinh thần năng động, đoàn kết và tích cực của đội ngũ viên chức, người lao động Nhà trường."
records = []
def measure(text, direction, name):
    torch.cuda.synchronize()
    started = time.perf_counter()
    row = {"name": name, "source": text, "direction": direction}
    try:
        row["translation"] = runtime.translate(text, direction, deadline=time.monotonic() + 150)
    except runtime.TranslationError as exc:
        row["error"] = exc.reason
    torch.cuda.synchronize()
    row["seconds"] = round(time.perf_counter() - started, 3)
    records.append(row)
    print(json.dumps(row, ensure_ascii=False, indent=2))
    return row

for i in range(3):
    measure(TEXT, "vi-ja", f"doan_giai_dau_{i + 1}")
successful = [r["seconds"] for r in records if r.get("translation")]
if successful:
    median_seconds = statistics.median(successful)
    print(f"Trung vị các lượt thành công: {median_seconds:.3f}s")
    print(f"So với lần đo CPU local 45.75s: {45.75 / max(median_seconds, .001):.2f} lần")
if len(successful) != 3:
    print("Có lượt lỗi: chưa thể kết luận GPU giải quyết được vấn đề. Xem mã lỗi bên trên.")
""")
    markdown("## Kiểm tra chiều Nhật → Việt với câu dài")
    cases = json.loads((ROOT / "scripts" / "translation_cases.json").read_text(encoding="utf-8"))
    japanese = next(c["source"] for c in cases if c["name"] == "long_ja")
    code(f"measure({japanese!r}, 'ja-vi', 'cau_nhat_dai')")
    markdown("""
## Thử câu khác và lưu kết quả

Sửa `CUSTOM_TEXT` nếu muốn thử thêm. File kết quả nằm trong Output của notebook,
không chứa trọng số. Tải file này về để đối chiếu thời gian và bản dịch.
""")
    code("""
CUSTOM_TEXT = ""
if CUSTOM_TEXT.strip():
    direction = "ja-vi" if runtime.has_japanese(CUSTOM_TEXT) else "vi-ja"
    measure(CUSTOM_TEXT, direction, "custom")

report = {"gpu": torch.cuda.get_device_name(0), "torch": torch.__version__,
          "device": str(model.device), "dtype": str(model.dtype),
          "runtime_sha256": RUNTIME_SHA256, "load_seconds": round(load_seconds, 3),
          "cpu_reference_seconds": 45.75, "results": records}
output = Path("/kaggle/working/translation_gpu_results.json")
output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("Đã lưu:", output)
""".replace("RUNTIME_SHA256", repr(original_hash)))
    markdown("""
## Sau khi đo

- Có bản dịch và tốc độ phù hợp: GPU giải quyết được phần suy luận; bước kế tiếp
  là chọn nơi phục vụ ứng dụng có kết nối ổn định và cách tính phí phù hợp.
- Notebook này phục vụ kiểm tra trong phiên Kaggle, chưa kết nối website và không
  cam kết cung cấp API công khai. Hết phiên/quota phải khởi động lại theo quy định Kaggle.
- Dừng phiên GPU sau khi chạy xong. Không cần train lại hoặc chạy cả notebook train.
""")
    notebook = {"nbformat": 4, "nbformat_minor": 5, "cells": cells,
                "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                             "language_info": {"name": "python", "version": "3.12"}}}
    for i, cell in enumerate(cells):
        cell["id"] = f"translation-{i:02d}"
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(notebook, ensure_ascii=False, indent=1), encoding="utf-8")
    return OUTPUT


if __name__ == "__main__":
    print(build())
