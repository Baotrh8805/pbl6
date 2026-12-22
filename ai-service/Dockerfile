# Dockerfile cho ai-service (phù hợp Hugging Face Spaces cổng 7860 hoặc server riêng)
# 3.12 như CI: code dùng f-string kiểu PEP 701 (vd. vietnamese_gloss.py), 3.11 báo SyntaxError lúc import
FROM python:3.12-slim

WORKDIR /app

# Cài Tesseract OCR (gồm gói tiếng Nhật) cho trích xuất ảnh/PDF
RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-jpn \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Mỗi tiến trình Tesseract một luồng: một request OCR đã chạy song song nhiều tiến trình, OpenMP nhân thêm theo số lõi
ENV PORT=7860 OMP_THREAD_LIMIT=1
EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
