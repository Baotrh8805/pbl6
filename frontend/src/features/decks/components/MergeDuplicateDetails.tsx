import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAsync } from "@/lib/useAsync";
import { fetchMergeDuplicates } from "@/services/deckService";
import type { MergeSourceCard } from "@/types/api.types";

interface MergeDuplicateDetailsProps {
  sourceDeckIds: string[];
  mergeMode: "COPY" | "REFERENCE";
  initialChoices?: ReadonlyMap<string, MergeSourceCard[]>;
  keepAll: boolean;
  onApply: (choices: Map<string, MergeSourceCard[]>) => void;
  onClose: () => void;
}

const sameCard = (a: MergeSourceCard, b: MergeSourceCard) =>
  a.cardId === b.cardId && a.sourceDeckId === b.sourceDeckId;

export function MergeDuplicateDetails({
  sourceDeckIds, mergeMode, initialChoices, keepAll, onApply, onClose,
}: MergeDuplicateDetailsProps) {
  const [choices, setChoices] = useState(() => new Map(initialChoices));
  const [attempt, setAttempt] = useState(0);
  const { data: groups, loading, error } = useAsync(
    () => fetchMergeDuplicates(sourceDeckIds, mergeMode),
    [JSON.stringify(sourceDeckIds), mergeMode, attempt],
  );

  const selection = new Map(groups?.map((group) => {
    const valid = choices.get(group.term)?.filter((source) => group.cards.some((card) => sameCard(source, card.source)));
    const fallback = keepAll ? group.cards.map((card) => card.source) : [group.defaultSource];
    return [group.term, valid?.length ? valid : fallback] as const;
  }));
  const groupCount = groups?.length ?? 0;
  const keptCount = [...selection.values()].reduce((total, cards) => total + cards.length, 0);

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Chi tiết thẻ trùng"
      subtitle="Các thẻ được nhóm theo mặt từ sau khi chuẩn hóa ký tự và khoảng trắng ở hai đầu."
      icon="compare"
      size="2xl"
      footer={(
        <>
          <Button type="button" variant="ghost" onClick={onClose}>Hủy</Button>
          <Button type="button" disabled={loading || Boolean(error)} onClick={() => onApply(selection)}>
            Áp dụng
          </Button>
        </>
      )}
    >
      {loading && <p role="status" className="text-sm text-slate-500">Đang tải các nhóm thẻ trùng…</p>}
      {error && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-error">{error}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>Thử lại</Button>
        </div>
      )}
      {groups && groupCount === 0 && <p className="text-sm text-slate-500">Các bộ đã chọn hiện không có thẻ trùng.</p>}
      {groups && groupCount > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600" aria-live="polite">
              {groupCount} nhóm · Giữ {keptCount} thẻ
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm"
                onClick={() => setChoices(new Map(groups.map((group) => [group.term, [group.defaultSource]])))}>
                Về mặc định
              </Button>
              <Button type="button" variant="outline" size="sm"
                onClick={() => setChoices(new Map(groups.map((group) => [group.term, group.cards.map((card) => card.source)])))}>
                Chọn tất cả
              </Button>
            </div>
          </div>
          <p className="text-xs text-slate-500">Giữ ít nhất một thẻ mỗi nhóm. Để đổi thẻ, tích thẻ mới trước rồi bỏ tích thẻ cũ.</p>
          {groups.map((group) => {
            const kept = selection.get(group.term) ?? [group.defaultSource];
            return (
              <fieldset key={group.term} className="space-y-2 rounded-xl border border-slate-200 px-3 pb-3 pt-2">
                <legend className="max-w-full break-words px-1 text-sm font-bold text-slate-900" lang="ja">{group.term}</legend>
                {group.cards.map((card) => {
                  const checked = kept.some((source) => sameCard(source, card.source));
                  return (
                    <label
                      key={JSON.stringify(card.source)}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs ${checked ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white"}`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-blue-600"
                        checked={checked}
                        disabled={checked && kept.length === 1}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...kept, card.source]
                            : kept.filter((source) => !sameCard(source, card.source));
                          setChoices((current) => new Map(current).set(group.term, next));
                        }}
                      />
                      <span className="min-w-0 break-words">
                        <span className="block font-semibold text-slate-800" lang="ja">
                          {card.term}{card.reading ? ` · ${card.reading}` : ""}
                        </span>
                        <span className="block whitespace-pre-wrap text-slate-700">{card.meaning}</span>
                        <span className="mt-1 block text-slate-500">Bộ nguồn: {card.sourceDeckTitle}</span>
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
