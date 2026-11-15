package com.pbl6.flashcard.service;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
class WeaknessMetadataTest {
    @Test void primary_type_uses_first_dictionary_pos_and_does_not_group_by_grammar_or_script() {
        assertEquals("noun",WeaknessMetadata.primaryType("vocab",List.of("vocab","noun","verb")));
        assertEquals("adverb",WeaknessMetadata.primaryType("vocab",List.of("vocab","adverb","reduplicative")));
        assertEquals("other",WeaknessMetadata.primaryType("grammar",List.of("grammar","verb")));
        assertEquals("other",WeaknessMetadata.primaryType("vocab",List.of("vocab","katakana","other")));
        assertEquals("other",WeaknessMetadata.primaryType(null,null));
        assertEquals("pronoun",WeaknessMetadata.primaryType("vocab",WeaknessMetadata.types("vocab","彼",List.of("代名詞"))));
        assertEquals("auxiliary",WeaknessMetadata.primaryType("vocab",WeaknessMetadata.types("vocab","れる",List.of("助動詞"))));
        assertEquals("conjunction",WeaknessMetadata.primaryType("vocab",WeaknessMetadata.types("vocab","しかし",List.of("conj"))));
    }
    @Test void categories_overlap_and_unknown_metadata_is_explicit() {
        assertEquals(List.of("vocab","adverb","reduplicative","katakana"),WeaknessMetadata.types("vocab","キラキラ",List.of("adv","on-mim")));
        assertEquals(List.of("vocab","particle"),WeaknessMetadata.types("vocab","ので",List.of("prt")));
        assertEquals(List.of("vocab","other"),WeaknessMetadata.types("vocab","未知",List.of()));
        assertEquals(List.of("grammar"),WeaknessMetadata.types("grammar","〜に当たって",List.of()));
        assertFalse(WeaknessMetadata.types("vocab","断固",List.of("adv-to")).contains("reduplicative"),"adv-to is not proof of onomatopoeia");
    }
}
