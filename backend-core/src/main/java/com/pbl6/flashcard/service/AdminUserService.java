package com.pbl6.flashcard.service;

import com.pbl6.flashcard.dto.admin.AdminPage;
import com.pbl6.flashcard.dto.admin.AdminUserPatch;
import com.pbl6.flashcard.dto.admin.AdminUserResponse.Detail;
import com.pbl6.flashcard.dto.admin.AdminUserResponse.Row;
import com.pbl6.flashcard.model.Role;
import com.pbl6.flashcard.model.User;
import com.pbl6.flashcard.repository.*;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Admin Panel > Người dùng. Mọi thao tác ghi: kiểm tra bậc (requireBelow) + audit trong cùng transaction. */
@Service
public class AdminUserService {

    private final UserRepository users;
    private final DeckRepository decks;
    private final FlashcardRepository cards;
    private final ExtractionJobRepository jobs;
    private final QuizResultRepository quizzes;
    private final RefreshTokenRepository sessions;
    private final RefreshTokenService refreshTokens;
    private final AuditService audit;
    private final EmailVerificationTokenRepository verificationTokens;
    private final com.pbl6.flashcard.service.moderation.ModerationStore moderationStore;

    public AdminUserService(UserRepository users, DeckRepository decks, FlashcardRepository cards,
                            ExtractionJobRepository jobs, QuizResultRepository quizzes, RefreshTokenRepository sessions,
                            RefreshTokenService refreshTokens, AuditService audit, NotificationService notifications,
                            EmailVerificationTokenRepository verificationTokens,
                            com.pbl6.flashcard.service.moderation.ModerationStore moderationStore) {
        this.moderationStore = moderationStore;
        this.notifications = notifications;
        this.verificationTokens = verificationTokens;
        this.users = users;
        this.decks = decks;
        this.cards = cards;
        this.jobs = jobs;
        this.quizzes = quizzes;
        this.sessions = sessions;
        this.refreshTokens = refreshTokens;
        this.audit = audit;
    }

    /** Chuỗi tìm kiếm LIKE: '!' là ký tự escape; %, _ là chữ thường. Dùng chung cho các danh sách admin. */
    public static String likePattern(String input) {
        if (input == null || input.isBlank()) return "";
        String escaped = input.trim().toLowerCase(Locale.ROOT)
                .replace("!", "!!").replace("%", "!%").replace("_", "!_");
        return "%" + escaped + "%";
    }

    @Transactional(readOnly = true)
    public AdminPage<Row> list(String q, Role role, Boolean premium, Boolean locked, Boolean verified, int page, int size) {
        Page<User> p = users.search(likePattern(q), role, premium, locked, verified, PageRequest.of(page, size));
        Map<Long, Long> deckCounts = p.isEmpty() ? Map.of()
                : decks.countByOwnerIds(p.getContent().stream().map(User::getId).toList()).stream()
                        .collect(Collectors.toMap(DeckRepository.OwnerCount::getOwnerId, DeckRepository.OwnerCount::getN));
        return AdminPage.of(p, p.getContent().stream().map(u -> Row.of(u, deckCounts.getOrDefault(u.getId(), 0L))).toList());
    }

    @Transactional(readOnly = true)
    public Detail detail(Long id) {
        return detail(find(id));
    }

    private Detail detail(User u) {
        Instant now = Instant.now();
        return new Detail(u.getId(), u.getEmail(), u.getFullName(), u.getJlptLevel(), u.getRole(), u.getIsPremium(), u.getPremiumUntil(),
                u.getLockedAt(), u.getLockedReason(), u.getCreatedAt(), u.getExtractionDailyLimit(),
                decks.countByOwnerId(u.getId()), cards.countByDeck_OwnerId(u.getId()),
                jobs.countByUserId(u.getId()), jobs.countByUserIdAndCreatedAtAfter(u.getId(), now.minus(Duration.ofHours(24))),
                quizzes.countByUserId(u.getId()), users.lastReviewAt(u.getId()),
                sessions.countByUserIdAndExpiresAtAfter(u.getId(), now), u.isMustChangePassword(), u.getEmailVerifiedAt() != null,
                AccountDeletionService.isDeleted(u),
                u.getCommentLockedUntil() != null && u.getCommentLockedUntil().isAfter(now) ? u.getCommentLockedUntil() : null,
                moderationStore.countBlockedSince(u.getId(), now.minus(Duration.ofDays(30))));
    }

    /**
     * Xác thực email hộ (người dùng không nhận được mail, hộp thư công ty chặn link...). Theo quy tắc bậc như mọi thao tác ghi.
     * Đã xác thực rồi -> trả chi tiết, không ghi gì và không audit (thao tác không đổi dữ liệu). Link còn trong hộp thư bị huỷ.
     */
    @Transactional
    public Detail verifyEmail(User actor, Long id) {
        User target = find(id);
        requireBelow(actor, target);
        if (target.getEmailVerifiedAt() == null) {
            target.setEmailVerifiedAt(Instant.now());
            users.save(target);
            verificationTokens.deleteByUserId(target.getId());
            audit.log(actor.getId(), "USER_VERIFY_EMAIL", "USER", String.valueOf(id), Map.of("email", target.getEmail()));
        }
        return detail(target);
    }

    private final NotificationService notifications;

    @Transactional
    public Detail patch(User actor, Long id, AdminUserPatch req) {
        User target = find(id);
        requireBelow(actor, target);
        Integer newLimit = Boolean.TRUE.equals(req.clearLimit()) ? null : req.extractionDailyLimit();
        boolean limitGiven = Boolean.TRUE.equals(req.clearLimit()) || req.extractionDailyLimit() != null;
        // Tài khoản đã tự xoá: khoá lại (locked=true) là no-op nên vẫn cho qua, mọi thay đổi khác -> 409 (xem requireNotDeleted)
        if (Boolean.FALSE.equals(req.locked())) requireNotDeleted(target, AccountDeletionService.CANNOT_UNLOCK);
        if (req.premium() != null || limitGiven) requireNotDeleted(target, AccountDeletionService.CANNOT_CHANGE);
        Map<String, Object> changes = new HashMap<>();

        String givenReason = req.lockedReason() != null && !req.lockedReason().isBlank() ? req.lockedReason().trim() : null;
        if (req.locked() != null && req.locked() != (target.getLockedAt() != null)) {
            changes.putAll(AuditService.diff("locked", !req.locked(), req.locked()));
            // Làm tròn xuống micro giây (= timestamptz) để response lúc khoá và mọi lần đọc sau từ DB cùng một chuỗi
            target.setLockedAt(req.locked() ? Instant.now().truncatedTo(ChronoUnit.MICROS) : null);
            String reason = req.locked() ? givenReason : null;
            target.setLockedReason(reason);
            if (reason != null) changes.put("reason", reason);
            if (req.locked()) refreshTokens.revokeAll(target.getId());
        } else if (Boolean.TRUE.equals(req.locked()) && target.getLockedAt() != null && givenReason != null
                && !givenReason.equals(target.getLockedReason())) {
            // Đã khoá + gửi lý do khác: đổi lý do (trước đây 200 mà lặng lẽ giữ lý do cũ). Mốc khoá giữ nguyên, phiên đã bị thu hồi
            // lúc khoá. Khiếu nại đã gửi giữ lockedReasonAtSubmit đã chụp (STAFF-07), chỉ lockedReason "hiện tại" đổi. Lý do rỗng /
            // thiếu = giữ nguyên, như "khoá lại" vẫn là no-op. Tài khoản đã tự xoá: lý do khoá vĩnh viễn không đổi được -> 409.
            requireNotDeleted(target, AccountDeletionService.CANNOT_CHANGE);
            changes.putAll(AuditService.diff("lockedReason", target.getLockedReason(), givenReason));
            target.setLockedReason(givenReason);
        }
        if (req.premium() != null) {
            // premiumUntil chỉ có nghĩa khi premium = true; null = vĩnh viễn. Gửi premium=true lần nữa với hạn khác = đổi hạn.
            // Cắt xuống micro giây như timestamptz lưu được (DB làm tròn: …59.999999999Z thành giây sau): response = bản đọc lại,
            // và gửi lại cùng hạn so khớp giá trị đã lưu nên không thành "đổi hạn" với audit + thông báo thừa
            Instant until = req.premium() && req.premiumUntil() != null ? req.premiumUntil().truncatedTo(ChronoUnit.MICROS) : null;
            boolean was = Boolean.TRUE.equals(target.getIsPremium());
            if (was != req.premium() || !Objects.equals(until, target.getPremiumUntil())) {
                changes.putAll(AuditService.diff("premium", target.getIsPremium(), req.premium()));
                if (!Objects.equals(until, target.getPremiumUntil())) {
                    changes.putAll(AuditService.diff("premiumUntil", target.getPremiumUntil(), until));
                }
                target.setIsPremium(req.premium());
                target.setPremiumUntil(until);
                Map<String, Object> p = new HashMap<>();
                p.put("premium", req.premium());
                p.put("until", until == null ? null : until.toString());
                notifications.notify(target.getId(), com.pbl6.flashcard.model.Notification.PREMIUM_CHANGED, p);
            }
        }
        // V38: khoá / mở khoá bình luận mềm (false = mở sớm; true = khoá 24 giờ từ bây giờ)
        if (req.commentLocked() != null) {
            Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
            boolean lockedNow = target.getCommentLockedUntil() != null && target.getCommentLockedUntil().isAfter(now);
            if (req.commentLocked() != lockedNow) {
                Instant until = req.commentLocked() ? now.plus(com.pbl6.flashcard.service.moderation.ModerationPolicy.LOCK_FOR) : null;
                changes.putAll(AuditService.diff("commentLocked", lockedNow, req.commentLocked()));
                target.setCommentLockedUntil(until);
                if (until != null) {
                    notifications.notify(target.getId(), com.pbl6.flashcard.model.Notification.MOD_COMMENT_LOCKED,
                            Map.of("until", until.toString(), "byAdmin", true));
                } else {
                    notifications.notify(target.getId(), com.pbl6.flashcard.model.Notification.MOD_COMMENT_UNLOCKED,
                            Map.of("byAdmin", true));
                }
            }
        }
        if (limitGiven && !Objects.equals(newLimit, target.getExtractionDailyLimit())) {
            changes.putAll(AuditService.diff("extractionDailyLimit", target.getExtractionDailyLimit(), newLimit));
            target.setExtractionDailyLimit(newLimit);
        }

        if (!changes.isEmpty()) {
            users.save(target);
            String action = changes.containsKey("locked") ? (Boolean.TRUE.equals(req.locked()) ? "USER_LOCK" : "USER_UNLOCK")
                    : changes.containsKey("lockedReason") ? "USER_LOCK_REASON"
                    : changes.containsKey("commentLocked") ? (Boolean.TRUE.equals(req.commentLocked()) ? "USER_COMMENT_LOCK" : "USER_COMMENT_UNLOCK")
                    : changes.containsKey("premium") ? "USER_PREMIUM" : "USER_LIMIT";
            audit.log(actor.getId(), action, "USER", String.valueOf(id), changes);
        }
        return detail(target);
    }

    /** Chỉ SUPER_ADMIN (controller). Thu hồi phiên để frontend nạp lại layout đúng vai trò khi đăng nhập lại. */
    @Transactional
    public Detail changeRole(User actor, Long id, Role role) {
        User target = find(id);
        requireNotSelf(actor, target);
        requireNotDeleted(target, AccountDeletionService.CANNOT_CHANGE);
        if (target.getRole() != role) {
            audit.log(actor.getId(), "USER_ROLE", "USER", String.valueOf(id), AuditService.diff("role", target.getRole(), role));
            target.setRole(role);
            users.save(target);
            refreshTokens.revokeAll(target.getId());
            notifications.notify(target.getId(), com.pbl6.flashcard.model.Notification.ROLE_CHANGED, Map.of("role", role.name()));
        }
        return detail(target);
    }

    /** Thu hồi refresh token + đánh dấu mọi access token cũ không còn giá trị; mật khẩu không đổi. */
    @Transactional
    public void revokeSessions(User actor, Long id) {
        User target = find(id);
        requireBelow(actor, target);
        refreshTokens.revokeAll(target.getId());
        target.setPasswordChangedAt(Instant.now());
        users.save(target);
        audit.log(actor.getId(), "USER_REVOKE_SESSIONS", "USER", String.valueOf(id), null);
    }

    private User find(Long id) {
        return users.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy người dùng."));
    }

    private static void requireNotSelf(User actor, User target) {
        if (actor.getId().equals(target.getId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Không thể thao tác trên tài khoản của chính bạn.");
        }
    }

    /**
     * Tài khoản đã tự xoá chỉ còn là hàng giữ FK (bộ thẻ public, đánh giá, nhật ký) với email ẩn danh, mật khẩu ngẫu nhiên:
     * mở khoá là hồi sinh tài khoản chủ nhân đã yêu cầu xoá (Nghị định 13/2023), còn vai trò / Premium / hạn mức thì không ai
     * dùng nữa. 409 (trạng thái tài khoản không cho phép) thay vì 403: admin có quyền, chỉ là tài khoản không còn.
     */
    private static void requireNotDeleted(User target, String message) {
        if (AccountDeletionService.isDeleted(target)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, message);
        }
    }

    /** Chỉ thao tác lên người có bậc thấp hơn mình. */
    private static void requireBelow(User actor, User target) {
        requireNotSelf(actor, target);
        if (target.getRole().rank() >= actor.getRole().rank()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không có quyền thao tác trên tài khoản này.");
        }
    }
}
