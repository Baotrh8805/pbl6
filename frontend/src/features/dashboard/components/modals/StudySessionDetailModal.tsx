import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import type { DeckReviewActivity } from "@/types/learner.types";
import { fetchReviewedCards, type ReviewedCardHistory } from "@/services/activityService";
import { formatDuration } from "@/features/study/studyUtils";

interface StudySessionDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  deck: DeckReviewActivity;
  dateStr: string;
  initialCards?: ReviewedCardHistory[];
  onNavigate: (path: string) => void;
}

const pad = (n: number) => String(n).padStart(2, "0");

const formatFullDateVi = (dateStr: string): string => {
  try {
    const parts = dateStr.split("-").map(Number);
    if (parts.length === 3) {
      const [y, m, d] = parts;
      const dateObj = new Date(y, m - 1, d);
      const daysOfWeek = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
      return `${daysOfWeek[dateObj.getDay()]}, ngày ${pad(d)}/${pad(m)}/${y}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
};

export const StudySessionDetailModal: React.FC<StudySessionDetailModalProps> = ({
  isOpen,
  onClose,
  deck,
  dateStr,
  initialCards,
  onNavigate,
}) => {
  const [cards, setCards] = useState<ReviewedCardHistory[]>(initialCards ?? []);
  const [loading, setLoading] = useState(!initialCards || initialCards.length === 0);
  const [error, setError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    if (initialCards && initialCards.length > 0) {
      setCards(initialCards);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchReviewedCards(dateStr)
      .then((res) => {
        if (!cancelled) setCards(res);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, dateStr, initialCards]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Lọc các thẻ thuộc về bộ thẻ này
  const deckCards = useMemo(() => {
    return cards.filter((c) => c.deckId === deck.deckId);
  }, [cards, deck.deckId]);

  // Thẻ cần chú ý: có againCount > 0 hoặc lastGrade === 'again'
  const hardestCards = useMemo(() => {
    return deckCards
      .filter((c) => (c.againCount && c.againCount > 0) || c.lastGrade === "again")
      .sort((a, b) => (b.againCount ?? 0) - (a.againCount ?? 0));
  }, [deckCards]);

  // Lọc theo tìm kiếm từ vựng
  const filteredCards = useMemo(() => {
    if (!searchQuery.trim()) return deckCards;
    const q = searchQuery.toLowerCase();
    return deckCards.filter(
      (c) =>
        c.term.toLowerCase().includes(q) ||
        (c.reading && c.reading.toLowerCase().includes(q)) ||
        c.meaning.toLowerCase().includes(q)
    );
  }, [deckCards, searchQuery]);

  // Tính toán thời gian ôn
  const estimatedDurationMs = useMemo(() => {
    if (deck.durationMs && deck.durationMs > 0) return deck.durationMs;
    // Ước lượng 6 giây mỗi thẻ
    return Math.max(5000, deck.words * 6000);
  }, [deck.durationMs, deck.words]);

  // Thống kê phân bố mức điểm
  const againCount = deck.againCount ?? hardestCards.length;
  const hardCount = deck.hardCount ?? 0;
  const goodCount = deck.goodCount ?? Math.max(0, deck.words - againCount - hardCount);
  const easyCount = deck.easyCount ?? 0;
  const totalGrades = againCount + hardCount + goodCount + easyCount || deck.reviews || deck.words || 1;

  const rememberedCount = goodCount + easyCount;
  const retentionRate = Math.round((rememberedCount / totalGrades) * 100);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[24px]">menu_book</span>
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 block">
                Tổng Kết Phiên Ôn Tập • {formatFullDateVi(dateStr)}
              </span>
              <h3 className="font-extrabold text-slate-900 text-base sm:text-lg truncate" title={deck.deckTitle}>
                {deck.deckTitle}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            title="Đóng (ESC)"
          >
            <span className="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        {/* Modal Body: Cuộn mượt mà */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* 1. KHỐI 3 THẺ CHỈ SỐ CỐT LÕI (OVERVIEW STATS) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 text-center">
            <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-xs text-slate-500 font-semibold">Thời gian ôn</span>
              <div className="font-black text-base sm:text-xl text-slate-900 mt-1">
                {formatDuration(estimatedDurationMs)}
              </div>
              <span className="text-[10px] text-slate-400 mt-0.5">
                TB ~{Math.round(estimatedDurationMs / Math.max(1, deck.words) / 1000)}s / thẻ
              </span>
            </div>

            <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-xs text-slate-500 font-semibold">Thẻ đã ôn</span>
              <div className="font-black text-base sm:text-xl text-slate-900 mt-1">
                {deck.words} <span className="text-xs font-normal text-slate-500">từ</span>
              </div>
              <span className="text-[10px] text-emerald-700 font-medium mt-0.5">
                {deck.newWords ? `${deck.newWords} mới • ` : ""}
                {Math.max(0, deck.words - (deck.newWords ?? 0))} ôn lại
              </span>
            </div>

            <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-xs text-slate-500 font-semibold">Tỷ lệ ghi nhớ</span>
              <div className="font-black text-base sm:text-xl text-emerald-600 mt-1">
                {retentionRate}%
              </div>
              <span className="text-[10px] text-slate-400 mt-0.5">
                {rememberedCount}/{totalGrades} đạt Tốt & Dễ
              </span>
            </div>
          </div>

          {/* 2. THANH PHÂN BỐ KẾT QUẢ CHẤM ĐIỂM (BREAKDOWN BAR) */}
          <div className="flex flex-col gap-2.5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Phân bố kết quả chấm điểm</span>
              <span className="text-[11px] text-slate-500 font-normal">
                Tổng cộng {deck.reviews} lượt chấm
              </span>
            </div>

            {/* Thanh Bar 4 màu */}
            <div aria-hidden="true" className="flex h-3 rounded-full overflow-hidden bg-slate-200 shadow-inner">
              {againCount > 0 && (
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{ flexGrow: againCount }}
                  title={`Lại: ${againCount} thẻ`}
                />
              )}
              {hardCount > 0 && (
                <div
                  className="bg-amber-500 transition-all duration-300"
                  style={{ flexGrow: hardCount }}
                  title={`Khó: ${hardCount} thẻ`}
                />
              )}
              {goodCount > 0 && (
                <div
                  className="bg-emerald-500 transition-all duration-300"
                  style={{ flexGrow: goodCount }}
                  title={`Tốt: ${goodCount} thẻ`}
                />
              )}
              {easyCount > 0 && (
                <div
                  className="bg-blue-500 transition-all duration-300"
                  style={{ flexGrow: easyCount }}
                  title={`Dễ: ${easyCount} thẻ`}
                />
              )}
            </div>

            {/* 4 Chú thích màu */}
            <ul className="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
              <li className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span>Lại</span>
                <span className="font-bold text-slate-900 tabular-nums">{againCount}</span>
              </li>
              <li className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <span>Khó</span>
                <span className="font-bold text-slate-900 tabular-nums">{hardCount}</span>
              </li>
              <li className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>Tốt</span>
                <span className="font-bold text-slate-900 tabular-nums">{goodCount}</span>
              </li>
              <li className="inline-flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span>Dễ</span>
                <span className="font-bold text-slate-900 tabular-nums">{easyCount}</span>
              </li>
            </ul>
          </div>

          {/* 3. KHỐI THẺ CẦN CHÚ Ý (HARDEST CARDS) */}
          {hardestCards.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-rose-600">error</span>
                  Thẻ cần chú ý ({hardestCards.length} thẻ bị quên)
                </h4>
                <Button
                  variant="secondary"
                  size="sm"
                  className="text-xs py-1 px-2.5 bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                  onClick={() => {
                    onClose();
                    onNavigate(`/decks/${deck.deckId}/study?cram=1`);
                  }}
                >
                  <span className="material-symbols-outlined text-[16px]">replay</span>
                  Luyện lại thẻ này
                </Button>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {hardestCards.map((card) => (
                  <div
                    key={card.cardId}
                    className="p-2.5 rounded-xl bg-white border border-rose-100 flex items-center justify-between gap-3 text-xs shadow-2xs"
                  >
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="font-bold text-slate-900 text-sm truncate" lang="ja">
                        {card.term}
                      </span>
                      {card.reading && (
                        <span className="text-slate-500 text-[11px] truncate" lang="ja">
                          ({card.reading})
                        </span>
                      )}
                      <span className="text-slate-600 truncate flex-1">{card.meaning}</span>
                    </div>

                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[11px] shrink-0">
                      Lại ×{card.againCount || 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. TOÀN BỘ DANH SÁCH THẺ TRONG BUỔI HỌC */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                <span className="material-symbols-outlined text-slate-600 text-[18px]">list_alt</span>
                Danh sách thẻ đã ôn ({deckCards.length} thẻ)
              </h4>

              {/* Ô tìm kiếm nhanh */}
              <div className="relative min-w-[200px] flex-1 sm:flex-initial">
                <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-[16px]">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm từ, nghĩa, kanji..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs">
              {loading ? (
                <div className="py-8 text-center text-xs text-slate-400">Đang tải chi tiết các thẻ...</div>
              ) : error ? (
                <div className="py-8 text-center text-xs text-rose-500">Không tải được danh sách thẻ.</div>
              ) : filteredCards.length > 0 ? (
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {filteredCards.map((card, idx) => (
                    <div
                      key={card.cardId}
                      className="p-3 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="font-bold text-slate-900 text-sm" lang="ja">
                              {card.term}
                            </span>
                            {card.reading && (
                              <span className="text-slate-500 text-[11px]" lang="ja">
                                ({card.reading})
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600 text-xs truncate mt-0.5">{card.meaning}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {card.lastGrade && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              card.lastGrade === "easy"
                                ? "bg-blue-100 text-blue-800"
                                : card.lastGrade === "good"
                                ? "bg-emerald-100 text-emerald-800"
                                : card.lastGrade === "hard"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {card.lastGrade === "easy"
                              ? "Dễ"
                              : card.lastGrade === "good"
                              ? "Tốt"
                              : card.lastGrade === "hard"
                              ? "Khó"
                              : "Lại"}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400 font-medium">
                          {card.reviews} lượt
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400">
                  {searchQuery ? "Không tìm thấy thẻ nào khớp với từ khóa." : "Chưa có danh sách thẻ cho bộ này."}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Đóng lại
          </Button>

          <Button
            variant="primary"
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm"
            onClick={() => {
              onClose();
              onNavigate(`/decks/${deck.deckId}/study`);
            }}
          >
            <span className="material-symbols-outlined text-[16px]">school</span>
            Ôn bộ thẻ này ngay
          </Button>
        </div>
      </div>
    </div>
  );
};
