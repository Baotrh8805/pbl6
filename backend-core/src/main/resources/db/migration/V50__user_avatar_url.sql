-- Lưu URL ảnh đại diện (tự động đồng bộ từ tài khoản Google khi đăng nhập OAuth)
ALTER TABLE users ADD COLUMN avatar_url VARCHAR(512);
