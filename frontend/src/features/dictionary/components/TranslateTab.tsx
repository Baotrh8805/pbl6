import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useCopyToClipboard } from "@/lib/clipboard";
import { canSpeak, speakJa } from "@/lib/speech";
import { translateText } from "@/services/dictionaryService";
import type { DictKey, DictTranslateDirection, DictTranslateToken, DictTranslation } from "@/types/dictionary.types";
import { jlptChipClass, tokenMeaning, translateDirectionLabel, translateStateNote } from "../dictUtils";
import { DictPopover } from "./DictQuickLookup";
import { scheduleTranslationRequest } from "../translationRequest";

const DIRECTIONS: { key: DictTranslateDirection; label: string }[] = [
  { key: "auto", label: "Tự nhận" },
  { key: "ja-vi", label: "Nhật → Việt" },
  { key: "vi-ja", label: "Việt → Nhật" },
];


/** Chữ Nhật có furigana theo run kanji (rubies từ ai-service); không có rubies thì chữ thường. */
const RubyText: React.FC<{ token: DictTranslateToken }> = ({ token }) => {
  if (!token.rubies) return <>{token.surface}</>;
  return (
    <>
      {token.rubies.map((r, i) =>
        r.reading ? (
          <ruby key={i}>
            {r.text}
            <rt className="text-[0.6em] text-on-surface-variant">{r.reading}</rt>
          </ruby>
        ) : (
          <React.Fragment key={i}>{r.text}</React.Fragment>
        )
      )}
    </>
  );
};

/** Câu Nhật dạng các cụm nối liền: cụm có mục từ điển là nút (gạch chấm) mở popover tra nhanh. */
const TokenSentence: React.FC<{ tokens: DictTranslateToken[]; onPick: (key: DictKey) => void }> = ({ tokens, onPick }) => (
  <p lang="ja" className="text-body-lg leading-loose text-on-surface">
    {tokens.map((t) => {
      const key = t.key;
      return key ? (
        <button
          key={t.i}
          type="button"
          onClick={() => onPick(key)}
          className="underline decoration-dotted decoration-primary/50 underline-offset-4 hover:bg-primary/10 rounded"
          title={`Tra ${t.lemma ?? t.surface}`}
        >
          <RubyText token={t} />
        </button>
      ) : (
        <span key={t.i}>
          <RubyText token={t} />
        </span>
      );
    })}
  </p>
);

/** Một dòng phân tích: cụm (ruby) + dạng gốc + JLPT · cách đọc / romaji / từ loại · nghĩa (AI theo ngữ cảnh → từ điển → gloss Anh). */
const TokenRow: React.FC<{ t: DictTranslateToken; onPick: (key: DictKey) => void }> = ({ t, onPick }) => {
  const m = tokenMeaning(t);
  const key = t.key;
  const head = (
    <span lang="ja" className="font-semibold text-on-surface">
      <RubyText token={t} />
    </span>
  );
  return (
    <li className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)] gap-x-3 gap-y-0.5 items-baseline px-3 py-2 rounded-lg hover:bg-surface-container-low">
      <div className="flex flex-wrap items-baseline gap-x-2">
        {key ? (
          <button type="button" onClick={() => onPick(key)} className="text-left hover:text-primary" title="Tra nhanh">
            {head}
          </button>
        ) : (
          head
        )}
        {t.lemma && t.lemma !== t.surface && (
          <span lang="ja" className="text-xs text-on-surface-variant" title="Dạng gốc">
            ← {t.lemma}
          </span>
        )}
        {t.jlpt && <span className={`text-[11px] px-1 rounded font-semibold ${jlptChipClass(t.jlpt)}`}>{t.jlpt}</span>}
      </div>
      <div className="flex flex-col gap-0.5 text-xs text-on-surface-variant">
        {t.reading && <span lang="ja">{t.reading}</span>}
        {t.romaji && <span>{t.romaji}</span>}
        {t.posVi && <span className="block">{t.posVi}</span>}
      </div>
      <div className="col-span-2 sm:col-span-1 text-body-sm text-on-surface">
        {m ? <span lang={m.lang}>{m.text}</span> : <span className="text-on-surface-variant">—</span>}
        {m?.source === "en" && <span className="ml-1 text-[11px] text-on-surface-variant">(nghĩa tiếng Anh)</span>}
      </div>
    </li>
  );
};

/** Kết quả một lượt dịch: bản dịch (AI dịch cả đoạn) + cách đọc, phương án khác, ghi chú, sát nghĩa theo cụm, phân tích câu. */
const TranslationResult: React.FC<{ r: DictTranslation; onOpen: (key: DictKey) => void }> = ({ r, onOpen }) => {
  const [popKey, setPopKey] = useState<DictKey | null>(null);
  const { copied, copy } = useCopyToClipboard();
  const targetLang = r.direction === "ja-vi" ? "vi" : "ja";
  const note = translateStateNote(r.state, r.aiLeft, r.aiLimit, r.engine);
  const words = r.tokens.filter((t) => !t.symbol);
  const analysisTitle = r.direction === "ja-vi" ? "Phân tích câu gốc" : "Phân tích câu tiếng Nhật";
  const translatedTokensMatch = r.direction === "vi-ja" && r.tokens.length > 0
    && r.tokens.map((token) => token.surface).join("") === r.translation;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
        <span className="inline-flex items-center gap-2">
          <span className="font-semibold text-on-surface">{translateDirectionLabel(r.direction)}</span>
          {r.cached && <span title="Câu này đã được dịch trước đó, lấy từ bộ nhớ dịch chung">· từ bộ nhớ dịch</span>}
          {r.engine === "local" && (
            <span className="px-1.5 rounded-full bg-surface-container text-on-surface-variant">HY-MT Nhật ↔ Việt</span>
          )}
          {r.engine === "offline" && (
            <span className="px-1.5 rounded-full bg-surface-container text-on-surface-variant" title="Dịch bằng mô hình chạy trên máy chủ, không dùng AI trực tuyến">
              dịch máy offline
            </span>
          )}
        </span>
        {r.engine !== "local" && r.aiLimit > 0 && <span>Còn {r.aiLeft}/{r.aiLimit} lượt dịch AI trong giờ này</span>}
      </div>

      {note && (
        <p role="status" className="text-body-sm text-on-surface rounded-xl bg-surface-container-low px-4 py-3">
          {note}
        </p>
      )}

      {r.translation && (
        <section aria-label="Bản dịch" className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-4 sm:p-5 flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
            <p lang={targetLang} className="text-title-md sm:text-headline-sm leading-snug text-on-surface whitespace-pre-line">
              {translatedTokensMatch
                ? r.tokens.map((token) => <React.Fragment key={token.i}><RubyText token={token} /></React.Fragment>)
                : r.translation}
            </p>
            {r.direction === "vi-ja" && r.romaji && (
              <p className="mt-1 text-body-sm leading-snug text-on-surface-variant">{r.romaji}</p>
            )}
            </div>
            <div className="shrink-0 flex items-center gap-1">
              {targetLang === "ja" && canSpeak && (
                <button
                  type="button"
                  onClick={() => void speakJa(r.translation ?? "")}
                  className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container"
                  title="Nghe câu"
                  aria-label="Nghe câu tiếng Nhật"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[20px]">volume_up</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void copy(r.translation ?? "")}
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container"
                title={copied ? "Đã chép" : "Chép bản dịch"}
                aria-label={copied ? "Đã chép bản dịch" : "Chép bản dịch"}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{copied ? "check" : "content_copy"}</span>
              </button>
            </div>
          </div>
          {r.direction === "vi-ja" && (
            <div className="text-body-sm text-on-surface-variant flex flex-col gap-0.5">
              <p lang="vi" className="mt-1 text-body-md text-on-surface whitespace-pre-line">{r.source}</p>
              {r.readingAgrees === false && (
                <span className="text-xs">Cách đọc do AI ghi chưa khớp với bộ tách từ, hãy đối chiếu phần phân tích bên dưới.</span>
              )}
            </div>
          )}
          {r.alternatives.length > 0 && (
            <div className="text-body-sm pt-1">
              <h4 className="text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Cách dịch khác</h4>
              <ul className="mt-1 flex flex-col gap-1">
                {r.alternatives.map((a, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                    <span lang={targetLang} className="text-on-surface">{a.text}</span>
                    {a.reading && <span lang="ja" className="text-xs text-on-surface-variant">{a.reading}</span>}
                    {a.note && <span className="text-[11px] px-1.5 rounded-full bg-surface-container text-on-surface-variant">{a.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {r.notes && (
            <p className="text-body-sm text-on-surface-variant pt-1">
              <span className="font-semibold text-on-surface">Ghi chú: </span>
              {r.notes}
            </p>
          )}
          {r.literal && (
            <details className="text-body-sm pt-1">
              <summary className="cursor-pointer select-none text-primary font-semibold">Dịch sát nghĩa theo cụm (để học cấu trúc)</summary>
              <p lang="vi" className="mt-1 text-on-surface-variant whitespace-pre-line">{r.literal}</p>
            </details>
          )}
        </section>
      )}

      {r.tokens.length > 0 && (
        <section aria-label={analysisTitle} className="flex flex-col gap-2">
          <h3 className="font-semibold text-on-surface">{analysisTitle}</h3>
          <p className="text-xs text-on-surface-variant">
            Nghĩa từng cụm tham khảo từ từ điển, có thể khác nghĩa trong ngữ cảnh câu. Bấm cụm có gạch chấm để tra từ điển.
          </p>
          <div className="rounded-xl border border-surface-container-high bg-surface-container-lowest px-4 py-3">
            <TokenSentence tokens={r.tokens} onPick={setPopKey} />
          </div>
          {words.length > 0 && (
            <ul className="flex flex-col divide-y divide-surface-container-high rounded-xl border border-surface-container-high bg-surface-container-lowest" aria-label="Từng cụm từ">
              {words.map((t) => (
                <TokenRow key={t.i} t={t} onPick={setPopKey} />
              ))}
            </ul>
          )}
        </section>
      )}

      {popKey && <DictPopover entryKey={popKey} onClose={() => setPopKey(null)} onOpen={(k) => { setPopKey(null); onOpen(k); }} />}
    </div>
  );
};

/** Hướng dịch (dùng ở ô nhập của tab Câu & Dịch). */
export const TranslateDirectionPicker: React.FC<{ value: DictTranslateDirection; onChange: (d: DictTranslateDirection) => void }> = ({ value, onChange }) => (
  <div role="group" aria-label="Hướng dịch" className="inline-flex rounded-full bg-surface-container-low p-0.5">
    {DIRECTIONS.map((d) => (
      <button
        key={d.key}
        type="button"
        aria-pressed={value === d.key}
        onClick={() => onChange(d.key)}
        className={`px-3 py-1 rounded-full text-xs transition-colors ${
          value === d.key ? "bg-surface-container-lowest text-primary font-semibold shadow-sm" : "text-on-surface-variant hover:text-on-surface"
        }`}
      >
        {d.label}
      </button>
    ))}
  </div>
);

// Phần Dịch của tab Câu & Dịch (spec 2026-10-28-dich-cau-design, D33; gộp tab 31/10): dịch câu / đoạn Nhật ↔ Việt bằng AI dịch CẢ
// đoạn (không bao giờ ghép nghĩa từng từ) + phân tích câu Nhật (cụm từ, cách đọc, bậc JLPT, nghĩa theo ngữ cảnh). Chỉ chạy với
// `text` đã chốt trên URL (?t=…&dir=…) — tức sau khi bấm Dịch / Ctrl+Enter. Mỗi lượt đều chạy HY-MT local; `attempt` tăng = gửi lại.
export const TranslationPanel: React.FC<{
  text: string;
  direction: DictTranslateDirection;
  attempt: number;
  onRetry: () => void;
  onPendingChange?: (pending: boolean) => void;
  onOpen: (key: DictKey) => void;
}> = ({ text, direction, attempt, onRetry, onPendingChange, onOpen }) => {
  const key = text ? `${direction}|${text}` : "";
  const [res, setRes] = useState<{ key: string; attempt: number; data?: DictTranslation; error?: boolean }>({ key: "", attempt: 0 });
  useEffect(() => {
    if (!key) return;
    const [d, ...rest] = key.split("|");
    return scheduleTranslationRequest((signal) => {
      translateText(rest.join("|"), d as DictTranslateDirection, signal)
        .then((r) => !signal.aborted && setRes({ key, attempt, data: r }))
        .catch(() => !signal.aborted && setRes({ key, attempt, error: true }));
    });
  }, [key, attempt]);

  const current = key && res.key === key && res.attempt === attempt ? res : null;
  const result = current?.data ?? null;
  const error = current?.error ?? null;
  const loading = !!key && !current;
  useEffect(() => {
    onPendingChange?.(loading);
    return () => onPendingChange?.(false);
  }, [loading, onPendingChange]);
  if (!key) return null;

  return (
    <div className="flex flex-col gap-3">
      {loading && (
        <div aria-busy="true" className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-5 animate-pulse">
          <p role="status" className="mb-3 text-body-sm text-on-surface-variant">Đang dịch bằng HY-MT… Lần đầu có thể lâu hơn do cần nạp model.</p>
          <span className="block h-6 w-3/4 rounded bg-surface-container-high" />
          <span className="block mt-3 h-4 w-1/2 rounded bg-surface-container" />
        </div>
      )}
      {error && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-body-sm text-on-surface rounded-xl bg-surface-container-low px-4 py-3">
          <span className="flex-1 min-w-0">Chưa dịch được lúc này, có thể do mạng chập chờn hoặc máy chủ đang khởi động. Đợi vài giây rồi thử lại nhé.</span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            Thử lại
          </Button>
        </div>
      )}
      {result && <TranslationResult r={result} onOpen={onOpen} />}
      {result && (
        <p className="text-[11px] text-on-surface-variant">
          Bản dịch do model HY-MT tạo trên máy chủ và có thể sai nghĩa, nhất là câu dài hoặc thành ngữ. Mỗi lần dịch đều chạy model; kết quả không được lưu vào bộ nhớ dịch chung.
        </p>
      )}
    </div>
  );
};
