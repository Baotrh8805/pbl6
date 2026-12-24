package com.pbl6.flashcard.dto;

import jakarta.validation.constraints.NotBlank;
import com.pbl6.flashcard.security.StrongPassword;

public record PasswordChangeRequest(
        // Cho phép null/rỗng khi tài khoản tạo qua Google chưa từng đặt mật khẩu (kiểm bắt buộc trong AuthService)
        String currentPassword,
        @NotBlank(message = "Mật khẩu mới không được để trống")
        @StrongPassword   // 8..72 ký tự + chữ, số, ký tự đặc biệt (PasswordPolicy)
        String newPassword
) {}
