package com.pbl6.flashcard.dto.deck;

import java.time.Instant;
import java.util.UUID;

/**
 * Một lượt làm quiz đã nộp trong lịch sử.
 * <ul>
 *   <li>targetType: "deck" (đề có sẵn từ 1 bộ thẻ) | "custom" (bài kiểm tra riêng gom nhiều bộ thẻ)</li>
 *   <li>deckTitle: tiêu đề hiển thị của bài kiểm tra (tên bộ thẻ hoặc tên bài kiểm tra riêng)</li>
 *   <li>attemptId: id bản chụp lượt làm để xem lại chi tiết đáp án từng câu</li>
 *   <li>durationSeconds: thời gian làm bài thực tế (giây)</li>
 * </ul>
 */
public record QuizResultResponse(
        String deckId,
        String deckTitle,
        int score,
        int total,
        String mode,
        Instant createdAt,
        UUID attemptId,
        UUID customQuizId,
        String targetType,
        Integer durationSeconds
) {
    public QuizResultResponse(String deckId, String deckTitle, int score, int total, String mode, Instant createdAt) {
        this(deckId, deckTitle, score, total, mode, createdAt, null, null,
                deckId != null ? "deck" : "custom", null);
    }
}
