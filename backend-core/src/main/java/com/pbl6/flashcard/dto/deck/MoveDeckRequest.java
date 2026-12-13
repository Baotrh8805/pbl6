package com.pbl6.flashcard.dto.deck;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.util.UUID;

public record MoveDeckRequest(@JsonProperty(value = "folderId", required = true) UUID folderId) {}
