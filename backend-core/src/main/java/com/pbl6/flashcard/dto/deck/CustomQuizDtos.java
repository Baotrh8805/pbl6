package com.pbl6.flashcard.dto.deck;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** DTO phục vụ tạo, chỉnh sửa, chia sẻ và thống kê lịch sử cho Bài kiểm tra riêng (CustomQuiz). */
public final class CustomQuizDtos {

    private CustomQuizDtos() {}

    /** Một câu hỏi trong đề cố định (FIXED) hoặc bản xem trước để người tạo tùy chỉnh trước khi lưu. */
    public record FixedQuestionDto(
            String id,
            String cardId,
            @NotBlank @Size(max = 500) String prompt,
            @Size(max = 255) String reading,
            @NotNull @Size(min = 2, max = 6) List<@NotBlank @Size(max = 500) String> options,
            @Min(0) @Max(5) int correctIndex,
            @Size(max = 2000) String explanation,
            String type
    ) {}

    /** Tạo mới hoặc cập nhật bài kiểm tra riêng. */
    public record UpsertRequest(
            @NotBlank @Size(max = 200) String title,
            @Size(max = 1000) String description,
            @Pattern(regexp = "N5|N4|N3|N2|N1") String level,
            @Size(max = 50) List<@NotBlank String> sourceDeckIds,
            @Min(1) @Max(100) int questionCount,
            @Min(30) @Max(10800) Integer timeLimitSeconds,
            @Size(max = 5) List<@NotNull @Pattern(regexp = QuizAttemptDtos.QUESTION_TYPES) String> questionTypes,
            @Pattern(regexp = "DYNAMIC|FIXED") String generationMode,
            @Size(max = 100) List<@Valid FixedQuestionDto> fixedQuestions,
            Boolean shuffleQuestions,
            Boolean shuffleOptions
    ) {}

    /** Sinh câu hỏi nháp từ 1..N bộ thẻ để người tạo xem trước / chỉnh sửa câu hỏi & đáp án. */
    public record PreviewQuestionsRequest(
            @NotNull @Size(min = 1, max = 50) List<@NotBlank String> sourceDeckIds,
            @Min(1) @Max(100) int questionCount,
            @Size(max = 5) List<@NotNull @Pattern(regexp = QuizAttemptDtos.QUESTION_TYPES) String> questionTypes
    ) {}

    /** Kiểm tra số thẻ và năng lực sinh từng dạng câu hỏi trên nhiều bộ thẻ gộp lại. */
    public record CapabilitiesRequest(
            @NotNull @Size(max = 50) List<@NotBlank String> sourceDeckIds
    ) {}

    public record MultiDeckCapabilitiesResponse(
            int totalCards,
            int distinctTerms,
            QuizCapabilitiesResponse capabilities
    ) {}

    public record SourceDeckInfo(
            String id,
            String title,
            String level,
            int cardCount
    ) {}

    public record CustomQuizResponse(
            UUID id,
            String title,
            String description,
            String level,
            int questionCount,
            Integer timeLimitSeconds,
            List<String> questionTypes,
            String generationMode,
            List<FixedQuestionDto> fixedQuestions,
            boolean shuffleQuestions,
            boolean shuffleOptions,
            boolean isOwner,
            Long ownerId,
            String ownerName,
            List<SourceDeckInfo> sourceDecks,
            int totalSourceCards,
            int shareCount,
            boolean hasShareLink,
            int myAttemptCount,
            Integer myBestScore,
            Integer myBestTotal,
            Integer myBestPct,
            Integer myLastScore,
            Integer myLastTotal,
            Instant myLastAttemptAt,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ShareLinkBody(@Size(max = 72) String password) {}

    public record ShareLinkResponse(String token, boolean hasPassword) {}

    public record AcceptShareLinkResponse(UUID quizId, String title, String access) {}

    public record ShareQuizEmailRequest(@NotBlank @Email @Size(max = 255) String email) {}

    public record ParticipantResultDto(
            Long userId,
            String fullName,
            String email,
            int score,
            int total,
            String mode,
            UUID attemptId,
            Integer durationSeconds,
            Instant createdAt
    ) {}

    public record QuizHistoryResponse(
            UUID quizId,
            String title,
            boolean isOwner,
            List<QuizResultResponse> myResults,
            List<ParticipantResultDto> participantResults
    ) {}

    public record PagedQuizResultsResponse(
            List<QuizResultResponse> items,
            int page,
            int size,
            long totalElements,
            int totalPages
    ) {}
}
