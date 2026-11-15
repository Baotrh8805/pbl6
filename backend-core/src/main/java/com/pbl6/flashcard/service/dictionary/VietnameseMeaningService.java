package com.pbl6.flashcard.service.dictionary;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.pbl6.flashcard.security.DictionaryRateLimiter;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import com.pbl6.flashcard.model.ExtractionItem;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;

/** Shared write-through Vietnamese dictionary: read saved definitions first, translate missing entries once, persist them. */
@Service
public class VietnameseMeaningService {
    private final DictionaryStore store;
    private final DictionaryAiClient ai;
    private final Map<String,CompletableFuture<Void>> inFlight=new ConcurrentHashMap<>();
    private final Map<String,Long> retryAfter=new ConcurrentHashMap<>();
    public VietnameseMeaningService(DictionaryStore store,DictionaryAiClient ai,DictionaryRateLimiter limiter) { this.store=store;this.ai=ai; }
    private record Target(ObjectNode node,String key,String term,String reading,String english,String level) {}

    public Map<UUID,String> meaningsForItems(List<ExtractionItem> items,Map<UUID,String> keys) {
        var refs=JsonNodeFactory.instance.arrayNode();
        for(var item:items) if(item.getMeaningVi()==null) {
            var node=refs.addObject();node.put("ref",item.getId().toString());node.put("term",item.getTerm());
            node.put("reading",item.getReading());node.put("meaningEn",item.getMeaningEn());node.put("level",item.getLevel());
            if(keys.containsKey(item.getId())) node.put("key",keys.get(item.getId()));
        }
        Map<UUID,String> result=new HashMap<>();
        if(refs.isEmpty()) return result;
        for(var node:enrich(0,refs)) {String vi=text(node,"meaningVi");if(vi!=null) result.put(UUID.fromString(node.path("ref").asText()),vi);}
        return result;
    }

    public JsonNode enrich(long uid,JsonNode source) {
        JsonNode out=StoredMeaningOverlay.apply(source,store);
        if(out==null) return null;
        List<Target> targets=new ArrayList<>(); collect(out,targets);
        Map<String,Target> missing=new LinkedHashMap<>();
        long now=System.currentTimeMillis();
        for(Target t:targets) if(text(t.node(),"meaningVi")==null && t.english()!=null && retryAfter.getOrDefault(t.key(),0L)<=now) missing.putIfAbsent(t.key(),t);
        List<Target> list=new ArrayList<>(missing.values());
        List<CompletableFuture<Void>> waiting=new ArrayList<>();
        for(int offset=0;offset<list.size();offset+=20) {
            List<Target> reserved=new ArrayList<>();
            Map<String,CompletableFuture<Void>> owned=new HashMap<>();
            for(Target t:list.subList(offset,Math.min(offset+20,list.size()))) {
                var mine=new CompletableFuture<Void>();var other=inFlight.putIfAbsent(t.key(),mine);
                if(other==null) { reserved.add(t);owned.put(t.key(),mine); } else waiting.add(other);
            }
            if(reserved.isEmpty()) continue;
            try {
                List<Map<String,Object>> requests=reserved.stream().map(t->{
                    Map<String,Object> m=new LinkedHashMap<>();m.put("ref",t.key());m.put("kind",t.key().startsWith("k:")?"kanji":"word");
                    m.put("forms",t.term()+(t.reading()!=null?"【"+t.reading()+"】":""));m.put("glossEn",t.english());m.put("needMeaning",true);m.put("examples",List.of());return m;
                }).toList();
                JsonNode response=ai.vietnameseMeanings(requests);
                if(response==null) throw new IllegalStateException("Missing dictionary translation response");
                Map<String,Target> accepted=new HashMap<>();reserved.forEach(t->accepted.put(t.key(),t));
                for(JsonNode result:response.path("items")) {
                    Target t=accepted.get(result.path("ref").asText());String vi=text(result,"meaningVi");
                    if(t==null || vi==null || vi.length()>1000 || DictionaryKeys.hasJapanese(vi)) continue;
                    store.insertMachineMeaning(t.key(),t.term(),t.reading(),t.level(),vi,"REFERENCE_MT",text(response,"model"));
                    retryAfter.remove(t.key());
                }
            } catch(RuntimeException ignored) {
                if(retryAfter.size()>10_000) retryAfter.clear();
                reserved.forEach(t->retryAfter.put(t.key(),System.currentTimeMillis()+60_000));
            } finally { owned.forEach((key,future)->{future.complete(null);inFlight.remove(key,future);}); }
        }
        for(var pending:waiting) {
            try { pending.get(30,TimeUnit.SECONDS); }
            catch(InterruptedException ex) { Thread.currentThread().interrupt();break; }
            catch(Exception ignored) { /* Network failure remains an explicit missing value, never an English fallback. */ }
        }
        // Fetch persisted rows again so concurrent/admin definitions always win over machine output.
        out=StoredMeaningOverlay.apply(out,store);
        return out;
    }
    private static void collect(JsonNode node,List<Target> out) {
        if(node instanceof ObjectNode o) {
            String key=text(o,"key"),term=text(o,"term"),reading=text(o,"reading");
            if(term==null) term=text(o,"lemma");
            if(term==null && "word".equals(text(o,"type"))) term=text(o,"label");
            if(term==null) term=text(o,"headKanji");
            if(term==null) term=text(o,"headKana");
            String kanji=text(o,"kanji");
            if(kanji==null && o.has("meaningEn")) kanji=text(o,"char");
            if(kanji==null && "kanji".equals(text(o,"type"))) kanji=text(o,"label");
            if(kanji==null && o.has("meaningEn")) kanji=text(o,"part");
            if(term==null && kanji!=null) term=kanji;
            if(key==null && kanji!=null) key="k:"+kanji;
            if(key==null && term!=null) key="w:jlpt:"+term+"|"+(reading==null?term:reading);
            String english=text(o,"meaningEn");if(english==null) english=text(o,"glossShort");if(english==null) english=text(o,"glossEn");
            if(english==null && ("word".equals(text(o,"type")) || o.has("term"))) english=text(o,"meaning");
            if(key!=null && term!=null && DictionaryKeys.tryParse(key)!=null) out.add(new Target(o,key,term,reading,english,text(o,"level")));
        }
        if(node.isContainerNode()) node.forEach(child->collect(child,out));
    }
    private static String text(JsonNode n,String field) { JsonNode v=n.get(field);return v!=null && v.isTextual() && !v.asText().isBlank()?v.asText().strip():null; }
}
