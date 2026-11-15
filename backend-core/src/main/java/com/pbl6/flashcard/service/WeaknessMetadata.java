package com.pbl6.flashcard.service;

import com.pbl6.flashcard.model.Flashcard;
import com.pbl6.flashcard.service.dictionary.DictionaryAiClient;
import com.pbl6.flashcard.service.dictionary.DictionaryStore;
import org.springframework.stereotype.Service;
import java.util.*;

@Service
public class WeaknessMetadata {
    public record Metadata(String level, List<String> types) {}
    private final DictionaryAiClient dictionary;
    private final DictionaryStore stored;
    private final TtlCache<String, Metadata> cache = new TtlCache<>(600_000, 10_000, System::currentTimeMillis);
    public WeaknessMetadata(DictionaryAiClient dictionary, DictionaryStore stored) { this.dictionary=dictionary; this.stored=stored; }

    public Map<String, Metadata> classify(List<Flashcard> cards) {
        Map<String, Metadata> out = new HashMap<>();
        List<Flashcard> missing = new ArrayList<>();
        for (Flashcard f : cards) { Metadata m=cache.get(key(f), () -> null); if(m==null) missing.add(f); else out.put(f.getId(),m); }
        Map<String, DictionaryStore.Meaning> meanings = stored.meaningsByTerm(missing.stream().map(f -> term(f)).distinct().toList());
        for(int from=0; from<missing.size(); from+=200) {
            List<Flashcard> batch=missing.subList(from,Math.min(from+200,missing.size()));
            Map<String, com.fasterxml.jackson.databind.JsonNode> info=new HashMap<>();
            boolean fetched=false;
            try {
                var result=dictionary.classifications(batch.stream().map(f -> {
                    Map<String,Object> item=new LinkedHashMap<>(); item.put("ref",f.getId()); item.put("term",term(f)); item.put("reading",f.getReading()); return item;
                }).toList());
                if(result!=null) { result.path("items").forEach(n -> info.put(n.path("ref").asText(),n)); fetched=true; }
            } catch(RuntimeException ignored) { /* Existing card/CSV metadata remains usable while ai-service is unavailable. */ }
            for(Flashcard f:batch) {
                var n=info.get(f.getId());
                var saved=meanings.get(DictionaryStore.termKey(term(f), f.getReading()));
                if(saved==null) saved=meanings.get(DictionaryStore.termKey(term(f),""));
                String level=f.getLevel();
                if(level==null && saved!=null) level=saved.level();
                if(level==null && n!=null) level=n.path("level").asText(null);
                List<String> pos=new ArrayList<>(); if(n!=null) n.path("pos").forEach(p -> pos.add(p.asText()));
                if(f.getPos()!=null) pos.add(f.getPos());
                Metadata m=new Metadata(level, types(f.getKind(),term(f),pos)); out.put(f.getId(),m);
                if(fetched) cache.get(key(f), () -> m);
            }
        }
        return out;
    }
    private static String key(Flashcard f) { return f.getKind()+"|"+f.getLevel()+"|"+f.getPos()+"|"+term(f)+"|"+f.getReading(); }
    private static String term(Flashcard f) { return f.getTerm().replaceFirst("\\s*[（(][A-Za-z/する ]+[）)]\\s*$", "").strip(); }
    static List<String> types(String kind,String term,List<String> pos) {
        LinkedHashSet<String> types=new LinkedHashSet<>();
        types.add("grammar".equals(kind)?"grammar":"vocab");
        boolean classified="grammar".equals(kind);
        for(String tag:pos) {
            String p=tag.toLowerCase(Locale.ROOT);
            if(p.equals("pn") || p.contains("代名詞")) { types.add("pronoun"); classified=true; }
            if(p.equals("num") || p.contains("数詞")) { types.add("numeral"); classified=true; }
            if(p.equals("conj") || p.contains("接続詞")) { types.add("conjunction"); classified=true; }
            if(p.equals("int") || p.contains("感動詞")) { types.add("interjection"); classified=true; }
            if(p.equals("pref") || p.contains("接頭")) { types.add("prefix"); classified=true; }
            if(p.equals("suf") || p.contains("接尾")) { types.add("suffix"); classified=true; }
            if(p.startsWith("aux") || p.contains("助動詞")) { types.add("auxiliary"); classified=true; }
            if(p.equals("prt") || p.contains("助詞")) { types.add("particle"); classified=true; }
            if(p.startsWith("adv") || p.contains("副詞")) { types.add("adverb"); classified=true; }
            if(p.equals("n") || p.startsWith("n-") || p.contains("名詞") && !p.contains("代名詞")) { types.add("noun"); classified=true; }
            if(p.matches("v[1-9].*|vs.*|vk|vn|vr") || p.contains("動詞") && !p.contains("形容") && !p.contains("助動詞")) { types.add("verb"); classified=true; }
            if(p.startsWith("adj") || p.contains("形容")) { types.add("adjective"); classified=true; }
            if(p.equals("on-mim") || p.equals("onomatopoeic") || p.contains("擬音") || p.contains("擬態")) { types.add("reduplicative"); classified=true; }
        }
        if(term.matches("[\\p{IsKatakana}ー・\\s]+")) { types.add("katakana"); }
        if(!classified) types.add("other");
        return List.copyOf(types);
    }
    /** First usable dictionary POS wins; broad card categories and writing system are not parts of speech. */
    static String primaryType(String kind, List<String> types) {
        if ("grammar".equals(kind) || types == null) return "other";
        return types.stream().filter(t -> Set.of("noun","verb","adjective","particle","adverb","reduplicative","pronoun","numeral","conjunction","interjection","prefix","suffix","auxiliary").contains(t))
                .findFirst().orElse("other");
    }
    static String typeLabel(String type) {
        return switch(type) {
            case "noun" -> "Danh từ"; case "verb" -> "Động từ"; case "adjective" -> "Tính từ";
            case "particle" -> "Trợ từ"; case "adverb" -> "Phó từ"; case "reduplicative" -> "Từ láy";
            case "pronoun" -> "Đại từ"; case "numeral" -> "Số từ"; case "conjunction" -> "Liên từ";
            case "interjection" -> "Thán từ"; case "prefix" -> "Tiền tố"; case "suffix" -> "Hậu tố"; case "auxiliary" -> "Trợ động từ";
            default -> "Khác";
        };
    }
}
