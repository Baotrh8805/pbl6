import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState, useMemo } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { speakJa } from "@/lib/speech";

export interface ReviewCardItem {
  cardId?: string;
  term: string;
  reading?: string | null;
  meaning: string;
  sourceChapterTitle: string;
  learnedDay?: number;
  cycleDays: number;
}

interface ReviewCardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  dayNum: number;
  dateLabel: string;
  cards: ReviewCardItem[];
  onStartStudy?: () => void;
}

export const ReviewCardsModal: React.FC<ReviewCardsModalProps> = ({
  isOpen,
  onClose,
  dayNum,
  dateLabel,
  cards,
  onStartStudy,
}) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCycle, setSelectedCycle] = useState<number | "all">("all");
  const [selectedChapter, setSelectedChapter] = useState<string | "all">("all");

  const distinctCycles = useMemo(() => {
    return Array.from(new Set(cards.map((c) => c.cycleDays))).sort((a, b) => a - b);
  }, [cards]);

  const distinctChapters = useMemo(() => {
    return Array.from(new Set(cards.map((c) => c.sourceChapterTitle)));
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return cards.filter((card) => {
      if (selectedCycle !== "all" && card.cycleDays !== selectedCycle) return false;
      if (selectedChapter !== "all" && card.sourceChapterTitle !== selectedChapter) return false;
      if (!q) return true;
      return (
        card.term.toLowerCase().includes(q) ||
        (card.reading && card.reading.toLowerCase().includes(q)) ||
        card.meaning.toLowerCase().includes(q) ||
        card.sourceChapterTitle.toLowerCase().includes(q)
      );
    });
  }, [cards, searchTerm, selectedCycle, selectedChapter]);

  const handleSpeak = (text: string) => {
    speakJa(text);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="5xl"
      title={
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-amber-700 text-[22px]">history_edu</span>
          <span className="font-bold text-slate-900 text-xl">
            Từ vựng ôn tập củng cố – Buổi {dayNum}
          </span>
        </div>
      }
      subtitle={
        <span className="text-xs text-slate-500 font-medium">
          {dateLabel} · {cards.length} từ vựng ôn tập theo chu kỳ ngắt quãng
        </span>
      }
      footer={
        <div className="flex items-center justify-between w-full">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="px-4">
            Đóng
          </Button>

          {onStartStudy && filteredCards.length > 0 && (
            <Button
              type="button"
              onClick={onStartStudy}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs"
            >
              <span className="material-symbols-outlined text-[17px]">play_arrow</span>
              <span>Ôn tập ngay ({filteredCards.length} thẻ)</span>
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-3.5 pt-1">
        {/* Bộ lọc theo mốc chu kỳ ngắt quãng */}
        <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-100 pb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-semibold text-slate-600 mr-1">Chu kỳ ôn:</span>
            <button
              type="button"
              onClick={() => setSelectedCycle("all")}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedCycle === "all"
                  ? "bg-amber-100 text-amber-900 border border-amber-300 font-bold"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Tất cả ({cards.length})
            </button>
            {distinctCycles.map((cycle) => {
              const count = cards.filter((c) => c.cycleDays === cycle).length;
              return (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setSelectedCycle(cycle)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    selectedCycle === cycle
                      ? "bg-amber-100 text-amber-900 border border-amber-300 font-bold"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  Mốc {cycle} ngày ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Thanh tìm kiếm & lọc theo bài học gốc */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3 top-3 text-slate-400 text-[18px]">
              search
            </span>
            <input
              type="text"
              placeholder="Tìm kiếm theo từ vựng, cách đọc, nghĩa hoặc bài gốc..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          {distinctChapters.length > 1 && (
            <SelectDropdown
              value={selectedChapter}
              onValueChange={(nextValue) => setSelectedChapter(nextValue)}
              className="px-3 py-2.5 rounded-lg border border-slate-300 bg-white text-sm max-w-full sm:max-w-[280px] text-slate-700 outline-none shrink-0"
            >
              <option value="all">Tất cả bài học</option>
              {distinctChapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </SelectDropdown>
          )}
        </div>

        {/* Bảng danh sách từ vựng ôn tập */}
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="max-h-[60vh] overflow-auto">
            <table className="w-full min-w-[900px] table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[19%]" />
                <col className="w-[17%]" />
                <col className="w-[27%]" />
                <col className="w-[16%]" />
                <col className="w-[10%]" />
                <col className="w-[6%]" />
              </colgroup>
              <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200 text-sm font-bold text-slate-600">
                <tr>
                  <th className="py-3.5 px-3 text-center">#</th>
                  <th className="py-3.5 px-3">Từ vựng (Kanji)</th>
                  <th className="py-3.5 px-3">Cách đọc</th>
                  <th className="py-3.5 px-3">Nghĩa tiếng Việt</th>
                  <th className="py-3.5 px-3">Bài học gốc</th>
                  <th className="py-3.5 px-3 text-center">Chu kỳ</th>
                  <th className="py-3.5 px-2 text-center">Phát âm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCards.length > 0 ? (
                  filteredCards.map((card, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-3 text-center text-xs font-bold text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-slate-900 text-xl leading-relaxed break-words font-japanese">
                        {card.term}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600 font-japanese text-base leading-relaxed break-words">
                        {card.reading || "-"}
                      </td>
                      <td className="py-3.5 px-3 text-slate-800 font-medium text-base leading-relaxed break-words">
                        {card.meaning}
                      </td>
                      <td className="py-3.5 px-3 text-sm">
                        <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200 font-semibold whitespace-normal break-words inline-block">
                          {card.sourceChapterTitle}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold whitespace-nowrap">
                          Mốc {card.cycleDays} ngày
                        </span>
                      </td>
                      <td className="py-3.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => handleSpeak(card.reading || card.term)}
                          className="p-2 rounded-full hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer"
                          title="Nghe phát âm"
                        >
                          <span className="material-symbols-outlined text-[22px]">volume_up</span>
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 text-sm italic">
                      Không tìm thấy từ vựng ôn tập nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
};
