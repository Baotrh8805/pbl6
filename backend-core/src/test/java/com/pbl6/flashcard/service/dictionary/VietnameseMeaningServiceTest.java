package com.pbl6.flashcard.service.dictionary;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.pbl6.flashcard.security.DictionaryRateLimiter;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class VietnameseMeaningServiceTest {
    @Test void translates_kanji_and_examples_persists_once_and_reuses_saved_definitions()throws Exception {
        var json=new ObjectMapper();var store=mock(DictionaryStore.class);var ai=mock(DictionaryAiClient.class);var limit=mock(DictionaryRateLimiter.class);
        Map<String,DictionaryStore.Meaning> saved=new HashMap<>();
        when(store.meanings(any())).thenAnswer(i->{Map<String,DictionaryStore.Meaning> out=new HashMap<>();for(String k:i.<Collection<String>>getArgument(0))if(saved.containsKey(k))out.put(k,saved.get(k));return out;});
        when(store.meaningsByTerm(any())).thenReturn(Map.of());
        when(limit.tryAcquireAi(7L)).thenReturn(true);
        when(ai.vietnameseMeanings(anyList())).thenReturn(json.readTree("""
                {"model":"test","items":[{"ref":"k:躊","meaningVi":"do dự; tự mãn"},{"ref":"w:1588050","meaningVi":"nhân vật, con người"}]}
                """));
        when(store.insertMachineMeaning(anyString(),anyString(),nullable(String.class),nullable(String.class),anyString(),anyString(),nullable(String.class))).thenAnswer(i->{
            String key=i.getArgument(0);saved.put(key,new DictionaryStore.Meaning(key,i.getArgument(1),i.getArgument(2),null,i.getArgument(4),"MACHINE","GEMINI",null,null,null,null,null));return true;
        });
        var service=new VietnameseMeaningService(store,ai,limit);
        var raw=json.readTree("""
                {"kanjiChars":[{"char":"躊","meaningEn":"hesitate; smug"}],"on":[{"examples":[{"key":"w:1588050","term":"人物","reading":"じんぶつ","meaning":"person, character"}]}]}
                """);
        var result=service.enrich(7,raw);
        assertEquals("do dự; tự mãn",result.at("/kanjiChars/0/meaningVi").asText());
        assertEquals("nhân vật, con người",result.at("/on/0/examples/0/meaningVi").asText());
        service.enrich(7,raw);
        verify(ai,times(1)).vietnameseMeanings(anyList());
        assertFalse(raw.at("/kanjiChars/0").has("meaningVi"));
    }
    @Test void unavailable_translation_keeps_original_data_and_can_be_retried_without_inventing_a_meaning()throws Exception {
        var store=mock(DictionaryStore.class);var ai=mock(DictionaryAiClient.class);var limit=mock(DictionaryRateLimiter.class);
        when(store.meanings(any())).thenReturn(Map.of());when(store.meaningsByTerm(any())).thenReturn(Map.of());when(limit.tryAcquireAi(anyLong())).thenReturn(true);
        when(ai.vietnameseMeanings(anyList())).thenThrow(new IllegalStateException("offline"));
        var raw=new ObjectMapper().readTree("{\"kanji\":\"物\",\"meaningEn\":\"thing\"}");
        var service=new VietnameseMeaningService(store,ai,limit);
        assertFalse(service.enrich(1,raw).has("meaningVi"));service.enrich(1,raw);
        verify(ai,times(1)).vietnameseMeanings(anyList());
        verify(store,never()).insertMachineMeaning(anyString(),anyString(),any(),any(),anyString(),anyString(),any());
    }
}
