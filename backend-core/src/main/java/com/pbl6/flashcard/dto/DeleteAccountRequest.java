package com.pbl6.flashcard.dto;

/** DELETE /api/auth/me: xác nhận bằng mật khẩu hiện tại (tài khoản Google chưa có mật khẩu có thể bỏ trống). */
public record DeleteAccountRequest(String password) {}
