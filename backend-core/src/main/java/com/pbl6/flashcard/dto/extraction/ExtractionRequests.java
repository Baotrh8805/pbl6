package com.pbl6.flashcard.dto.extraction;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import com.pbl6.flashcard.dto.deck.DeckRequest.Card;

import java.util.List;
import java.util.UUID;

/** Body JSON của các endpoint /api/extractions/{id}/... */
public final class ExtractionRequests {

    private ExtractionRequests() {}

    /** PUT /text: văn bản đã sửa tay, phân tích lại từ bước ANALYZE. */
    public record TextUpdate(@NotBlank @Size(max = 50_000) String text) {}

    /** PATCH /items: mỗi phần tử sửa một item; trường null = giữ nguyên. level "" = bỏ cấp (null). */
    public record ItemPatch(@NotNull UUID id, Boolean selected,
                            @Size(max = 200) String term,
                            @Size(max = 200) String reading,
                            @Size(max = 1000) String meaningVi,
                            @Size(max = 1000) String meaningEn,
                            @Pattern(regexp = "N[1-5]|") String level,
                            @Size(max = 500) String example,
                            @Size(max = 500) String exampleVi) {
        public ItemPatch(UUID id, Boolean selected, String term, String reading, String meaningVi, String meaningEn, String level) {
            this(id, selected, term, reading, meaningVi, meaningEn, level, null, null);
        }
    }

    /** POST /decks: danh sách bộ từ vựng đã chia; vocab giữ cho client cũ tạo một bộ. */
    public record CreateDecks(@Valid DeckSpec vocab,
                              @Size(min = 1, max = 150) List<@NotNull @Valid PlannedDeck> decks) {
    }

    /** Bản chia bộ thẻ đã được người dùng xem và chỉnh sửa trước khi lưu. */
    public record PlannedDeck(@NotBlank @Size(max = 200) String title, UUID folderId,
                              @NotBlank @Pattern(regexp = "N[1-5]") String level,
                              @NotNull @Size(min = 1, max = 1000) List<@NotNull @Valid Card> cards) {}

    public record DeckSpec(@NotBlank @Size(max = 200) String title, UUID folderId,
                           @Pattern(regexp = "N[1-5]") String level) {}
}
