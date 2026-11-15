package com.pbl6.flashcard.dto.learningpath;
import java.util.UUID;

/** id is an extraction item in a draft, or a flashcard in an active path. */
public record PathPlacement(String id, UUID chapterId, String term, String reading, String meaning,
                            int dayIndex, boolean learned) {}
