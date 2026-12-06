# Kiến trúc hệ thống PBL6

## Các thành phần khi chạy

```mermaid
flowchart LR
    Browser["Trình duyệt · React + TypeScript"]
    Core["backend-core · Spring Boot"]
    Postgres["PostgreSQL · local hoặc Supabase"]
    AI["ai-service · FastAPI"]
    Data["Dữ liệu ngôn ngữ · CSV + SQLite JMdict"]
    Gemini["Gemini · tùy cấu hình"]
    Browser -->|"REST /api · JWT"| Core
    Core -->|"JDBC"| Postgres
    Core -->|"HTTP · X-Internal-Key"| AI
    AI --> Data
    AI --> Gemini
```

- **Frontend** hiển thị bộ thẻ, quiz, lớp học, lộ trình, từ điển và trang quản trị. Canvas ghi nét viết Kanji. Trình duyệt trích đường cao độ F0 để gửi chấm.
- **Backend Core** quản lý tài khoản, phân quyền, dữ liệu học tập, xếp lịch ôn và điều phối tác vụ nền. Flyway quản lý schema PostgreSQL.
- **AI Service** đọc tài liệu, OCR, phân tích tiếng Nhật, tra từ điển, dịch, chấm nét Kanji và trọng âm. OCR dùng Tesseract và có thể chuyển sang Gemini Vision khi độ tin cậy thấp, tùy cấu hình.

## Luồng bóc tách tài liệu

1. Frontend gửi văn bản hoặc tệp tới `POST /api/extractions`. Backend lưu trạng thái job trong PostgreSQL.
2. Worker gọi FastAPI để đọc văn bản, OCR nếu cần, rồi phân tích từ vựng để tạo học liệu. Cảnh báo mâu thuẫn đối chiếu với dữ liệu từ điển và nguồn tri thức chuẩn.
3. Backend lưu kết quả để người học kiểm tra trước khi tạo bộ thẻ hoặc duyệt bản nháp lộ trình.

Xem [luồng bóc tách](EXTRACTION.md) và [luồng tạo lộ trình](LEARNING_PATH.md).

## Luồng Sơ đồ chữ Hán

1. Trang `/graph` gọi `GET /api/nlp/kanji-diagram` trên backend.
2. Backend kiểm tra truy vấn và gọi `GET /api/kanji-info/diagram` trên FastAPI.
3. FastAPI dựng nút và cạnh từ KanjiVG (`kanji_parts.csv`), Unihan, dữ liệu JLPT và JMdict nếu có. Backend bổ sung nghĩa tiếng Việt từ dữ liệu từ điển trong PostgreSQL.

Xem vị trí mã và test trong [bản đồ mã nguồn](CODEBASE_MAP.md).
