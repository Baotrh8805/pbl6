package com.pbl6.flashcard.dto.deck;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Yêu cầu ghép nhiều bộ thẻ nguồn thành một bộ thẻ mới (bản sao COPY hoặc bộ tham chiếu REFERENCE).
 * Quy tắc an toàn: Khi gộp vào bộ có sẵn hoặc tạo bộ tham chiếu, tuyệt đối không cho phép xoá bộ thẻ nguồn.
 */
public record MergeDecksRequest(
        @NotEmpty(message = "Cần chọn ít nhất một bộ thẻ nguồn.")
        @Size(max = 50, message = "Chỉ có thể ghép tối đa 50 bộ thẻ mỗi lần.")
        List<String> sourceDeckIds,
        String targetDeckId,
        @Size(max = 120, message = "Tên bộ thẻ tối đa 120 ký tự.")
        String newDeckTitle,
        @Size(max = 500, message = "Mô tả tối đa 500 ký tự.")
        String newDeckDescription,
        @Size(max = 10, message = "Cấp độ tối đa 10 ký tự.")
        String newDeckLevel,
        UUID folderId,
        Boolean skipDuplicates,
        Boolean keepProgress,
        Boolean deleteSourceDecks,
        String mergeMode,
        Map<String, List<SourceCard>> duplicateChoices
) {
    /** Giữ chữ ký cũ 10 tham số cho mã nguồn / test hiện hữu (mặc định chế độ COPY). */
    public MergeDecksRequest(List<String> sourceDeckIds, String targetDeckId, String newDeckTitle,
                             String newDeckDescription, String newDeckLevel, UUID folderId,
                             Boolean skipDuplicates, Boolean keepProgress, Boolean deleteSourceDecks) {
        this(sourceDeckIds, targetDeckId, newDeckTitle, newDeckDescription, newDeckLevel, folderId,
                skipDuplicates, keepProgress, deleteSourceDecks, null, null);
    }

    public MergeDecksRequest(List<String> sourceDeckIds, String targetDeckId, String newDeckTitle,
                             String newDeckDescription, String newDeckLevel, UUID folderId,
                             Boolean skipDuplicates, Boolean keepProgress, Boolean deleteSourceDecks, String mergeMode) {
        this(sourceDeckIds, targetDeckId, newDeckTitle, newDeckDescription, newDeckLevel, folderId,
                skipDuplicates, keepProgress, deleteSourceDecks, mergeMode, null);
    }

    public record SourceCard(String sourceDeckId, String cardId) {}

    public record DuplicateCard(SourceCard source, String sourceDeckTitle, String term, String reading, String meaning) {}

    public record DuplicateGroup(String term, List<DuplicateCard> cards, SourceCard defaultSource) {}
}
