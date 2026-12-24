package com.pbl6.flashcard.service;

import com.pbl6.flashcard.service.hlr.HlrClient;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;

/** HLR lỗi một lần thì tạm bỏ qua: lượt chấm sau không gọi ai-service nữa (đang giữ khoá dòng reviews + kết nối DB). */
class HlrClientTest {

    @Test
    void after_one_failure_skips_ai_service_during_cooldown() {
        AiServiceClient ai = Mockito.mock(AiServiceClient.class);
        Mockito.when(ai.postJsonQuick(anyString(), anyString(), any()))
                .thenThrow(new AiServiceClient.AiServiceException("down"));
        HlrClient hlr = new HlrClient(ai, true);
        List<HlrClient.Item> items = List.of(new HlrClient.Item("c1", 1, 1, 1.0));

        assertTrue(hlr.tryPredict(items).isEmpty());
        assertTrue(hlr.tryPredict(items).isEmpty());
        Mockito.verify(ai, Mockito.times(1)).postJsonQuick(anyString(), anyString(), any());
    }
}
