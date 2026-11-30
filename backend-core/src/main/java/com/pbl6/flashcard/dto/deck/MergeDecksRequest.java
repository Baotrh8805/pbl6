package com.pbl6.flashcard.dto.deck;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Yêu cầu ghép nhiều bộ thẻ nguồn thành một bộ thẻ mới hoặc gộp vào một bộ thẻ đã có sẵn.
 * Quy tắc an toàn: Khi targetDeckId != null (gộp vào bộ có sẵn), tuyệt đối không cho phép xoá bộ thẻ gốc.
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
        Boolean deleteSourceDecks
) {}
