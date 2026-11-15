package com.pbl6.flashcard.service.dictionary;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class StoredMeaningOverlayTest {
    private final ObjectMapper json = new ObjectMapper();
    private final DictionaryStore store = mock(DictionaryStore.class);

    private DictionaryStore.Meaning meaning(String key, String term, String reading, String vi) {
        return new DictionaryStore.Meaning(key, term, reading, "N5", vi, "VERIFIED", "ADMIN", null, null, null, null, null);
    }

    @Test
    void matches_graph_words_by_spelling_and_reading_without_mutating_upstream() throws Exception {
        var source = json.readTree("""
                {"nodes":[{"type":"word","label":"大人","reading":"おとな","meaning":"adult"},
                          {"type":"word","label":"大人","reading":"たいじん","meaning":"great person"}]}
                """);
        when(store.meaningsByTerm(any())).thenReturn(Map.of("大人|おとな", meaning("w:1", "大人", "おとな", "người lớn")));
        var result = StoredMeaningOverlay.apply(source, store);
        assertEquals("người lớn", result.at("/nodes/0/meaningVi").asText());
        assertTrue(result.at("/nodes/1/meaningVi").isMissingNode());
        assertFalse(source.at("/nodes/0").has("meaningVi"));
        assertEquals("adult", result.at("/nodes/0/meaning").asText());
    }

    @Test
    void overlays_kanji_and_nested_examples_and_reads_latest_meanings_each_time() throws Exception {
        var source = json.readTree("""
                {"items":[{"kanji":"人","meaningEn":"person","on":[{"examples":[
                  {"term":"日本人","reading":"ニホンジン","meaning":"Japanese person"}]}]}]}
                """);
        when(store.meanings(any())).thenReturn(Map.of("k:人", meaning("k:人", "人", null, "người")));
        when(store.meaningsByTerm(any())).thenReturn(Map.of("日本人|にほんじん", meaning("w:2", "日本人", "にほんじん", "người Nhật")));
        var result = StoredMeaningOverlay.apply(source, store);
        assertEquals("người", result.at("/items/0/meaningVi").asText());
        assertEquals("người Nhật", result.at("/items/0/on/0/examples/0/meaningVi").asText());
        when(store.meanings(any())).thenReturn(Map.of("k:人", meaning("k:人", "人", null, "con người")));
        assertEquals("con người", StoredMeaningOverlay.apply(source, store).at("/items/0/meaningVi").asText());
    }
}
