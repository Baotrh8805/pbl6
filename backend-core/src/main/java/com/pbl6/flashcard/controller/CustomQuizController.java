package com.pbl6.flashcard.controller;

import com.pbl6.flashcard.dto.deck.CustomQuizDtos.*;
import com.pbl6.flashcard.dto.deck.ShareMemberResponse;
import com.pbl6.flashcard.security.CustomUserDetails;
import com.pbl6.flashcard.security.QuizRateLimiter;
import com.pbl6.flashcard.service.CustomQuizService;
import com.pbl6.flashcard.service.QuizAttemptService;
import com.pbl6.flashcard.service.QuizService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** API quản lý Bài kiểm tra riêng (gom nhiều bộ thẻ, chia sẻ đề thi, xem trước câu hỏi và lịch sử theo đề). */
@RestController
@RequestMapping("/api/custom-quizzes")
@Validated
public class CustomQuizController {

    private final CustomQuizService customQuizService;
    private final QuizAttemptService quizAttemptService;
    private final QuizRateLimiter rateLimiter;

    public CustomQuizController(CustomQuizService customQuizService,
                                QuizAttemptService quizAttemptService,
                                QuizRateLimiter rateLimiter) {
        this.customQuizService = customQuizService;
        this.quizAttemptService = quizAttemptService;
        this.rateLimiter = rateLimiter;
    }

    private static Long uid(CustomUserDetails me) {
        return me.getUser().getId();
    }

    @GetMapping
    public List<CustomQuizResponse> list(@AuthenticationPrincipal CustomUserDetails me) {
        Long userId = uid(me);
        quizAttemptService.flushExpired(userId);
        return customQuizService.list(userId);
    }

    @GetMapping("/{quizId}")
    public CustomQuizResponse get(@AuthenticationPrincipal CustomUserDetails me, @PathVariable UUID quizId) {
        Long userId = uid(me);
        quizAttemptService.flushExpired(userId);
        return customQuizService.get(userId, quizId);
    }

    @PostMapping
    public ResponseEntity<CustomQuizResponse> create(@AuthenticationPrincipal CustomUserDetails me,
                                                     @Valid @RequestBody UpsertRequest body) {
        return ResponseEntity.status(HttpStatus.CREATED).body(customQuizService.create(uid(me), body));
    }

    @PutMapping("/{quizId}")
    public CustomQuizResponse update(@AuthenticationPrincipal CustomUserDetails me,
                                     @PathVariable UUID quizId,
                                     @Valid @RequestBody UpsertRequest body) {
        return customQuizService.update(uid(me), quizId, body);
    }

    @DeleteMapping("/{quizId}")
    public ResponseEntity<Void> deleteOrLeave(@AuthenticationPrincipal CustomUserDetails me,
                                              @PathVariable UUID quizId) {
        customQuizService.deleteOrLeave(uid(me), quizId);
        return ResponseEntity.noContent().build();
    }

    /** Tính tổng số thẻ, từ vựng duy nhất và năng lực sinh từng loại câu hỏi trên tập bộ thẻ đã chọn. */
    @PostMapping("/capabilities")
    public MultiDeckCapabilitiesResponse capabilities(@AuthenticationPrincipal CustomUserDetails me,
                                                      @Valid @RequestBody CapabilitiesRequest body) {
        return customQuizService.capabilities(uid(me), body.sourceDeckIds());
    }

    /** Sinh bộ câu hỏi nháp từ các bộ thẻ nguồn để người tạo xem trước và tùy chỉnh ở chế độ Đề cố định. */
    @PostMapping("/preview-questions")
    public List<FixedQuestionDto> previewQuestions(@AuthenticationPrincipal CustomUserDetails me,
                                                   @Valid @RequestBody PreviewQuestionsRequest body) {
        Long userId = uid(me);
        if (body.questionTypes() != null && body.questionTypes().contains(QuizService.CONJUGATION)) {
            rateLimiter.checkCreate(userId);
        }
        return customQuizService.previewQuestions(userId, body);
    }

    /** Xem vài câu mẫu của bài kiểm tra mà không mở lượt làm và không lộ đáp án đúng. */
    @GetMapping("/{quizId}/sample-preview")
    public List<QuizService.Question> samplePreview(@AuthenticationPrincipal CustomUserDetails me,
                                                    @PathVariable UUID quizId,
                                                    @RequestParam(defaultValue = "2") @Min(1) @Max(5) int size) {
        return customQuizService.samplePreview(uid(me), quizId, size);
    }

    // ---------- chia sẻ qua link /q/:token & email ----------

    @GetMapping("/{quizId}/share-link")
    public ShareLinkResponse getShareLink(@AuthenticationPrincipal CustomUserDetails me, @PathVariable UUID quizId) {
        return customQuizService.getShareLink(uid(me), quizId);
    }

    @PostMapping("/{quizId}/share-link")
    public ShareLinkResponse rotateShareLink(@AuthenticationPrincipal CustomUserDetails me,
                                             @PathVariable UUID quizId,
                                             @Valid @RequestBody(required = false) ShareLinkBody body) {
        return customQuizService.rotateShareLink(uid(me), quizId, body == null ? null : body.password());
    }

    @DeleteMapping("/{quizId}/share-link")
    public ResponseEntity<Void> revokeShareLink(@AuthenticationPrincipal CustomUserDetails me,
                                                @PathVariable UUID quizId) {
        customQuizService.revokeShareLink(uid(me), quizId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/share-link/{token}/accept")
    public AcceptShareLinkResponse acceptShareLink(@AuthenticationPrincipal CustomUserDetails me,
                                                   @PathVariable String token,
                                                   @Valid @RequestBody(required = false) ShareLinkBody body) {
        return customQuizService.acceptShareLink(uid(me), token, body == null ? null : body.password());
    }

    @GetMapping("/{quizId}/shares")
    public List<ShareMemberResponse> listShares(@AuthenticationPrincipal CustomUserDetails me,
                                                @PathVariable UUID quizId) {
        return customQuizService.listShares(uid(me), quizId);
    }

    @PutMapping("/{quizId}/shares")
    public List<ShareMemberResponse> shareByEmail(@AuthenticationPrincipal CustomUserDetails me,
                                                  @PathVariable UUID quizId,
                                                  @Valid @RequestBody ShareQuizEmailRequest body) {
        return customQuizService.shareByEmail(uid(me), quizId, body);
    }

    @DeleteMapping("/{quizId}/shares/{userId}")
    public ResponseEntity<Void> unshareUser(@AuthenticationPrincipal CustomUserDetails me,
                                            @PathVariable UUID quizId,
                                            @PathVariable Long userId) {
        customQuizService.unshareUser(uid(me), quizId, userId);
        return ResponseEntity.noContent().build();
    }

    // ---------- lịch sử theo bài kiểm tra ----------

    @GetMapping("/{quizId}/results")
    public QuizHistoryResponse results(@AuthenticationPrincipal CustomUserDetails me, @PathVariable UUID quizId) {
        Long userId = uid(me);
        quizAttemptService.flushExpired(userId);
        return customQuizService.results(userId, quizId);
    }
}
