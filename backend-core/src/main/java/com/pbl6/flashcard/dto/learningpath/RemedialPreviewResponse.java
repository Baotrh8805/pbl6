package com.pbl6.flashcard.dto.learningpath;

import com.pbl6.flashcard.dto.insights.WeaknessResponse.WeakCard;
import java.time.LocalDate;
import java.util.List;

/** Read-only proposal: identifiers are preview keys, not persisted path/chapter/deck IDs. */
public record RemedialPreviewResponse(LocalDate startDate, int days, int dailyCap, boolean overflow, List<Chapter> chapters) {
    public record Chapter(String key, String title, int position, List<Card> cards) {}
    public record Card(WeakCard source, int day, int position, double weight) {}
}
