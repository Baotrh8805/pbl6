package com.pbl6.flashcard.service;

import com.pbl6.flashcard.config.CodedStatusException;
import com.pbl6.flashcard.dto.AuthRequest;
import com.pbl6.flashcard.dto.AuthResponse;
import com.pbl6.flashcard.dto.RegisterRequest;
import com.pbl6.flashcard.dto.RegisterResponse;
import com.pbl6.flashcard.dto.UserResponse;
import com.pbl6.flashcard.model.Role;
import com.pbl6.flashcard.model.User;
import com.pbl6.flashcard.repository.UserRepository;
import com.pbl6.flashcard.security.CustomUserDetails;
import com.pbl6.flashcard.security.GoogleTokenVerifier;
import com.pbl6.flashcard.security.LoginAttemptLimiter;
import com.pbl6.flashcard.security.RegisterRateLimiter;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.LockedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

/** Lỗi nghiệp vụ ném dưới dạng ResponseStatusException; ApiExceptionHandler đổi thành JSON {status, error, message}. */
@Service

public class AuthService {
    public AuthService(AuthenticationManager authenticationManager, UserRepository userRepository, PasswordEncoder passwordEncoder,
                       RefreshTokenService refreshTokens, LoginAttemptLimiter loginLimiter, RegisterRateLimiter registerLimiter,
                       SettingsService settings, EmailVerificationService verification,
                       com.pbl6.flashcard.service.moderation.ModerationService moderation,
                       GoogleTokenVerifier googleVerifier, PasswordResetService passwordReset) {
        this.googleVerifier = googleVerifier;
        this.passwordReset = passwordReset;
        this.moderation = moderation;
        this.settings = settings;
        this.verification = verification;
        this.authenticationManager = authenticationManager;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.refreshTokens = refreshTokens;
        this.loginLimiter = loginLimiter;
        this.registerLimiter = registerLimiter;
    }


    private final AuthenticationManager authenticationManager;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final RefreshTokenService refreshTokens;
    private final LoginAttemptLimiter loginLimiter;
    private final RegisterRateLimiter registerLimiter;
    private final SettingsService settings;
    private final EmailVerificationService verification;
    private final com.pbl6.flashcard.service.moderation.ModerationService moderation;
    private final GoogleTokenVerifier googleVerifier;
    private final PasswordResetService passwordReset;

    public static final String EMAIL_TAKEN = "Email đã được sử dụng!";
    static final String REGISTERED = "Đăng ký tài khoản thành công!";
    static final String UNVERIFIED_RESET_SENT = "Email này đã được đăng ký nhưng chưa xác thực. Chúng tôi vừa gửi tới hộp thư "
            + "này liên kết đặt mật khẩu: mở liên kết để đặt mật khẩu mới, tài khoản sẽ được xác thực luôn.";
    static final String REGISTERED_CHECK_MAIL = "Đăng ký tài khoản thành công! Hãy mở liên kết trong email chúng tôi vừa gửi "
            + "(hiệu lực " + EmailVerificationService.TTL.toHours() + " giờ) để xác thực rồi đăng nhập.";

    /** ip: địa chỉ người gọi, dùng để giới hạn số lần đăng nhập sai theo (IP, email). */
    public AuthResponse login(AuthRequest request, String ip) {
        String email = User.normalizeEmail(request.getEmail());
        String key = LoginAttemptLimiter.key(ip, email);
        // Chặn cả khi lần này đúng mật khẩu: không cho kẻ dò biết đã trúng. Lớp theo email (mọi IP) chặn dò phân tán.
        if (loginLimiter.isEmailBlocked(email)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Tài khoản tạm khoá đăng nhập vì sai mật khẩu quá nhiều lần. Vui lòng thử lại sau 15 phút hoặc đặt lại mật khẩu.");
        }
        if (loginLimiter.isBlocked(key)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 1 phút.");
        }
        try {
            Authentication authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(User.normalizeEmail(request.getEmail()), request.getPassword())
            );
            User user = ((CustomUserDetails) authentication.getPrincipal()).getUser();
            if (verification.mustVerify(user)) {
                // Kiểm SAU mật khẩu: sai mật khẩu vẫn là 401 chung, không lộ email nào đã đăng ký mà chưa xác thực.
                // Mật khẩu đúng -> không tính là lần dò sai.
                loginLimiter.resetAll(ip, email);
                throw new CodedStatusException(HttpStatus.FORBIDDEN, EmailVerificationService.NOT_VERIFIED_CODE,
                        EmailVerificationService.NOT_VERIFIED_MESSAGE);
            }
            SecurityContextHolder.getContext().setAuthentication(authentication);
            AuthResponse ok = refreshTokens.issueTokens(user);
            loginLimiter.resetAll(ip, email);
            return ok;
        } catch (LockedException e) {
            // Mật khẩu đúng nhưng admin đã khoá: 403 (không phải 401), không tính là lần dò sai; kèm lý do nếu admin ghi
            String reason = userRepository.findByEmail(User.normalizeEmail(request.getEmail()))
                    .map(User::getLockedReason).filter(r -> !r.isBlank()).orElse(null);
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    reason == null ? "Tài khoản đã bị khoá, vui lòng liên hệ hỗ trợ." : "Tài khoản đã bị khoá: " + reason);
        } catch (AuthenticationException e) {
            loginLimiter.recordFailure(ip, email);
            // 401 (không phải 403) + thông báo chung: không lộ email tồn tại hay không
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email hoặc mật khẩu không đúng!");
        }
    }

    // ponytail: register vẫn báo "Email đã được sử dụng" (lộ tồn tại email) vì UX cần biết.
    // Nâng cấp khi cần chống dò email: trả 202 chung + gửi mail xác thực.
    // Không gắn @Transactional: lỗi unique từ save() phải được bắt ngay tại đây, không đợi lúc commit.
    /**
     * Xác thực email bật (app_settings email_verification_required, trừ khi app.auth.email-verification-forced-off) -> tài khoản
     * chưa xác thực + gửi link, needsVerification=true; tắt -> đã xác thực sẵn, đăng nhập được ngay.
     */
    public RegisterResponse register(RegisterRequest request, String ip) {
        // Miền @deleted.local dành cho tài khoản đã tự xoá (AccountDeletionService.isReservedEmail). Báo y hệt lỗi @Email của
        // RegisterRequest và kiểm trước mọi thứ như @Valid: người đăng ký không biết đây là miền dành riêng, không tốn lượt.
        if (AccountDeletionService.isReservedEmail(User.normalizeEmail(request.getEmail()))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "email: " + RegisterRequest.EMAIL_INVALID);
        }
        if (!settings.getBool(SettingsService.KEY_REGISTRATION_OPEN)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Hệ thống tạm ngừng đăng ký tài khoản mới.");
        }
        // IP thật khi chạy sau reverse proxy: server.forward-headers-strategy (application.properties)
        if (registerLimiter.isBlocked(ip)) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                    "Có quá nhiều tài khoản được tạo từ mạng của bạn. Vui lòng thử lại sau.");
        }
        String email = User.normalizeEmail(request.getEmail());
        User stale = userRepository.findByEmail(email).orElse(null);
        if (stale != null) {
            // Tài khoản chưa bao giờ xác thực email không được chặn người thật sự giữ hộp thư. Gửi link ĐẶT MẬT KHẨU (đặt xong là
            // xác thực luôn), không phải link xác thực: ai đăng ký trước cũng không giữ được mật khẩu của mình. Ghi đè mật khẩu
            // bằng mật khẩu mới nhập thì người lạ đăng ký đè lên tài khoản nạn nhân; gửi link xác thực thì nạn nhân bấm link là
            // xác thực luôn mật khẩu do người lạ đăng ký trước đặt. Chỉ chủ hộp thư đặt được mật khẩu.
            // Chỉ khi tính năng xác thực đang bật (tắt thì tài khoản cũ có thể đang được dùng dù chưa xác thực).
            boolean reclaimable = stale.getRole() == Role.USER && stale.getEmailVerifiedAt() == null
                    && verification.required() && !AccountDeletionService.isDeleted(stale);
            if (!reclaimable) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, EMAIL_TAKEN);
            if (registerLimiter.isBlocked(ip)) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Có quá nhiều tài khoản được tạo từ mạng của bạn. Vui lòng thử lại sau.");
            }
            registerLimiter.record(ip);
            passwordReset.requestReset(email, ip);
            return new RegisterResponse(UNVERIFIED_RESET_SENT, true, true);
        }

        User user = new User();
        user.setEmail(email);
        user.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        user.setFullName(request.getFullName().trim());
        user.setRole(Role.USER);
        user.setJlptLevel("N5");
        user.setIsPremium(false);
        // Người đăng ký luôn là USER nên chỉ cần hỏi tính năng có bật không
        boolean needsVerification = verification.required();
        if (!needsVerification) user.setEmailVerifiedAt(java.time.Instant.now());

        try {
            userRepository.save(user);
        } catch (DataIntegrityViolationException e) {
            // 2 request đăng ký cùng email song song: cả hai qua existsByEmail, unique index chặn request sau.
            // Vi phạm ràng buộc khác không được báo nhầm thành "trùng email".
            if (isEmailUniqueViolation(e)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, EMAIL_TAKEN);
            }
            throw e;
        }
        registerLimiter.record(ip);
        if (!needsVerification) return new RegisterResponse(REGISTERED, false);
        verification.issue(user);
        return new RegisterResponse(REGISTERED_CHECK_MAIL, true);
    }

    /**
     * Đăng nhập / đăng ký bằng Google. Email chưa có -> tạo tài khoản USER không có mật khẩu mặc định
     * (đã xác thực sẵn vì Google đã xác thực email). Email đã có -> gắn vào tài khoản đó.
     */
    public AuthResponse loginWithGoogle(String credential, String ip) {
        Jwt jwt;
        try {
            jwt = googleVerifier.verify(credential);
        } catch (JwtException e) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Đăng nhập Google không hợp lệ, vui lòng thử lại.");
        }
        // Không có email_verified = true thì Google không bảo đảm người này giữ email -> không được gắn vào tài khoản theo email.
        if (!Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Email Google của bạn chưa được xác thực.");
        }
        String email = User.normalizeEmail(jwt.getClaimAsString("email"));
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Không lấy được email từ tài khoản Google.");
        }
        String picture = sanitizePictureUrl(jwt.getClaimAsString("picture"));
        User user = userRepository.findByEmail(email).orElse(null);

        if (user == null) {
            // Đăng ký mới: cùng các luật như register()
            if (!settings.getBool(SettingsService.KEY_REGISTRATION_OPEN)) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Hệ thống tạm ngừng đăng ký tài khoản mới.");
            }
            if (registerLimiter.isBlocked(ip)) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,
                        "Có quá nhiều tài khoản được tạo từ mạng của bạn. Vui lòng thử lại sau.");
            }
            String name = jwt.getClaimAsString("name");
            user = new User();
            user.setEmail(email);
            // Tài khoản tạo bằng Google mặc định không có mật khẩu (passwordHash = null).
            user.setPasswordHash(null);
            int atIdx = email.indexOf('@');
            String fallbackName = atIdx > 0 ? email.substring(0, atIdx) : email;
            user.setFullName(name == null || name.isBlank() ? fallbackName : name.trim());
            user.setAvatarUrl(picture);
            user.setRole(Role.USER);
            user.setJlptLevel("N5");
            user.setIsPremium(false);
            user.setEmailVerifiedAt(java.time.Instant.now());
            try {
                userRepository.save(user);
            } catch (DataIntegrityViolationException e) {
                // Bấm 2 lần cùng lúc: request kia vừa tạo xong -> bảo người dùng bấm lại (lần sau sẽ vào nhánh đăng nhập)
                if (isEmailUniqueViolation(e)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Vui lòng thử đăng nhập Google lại.");
                }
                throw e;
            }
            registerLimiter.record(ip);
            return refreshTokens.issueTokens(user);
        }

        // Tài khoản đã có
        if (user.getRole() != Role.USER) {
            // Staff giữ luồng mật khẩu + đổi mật khẩu seed (V16); không mở thêm cửa vào Admin Panel.
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Tài khoản quản trị phải đăng nhập bằng mật khẩu.");
        }
        if (user.getLockedAt() != null) {
            String reason = user.getLockedReason();
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, reason == null || reason.isBlank()
                    ? "Tài khoản đã bị khoá, vui lòng liên hệ hỗ trợ." : "Tài khoản đã bị khoá: " + reason);
        }
        boolean dirty = false;
        if (user.getEmailVerifiedAt() == null) {
            // Tài khoản đăng ký bằng mật khẩu nhưng chưa xác thực: người giữ hộp thư thật vừa chứng minh qua Google.
            // Huỷ mật khẩu cũ + mọi phiên: người đăng ký trước có thể là kẻ chiếm email của người khác.
            user.setEmailVerifiedAt(java.time.Instant.now());
            user.setPasswordHash(null);
            user.setPasswordChangedAt(java.time.Instant.now());
            refreshTokens.revokeAll(user.getId());
            dirty = true;
        }
        if (picture != null && !picture.equals(user.getAvatarUrl())) {
            user.setAvatarUrl(picture);
            dirty = true;
        }
        if (dirty) {
            userRepository.save(user);
        }
        return refreshTokens.issueTokens(user);
    }

    private static String sanitizePictureUrl(String raw) {
        if (raw == null) return null;
        String url = raw.trim();
        if (!url.startsWith("https://") || url.length() > 512) return null;
        return url;
    }

    /** Hai ràng buộc unique trên email: cột (V1__baseline) và lower(email) (V2). */
    private static boolean isEmailUniqueViolation(DataIntegrityViolationException e) {
        String cause = e.getMostSpecificCause().getMessage();
        return cause != null && (cause.contains("uq_users_email_lower") || cause.contains("uk_6dotkott2kjsp8vw4d0m25fb7"));
    }

    private User findUser(String email) {
        return userRepository.findByEmail(User.normalizeEmail(email))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy người dùng."));
    }

    public UserResponse getProfile(String email) {
        return UserResponse.of(findUser(email));
    }

    public UserResponse updateJlptLevel(String email, String newLevel) {
        User user = findUser(email);
        user.setJlptLevel(newLevel);
        return UserResponse.of(userRepository.save(user));
    }

    /** V38: tên hiển thị công khai ở bình luận / đánh giá → AI gắn cờ hoặc chặn thì 400 NAME_REJECTED (AI lỗi thì cho qua). */
    public UserResponse updateProfile(String email, String fullName) {
        User user = findUser(email);
        moderation.requireAcceptableName(fullName);
        user.setFullName(fullName);
        return UserResponse.of(userRepository.save(user));
    }

    /**
     * Mật khẩu cũ phải được kiểm tra ở server; client không được phép bỏ qua bước này.
     * Mọi token phát hành trước đó (cả refresh token ở thiết bị khác) bị thu hồi; trả cặp token mới để phiên hiện tại dùng tiếp.
     */
    public AuthResponse changePassword(String email, String currentPassword, String newPassword) {
        // Độ dài / độ mạnh mật khẩu mới đã được @StrongPassword kiểm tra ở controller
        User user = findUser(email);
        if (user.getPasswordHash() != null) {
            if (currentPassword == null || currentPassword.isBlank()
                    || !passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Mật khẩu hiện tại không đúng!");
            }
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setPasswordChangedAt(java.time.Instant.now());
        user.setMustChangePassword(false);
        userRepository.save(user);
        refreshTokens.revokeAll(user.getId());
        return refreshTokens.issueTokens(user);
    }

}
