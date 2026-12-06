package com.pbl6.flashcard.service.dictionary;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Attach stored Vietnamese meanings without translating or modifying cached upstream JSON. */
public final class StoredMeaningOverlay {
    private StoredMeaningOverlay() {}

    private record Target(ObjectNode node, String key, String term, String reading) {}

    public static JsonNode apply(JsonNode source, DictionaryStore store) {
        if (source == null) return null;
        JsonNode out = source.deepCopy();
        List<Target> targets = new ArrayList<>();
        collect(out, targets);
        Set<String> keys = new LinkedHashSet<>();
        Set<String> terms = new LinkedHashSet<>();
        for (Target t : targets) {
            if (t.key() != null) keys.add(t.key());
            if (t.term() != null) terms.add(t.term());
        }
        Map<String, DictionaryStore.Meaning> byKey = keys.isEmpty() ? Map.of() : store.meanings(keys);
        Map<String, DictionaryStore.Meaning> byTerm = terms.isEmpty() ? Map.of() : store.meaningsByTerm(terms);
        for (Target t : targets) {
            DictionaryStore.Meaning m = t.key() == null ? null : byKey.get(t.key());
            if (m == null && t.term() != null && (t.key() == null || t.key().startsWith("w:jlpt:"))) {
                m = byTerm.get(DictionaryStore.termKey(t.term(), t.reading()));
                if (m == null) m = byTerm.get(DictionaryStore.termKey(t.term(), ""));
            }
            if (m != null && m.meaningVi() != null && !m.meaningVi().isBlank()) t.node().put("meaningVi", m.meaningVi());
        }
        return out;
    }

    private static void collect(JsonNode node, List<Target> out) {
        if (node instanceof ObjectNode o) {
            String key = text(o, "key");
            String kanji = text(o, "kanji");
            if (kanji == null && o.has("meaningEn")) kanji = text(o, "char");
            String id = text(o, "id");
            if (key == null && id != null && id.startsWith("k:")) key = id;
            if (key == null && kanji != null) key = "k:" + kanji;
            if (key == null && text(o, "part") != null) key = "k:" + text(o, "part");
            String term = text(o, "term");
            if (term == null) term = text(o, "lemma");
            if (term == null && "word".equals(text(o, "type"))) term = text(o, "label");
            if (term == null) term = text(o, "headKanji");
            if (term == null) term = text(o, "headKana");
            if (key != null || term != null) out.add(new Target(o, key, term, text(o, "reading")));
        }
        if (node.isContainerNode()) node.forEach(child -> collect(child, out));
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value != null && value.isTextual() && !value.asText().isBlank() ? value.asText().strip() : null;
    }
}
