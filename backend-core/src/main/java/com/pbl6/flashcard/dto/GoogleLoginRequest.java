package com.pbl6.flashcard.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record GoogleLoginRequest(
        @NotBlank(message = "Thiếu thông tin đăng nhập Google")
        @Size(max = 4096, message = "Token không hợp lệ")
        String credential) {}
