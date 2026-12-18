package com.pbl6.flashcard.security;

import com.pbl6.flashcard.model.Role;
import com.pbl6.flashcard.model.User;
import com.pbl6.flashcard.repository.UserRepository;
import com.pbl6.flashcard.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class GoogleLoginIT extends IntegrationTest {

    @MockitoBean
    GoogleTokenVerifier googleVerifier;

    @Autowired
    UserRepository users;

    private Jwt googleJwt(String email, String name, boolean emailVerified) {
        return Jwt.withTokenValue("mock-id-token")
                .header("alg", "RS256")
                .claim("email", email)
                .claim("name", name)
                .claim("picture", "https://lh3.googleusercontent.com/a/test-avatar")
                .claim("email_verified", emailVerified)
                .issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(300))
                .build();
    }

    @Test
    void google_register_creates_passwordless_verified_user_and_allows_first_password_setup() throws Exception {
        String email = "guser-" + UUID.randomUUID() + "@gmail.com";
        when(googleVerifier.verify("valid-token")).thenReturn(googleJwt(email, "Google User", true));

        // 1. Đăng nhập lần đầu bằng Google -> tạo tài khoản không có mật khẩu
        String body = call(post("/api/auth/google"), null, Map.of("credential", "valid-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty())
                .andExpect(jsonPath("$.role").value("USER"))
                .andReturn().getResponse().getContentAsString();
        String accessToken = json.readTree(body).get("accessToken").asText();

        User created = users.findByEmail(email).orElseThrow();
        assertThat(created.getPasswordHash()).isNull();
        assertThat(created.getEmailVerifiedAt()).isNotNull();

        // 2. /auth/me báo hasPassword = false, emailVerified = true, avatarUrl từ Google
        call(get("/api/auth/me"), accessToken, null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasPassword").value(false))
                .andExpect(jsonPath("$.emailVerified").value(true))
                .andExpect(jsonPath("$.avatarUrl").value("https://lh3.googleusercontent.com/a/test-avatar"));

        // 3. Chưa có mật khẩu -> không thể login bằng form email/mật khẩu
        call(post("/api/auth/login"), null, Map.of("email", email, "password", "Anything123!"))
                .andExpect(status().isUnauthorized());

        // 4. Thiết lập mật khẩu lần đầu không cần mật khẩu hiện tại -> hasPassword = true
        call(put("/api/auth/password"), accessToken, Map.of("currentPassword", "", "newPassword", "NewPass123!"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken").isNotEmpty());

        // 5. Sau khi thiết lập, đăng nhập được bằng email + mật khẩu mới
        call(post("/api/auth/login"), null, Map.of("email", email, "password", "NewPass123!"))
                .andExpect(status().isOk());
    }

    @Test
    void google_user_without_password_can_delete_account() throws Exception {
        String email = "gdel-" + UUID.randomUUID() + "@gmail.com";
        when(googleVerifier.verify("del-token")).thenReturn(googleJwt(email, "Delete Me", true));

        String body = call(post("/api/auth/google"), null, Map.of("credential", "del-token"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String accessToken = json.readTree(body).get("accessToken").asText();

        call(delete("/api/auth/me"), accessToken, Map.of("password", ""))
                .andExpect(status().isNoContent());
    }

    @Test
    void google_login_rejects_unverified_invalid_or_staff_accounts() throws Exception {
        when(googleVerifier.verify("bad-token")).thenThrow(new JwtException("invalid"));
        call(post("/api/auth/google"), null, Map.of("credential", "bad-token"))
                .andExpect(status().isUnauthorized());

        String unverifiedEmail = "unv-" + UUID.randomUUID() + "@gmail.com";
        when(googleVerifier.verify("unverified-token")).thenReturn(googleJwt(unverifiedEmail, "No", false));
        call(post("/api/auth/google"), null, Map.of("credential", "unverified-token"))
                .andExpect(status().isForbidden());

        String adminEmail = "admin-g-" + UUID.randomUUID() + "@gmail.com";
        User admin = new User();
        admin.setEmail(adminEmail);
        admin.setPasswordHash("hashed");
        admin.setFullName("Admin");
        admin.setRole(Role.ADMIN);
        admin.setEmailVerifiedAt(Instant.now());
        users.save(admin);

        when(googleVerifier.verify("admin-token")).thenReturn(googleJwt(adminEmail, "Admin", true));
        call(post("/api/auth/google"), null, Map.of("credential", "admin-token"))
                .andExpect(status().isForbidden());
    }
}
