-- Cho phép tài khoản đăng ký qua Google không cần mật khẩu mặc định
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
