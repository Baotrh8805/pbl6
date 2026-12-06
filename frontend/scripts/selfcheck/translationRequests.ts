import { scheduleTranslationRequest } from "../../src/features/dictionary/translationRequest.ts";

export async function runTranslationRequestChecks(assert: (value: boolean, message: string) => void): Promise<void> {
  let requests = 0;
  let activeSignal: AbortSignal | undefined;
  const start = (signal: AbortSignal) => { requests += 1; activeSignal = signal; };
  const probe = scheduleTranslationRequest(start);
  probe(); // StrictMode cleans up the first setup before the next event-loop turn.
  const active = scheduleTranslationRequest(start);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert(requests === 1, "Dịch: StrictMode chỉ gửi một yêu cầu thực sự");
  active();
  assert(activeSignal?.aborted === true, "Dịch: cleanup hủy yêu cầu đã bắt đầu");
  const retry = scheduleTranslationRequest(start);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert(requests === 2, "Dịch: bấm thử lại vẫn chạy yêu cầu mới, không cache kết quả");
  retry();
}
