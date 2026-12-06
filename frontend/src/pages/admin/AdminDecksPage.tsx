import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState, useRef } from "react";
import gsap from "gsap";
import { useGsap } from "@/features/admin/useGsap";
import { Link } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { useAsync } from "@/lib/useAsync";
import { atLeast } from "@/lib/roles";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/dialogContext";
import {
  clearRatingComment,
  deleteAdminExtraction,
  fetchAdminDecks,
  fetchAdminDeck,
  fetchAdminExtractions,
  fetchAdminRatings,
  fetchAdminStats,
  setDeckFlags,
} from "@/services/adminService";
import { formatShort } from "@/features/admin/adminUtils";
import type { ExtractionStatus } from "@/types/api.types";
import { AdminTableShell } from "@/features/admin/components/AdminTableShell";
import { Pager } from "@/features/admin/components/Pager";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { AdminFilterBar, adminFieldClass, adminLabelClass } from "@/features/admin/components/AdminFilterBar";
import { AdminStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { StatCard } from "@/features/admin/components/StatCard";
import { useAdminQuery, useDebouncedQueryParam } from "@/features/admin/useAdminQuery";

const TABS = [
  { key: "decks", label: "Bộ thẻ học", icon: "style" },
  { key: "ratings", label: "Đánh giá & Bình luận", icon: "reviews" },
  { key: "extractions", label: "Tác vụ bóc tách AI", icon: "psychology" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** Flashcard Inspector Drawer: Ngăn trượt lật xem nhanh thẻ và kiểm định sức khoẻ học liệu */
const DeckInspectorDrawer: React.FC<{
  deckId: string | null;
  onClose: () => void;
  onFlagsChanged?: () => void;
}> = ({ deckId, onClose, onFlagsChanged }) => {
  const [cardState, setCardState] = useState<{ deckId: string | null; idx: number; flipped: boolean }>({
    deckId,
    idx: 0,
    flipped: false,
  });
  const currentCardIndex = cardState.deckId === deckId ? cardState.idx : 0;
  const isFlipped = cardState.deckId === deckId ? cardState.flipped : false;
  const setCurrentCardIndex = (next: number | ((prev: number) => number)) =>
    setCardState((prev) => {
      const cur = prev.deckId === deckId ? prev.idx : 0;
      return { deckId, idx: typeof next === "function" ? next(cur) : next, flipped: prev.deckId === deckId ? prev.flipped : false };
    });
  const setIsFlipped = (next: boolean | ((prev: boolean) => boolean)) =>
    setCardState((prev) => {
      const cur = prev.deckId === deckId ? prev.flipped : false;
      return { deckId, idx: prev.deckId === deckId ? prev.idx : 0, flipped: typeof next === "function" ? next(cur) : next };
    });
  const [updatingFlag, setUpdatingFlag] = useState(false);

  const { data: deck, loading, error } = useAsync(
    () => (deckId ? fetchAdminDeck(deckId) : Promise.resolve(null)),
    [deckId]
  );

  if (!deckId) return null;

  const cards = deck?.cards ?? [];
  const curCard = cards[currentCardIndex] ?? null;

  // Tính toán sức khoẻ học liệu
  const hasReadingPct = cards.length ? Math.round((cards.filter(c => Boolean(c.reading)).length / cards.length) * 100) : 0;
  const hasMeaningPct = cards.length ? Math.round((cards.filter(c => Boolean(c.meaning)).length / cards.length) * 100) : 0;
  const hasHanVietPct = cards.length ? Math.round((cards.filter(c => Boolean(c.hanViet)).length / cards.length) * 100) : 0;

  const toggleOfficial = async () => {
    if (!deck) return;
    setUpdatingFlag(true);
    try {
      await setDeckFlags(deck.id, { official: !deck.official });
      onFlagsChanged?.();
    } finally {
      setUpdatingFlag(false);
    }
  };

  const toggleFeatured = async () => {
    if (!deck) return;
    setUpdatingFlag(true);
    try {
      await setDeckFlags(deck.id, { featured: !deck.featured });
      onFlagsChanged?.();
    } finally {
      setUpdatingFlag(false);
    }
  };

  const speak = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const ut = new SpeechSynthesisUtterance(text);
      ut.lang = "ja-JP";
      window.speechSynthesis.speak(ut);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 transition-opacity"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="relative w-full max-w-lg bg-surface-container-lowest h-full shadow-2xl z-10 flex flex-col justify-between overflow-y-auto p-6 motion-safe:animate-in motion-safe:slide-in-from-right duration-200">
        <div>
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-surface-container-high pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className="font-semibold px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant font-mono text-[11px]">
                  {deck?.level ?? "N/A"}
                </span>
                <AdminStatusBadge
                  label={deck?.visibility === "public" ? "Public" : "Private"}
                  tone={deck?.visibility === "public" ? "info" : "neutral"}
                />
              </div>
              <h3 className="font-bold text-title-md text-on-surface truncate">
                {deck?.title ?? "Đang tải bộ thẻ…"}
              </h3>
              <p className="text-label-sm text-outline mt-0.5 truncate">
                Chủ: <span className="text-on-surface-variant font-medium">{deck?.ownerEmail}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
              aria-label="Đóng"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>

          {loading && (
            <div className="py-16 text-center text-outline">
              Đang tải danh sách flashcard…
            </div>
          )}

          {error && (
            <div role="alert" className="my-4 p-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">
              {error}
            </div>
          )}

          {deck && (
            <div className="flex flex-col gap-5 mt-4">
              {/* Sức khỏe chất lượng học liệu */}
              <div className="bg-surface-container-low/50 p-3.5 rounded-2xl border border-surface-container-high/60 flex flex-col gap-2">
                <div className="flex items-center justify-between text-label-sm font-semibold">
                  <span className="text-outline text-xs font-semibold">Sức khoẻ học liệu</span>
                  <span className="text-on-surface font-mono">{cards.length} thẻ</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-label-sm">
                  <div className="p-2 rounded-xl bg-surface-container-lowest border border-surface-container-high/40">
                    <div className="text-[11px] text-outline">Furigana</div>
                    <div className={`font-bold font-mono ${hasReadingPct >= 80 ? "text-secondary" : "text-amber-600"}`}>
                      {hasReadingPct}%
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-surface-container-lowest border border-surface-container-high/40">
                    <div className="text-[11px] text-outline">Nghĩa Việt</div>
                    <div className={`font-bold font-mono ${hasMeaningPct >= 80 ? "text-secondary" : "text-amber-600"}`}>
                      {hasMeaningPct}%
                    </div>
                  </div>
                  <div className="p-2 rounded-xl bg-surface-container-lowest border border-surface-container-high/40">
                    <div className="text-[11px] text-outline">Hán-Việt</div>
                    <div className={`font-bold font-mono ${hasHanVietPct >= 50 ? "text-secondary" : "text-outline"}`}>
                      {hasHanVietPct}%
                    </div>
                  </div>
                </div>
              </div>

              {/* Trình mô phỏng lật thẻ Flashcard tương tác */}
              {cards.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-label-sm text-outline">
                    <span>Lật thẻ tương tác (Bấm để lật)</span>
                    <span className="font-mono">
                      Thẻ {currentCardIndex + 1} / {cards.length}
                    </span>
                  </div>

                  <div
                    onClick={() => setIsFlipped(!isFlipped)}
                    className="cursor-pointer select-none min-h-[200px] p-6 rounded-2xl border-2 border-primary/20 hover:border-primary/50 bg-gradient-to-b from-surface-container-lowest to-surface-container-low/30 shadow-sm flex flex-col items-center justify-center text-center transition-colors duration-150"
                  >
                    {!isFlipped ? (
                      /* Mặt trước */
                      <div className="flex flex-col items-center gap-2">
                        <div className="text-xs text-outline font-semibold">Mặt trước (Tiếng Nhật)</div>
                        {curCard?.reading && curCard.term !== curCard.reading ? (
                          <ruby className="text-headline-md font-bold text-on-surface" lang="ja">
                            {curCard.term}
                            <rp>(</rp>
                            <rt className="text-primary text-body-sm font-semibold">{curCard.reading}</rt>
                            <rp>)</rp>
                          </ruby>
                        ) : (
                          <div className="text-headline-md font-bold text-on-surface" lang="ja">
                            {curCard?.term}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            speak(curCard?.reading || curCard?.term || "");
                          }}
                          className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container hover:bg-surface-container-high text-label-sm font-semibold text-primary transition-colors cursor-pointer"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">volume_up</span>
                          <span>Phát âm</span>
                        </button>
                      </div>
                    ) : (
                      /* Mặt sau */
                      <div className="flex flex-col items-center gap-1.5">
                        <div className="text-xs text-secondary font-semibold">Mặt sau (Định nghĩa)</div>
                        <div className="text-title-md font-bold text-on-surface">
                          {curCard?.meaning}
                        </div>
                        {curCard?.hanViet && (
                          <div className="text-label-sm font-semibold text-outline font-mono">
                            Âm Hán-Việt: {curCard.hanViet}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Điều hướng thẻ */}
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <button
                      type="button"
                      disabled={currentCardIndex <= 0}
                      onClick={() => {
                        setCurrentCardIndex((i) => Math.max(0, i - 1));
                        setIsFlipped(false);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-outline-variant hover:bg-surface-container disabled:opacity-30 disabled:cursor-not-allowed text-body-sm font-semibold transition-colors cursor-pointer"
                    >
                      Thẻ trước
                    </button>
                    <button
                      type="button"
                      disabled={currentCardIndex >= cards.length - 1}
                      onClick={() => {
                        setCurrentCardIndex((i) => Math.min(cards.length - 1, i + 1));
                        setIsFlipped(false);
                      }}
                      className="px-3 py-1.5 rounded-lg border border-outline-variant hover:bg-surface-container disabled:opacity-30 disabled:cursor-not-allowed text-body-sm font-semibold transition-colors cursor-pointer"
                    >
                      Thẻ sau
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-outline bg-surface-container-low rounded-xl">
                  Bộ thẻ này hiện chưa có thẻ flashcard nào.
                </div>
              )}

              {/* Toggles gắn cờ chứng thực */}
              <div className="pt-3 border-t border-surface-container-high flex items-center justify-between gap-2">
                <div className="text-label-sm font-semibold text-outline">Gắn cờ bộ thẻ:</div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant={deck.official ? "secondary" : "outline"}
                    size="sm"
                    disabled={updatingFlag}
                    onClick={toggleOfficial}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">verified</span>
                    {deck.official ? "Official ✓" : "Đặt Official"}
                  </Button>
                  <Button
                    type="button"
                    variant={deck.featured ? "secondary" : "outline"}
                    size="sm"
                    disabled={updatingFlag}
                    onClick={toggleFeatured}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">grade</span>
                    {deck.featured ? "Featured ★" : "Đặt Featured"}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        {deck && (
          <div className="pt-4 border-t border-surface-container-high flex items-center justify-between gap-3 mt-4">
            <Link
              to={`/admin/decks/${encodeURIComponent(deck.id)}`}
              className="text-body-sm font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              <span>Xem trang chỉnh sửa chi tiết</span>
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">open_in_new</span>
            </Link>
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

const DecksTab: React.FC<{ q: ReturnType<typeof useAdminQuery> }> = ({ q }) => {
  const pageSize = q.size || 10;
  const [draft, setDraft] = useDebouncedQueryParam(q, "q");
  const [retry, setRetry] = useState(0);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [previewDeckId, setPreviewDeckId] = useState<string | null>(null);

  // Tải thống kê tổng quan
  const { data: statsData } = useAsync(() => fetchAdminStats(90), [retry]);

  const { data, loading, error } = useAsync(
    () =>
      fetchAdminDecks({
        q: q.get("q"),
        visibility: q.get("visibility"),
        official: q.get("official"),
        featured: q.get("featured"),
        ownerId: q.get("ownerId"),
        page: q.page,
        size: pageSize,
      }),
    [q.key, retry, pageSize]
  );
  const rows = data?.items ?? [];

  const curVis = q.get("visibility");
  const curOff = q.get("official");
  const curFeat = q.get("featured");
  const isAll = !curVis && !curOff && !curFeat;

  const decksContainerRef = useRef<HTMLDivElement>(null);
  useGsap(
    decksContainerRef,
    () => {
      if (rows.length > 0) {
        const target = viewMode === "cards" ? ".admin-deck-card" : ".admin-deck-row";
        gsap.from(target, {
          opacity: 0,
          y: 8,
          duration: 0.35,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "all",
        });
      }
    },
    [rows.length, viewMode, q.page, q.size, q.key]
  );

  return (
    <div ref={decksContainerRef} className="flex flex-col gap-space-lg">
      {/* 4 Thẻ KPI thống kê Bộ thẻ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => q.set({ visibility: undefined, official: undefined, featured: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            isAll
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem tất cả bộ thẻ"
        >
          <StatCard
            label="Tổng bộ thẻ"
            value={statsData?.decks.total ?? (data?.total ?? 0)}
            sub="Kho học liệu hệ thống"
            icon="style"
            tone="default"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ visibility: "public", official: undefined, featured: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            curVis === "public"
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Lọc bộ thẻ công khai"
        >
          <StatCard
            label="Công khai (Public)"
            value={statsData?.decks.public ?? 0}
            sub="Chia sẻ trong Thư viện"
            icon="public"
            tone="default"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ official: "true", visibility: undefined, featured: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
            curOff === "true"
              ? "ring-2 ring-secondary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Lọc bộ thẻ chính thức"
        >
          <StatCard
            label="Official"
            value={statsData?.decks.official ?? 0}
            sub="Bộ thẻ Hiyoko tuyển chọn"
            icon="verified"
            tone="success"
          />
        </button>

        <Link
          to="/admin/reports"
          className="text-left rounded-2xl transition-colors cursor-pointer opacity-85 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          title="Xem báo cáo vi phạm bộ thẻ"
        >
          <StatCard
            label="Báo cáo vi phạm"
            value={statsData?.openReports ?? 0}
            sub="Cần admin xem xét & duyệt"
            icon="flag"
            tone={(statsData?.openReports ?? 0) > 0 ? "warn" : "default"}
          />
        </Link>
      </div>

      {/* Quick filter pills */}
      <div className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit flex-wrap">
        <button
          type="button"
          onClick={() => q.set({ visibility: undefined, official: undefined, featured: undefined })}
          className={`px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer ${
            isAll
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Tất cả bộ thẻ
        </button>
        <button
          type="button"
          onClick={() => q.set({ visibility: "public", official: undefined, featured: undefined })}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            curVis === "public"
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">public</span>
          <span>Công khai</span>
        </button>
        <button
          type="button"
          onClick={() => q.set({ official: "true", visibility: undefined, featured: undefined })}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            curOff === "true"
              ? "bg-surface-container-lowest text-secondary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">verified</span>
          <span>Chính thức</span>
        </button>
        <button
          type="button"
          onClick={() => q.set({ featured: "true", visibility: undefined, official: undefined })}
          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            curFeat === "true"
              ? "bg-surface-container-lowest text-amber-600 shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">grade</span>
          <span>Nổi bật</span>
        </button>
      </div>

      {/* Thanh lọc có Debounce */}
      <AdminFilterBar
        onSubmit={(e) => {
          e.preventDefault();
          q.set({ q: draft.trim() || undefined });
        }}
      >
        <div className="flex flex-col gap-1 w-full sm:w-72">
          <label className="text-label-sm text-outline font-semibold">Tên bộ thẻ</label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-outline select-none pointer-events-none"
            >
              search
            </span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={100}
              className={`${adminFieldClass} w-full pl-8 pr-8`}
              placeholder="Tìm theo tiêu đề..."
            />
            {draft && (
              <button
                type="button"
                onClick={() => {
                  setDraft("");
                  q.set({ q: undefined });
                }}
                aria-label="Xoá tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5 rounded transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  close
                </span>
              </button>
            )}
          </div>
        </div>

        <label className={adminLabelClass}>
          Chế độ hiển thị
          <SelectDropdown
            value={q.get("visibility")}
            onValueChange={(nextValue) => q.set({ visibility: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả</option>
            <option value="public">Công khai (Public)</option>
            <option value="private">Riêng tư (Private)</option>
          </SelectDropdown>
        </label>

        <label className={adminLabelClass}>
          Gắn cờ Official
          <SelectDropdown
            value={q.get("official")}
            onValueChange={(nextValue) => q.set({ official: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả</option>
            <option value="true">Có gắn cờ</option>
            <option value="false">Không</option>
          </SelectDropdown>
        </label>

        <label className={adminLabelClass}>
          Gắn cờ Featured
          <SelectDropdown
            value={q.get("featured")}
            onValueChange={(nextValue) => q.set({ featured: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả</option>
            <option value="true">Có gắn cờ</option>
            <option value="false">Không</option>
          </SelectDropdown>
        </label>

        {q.get("ownerId") && (
          <span className="text-body-sm text-on-surface-variant flex items-center gap-1 bg-surface-container px-2.5 py-1.5 rounded-lg border border-surface-container-high">
            <span>Chủ #{q.get("ownerId")}</span>
            <button
              type="button"
              className="underline cursor-pointer text-primary font-semibold ml-1"
              onClick={() => q.set({ ownerId: undefined })}
            >
              bỏ lọc
            </button>
          </span>
        )}

        {(draft || curVis || curOff || curFeat || q.get("ownerId")) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraft("");
              q.set({ q: undefined, visibility: undefined, official: undefined, featured: undefined, ownerId: undefined });
            }}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">restart_alt</span>
            Đặt lại
          </Button>
        )}
      </AdminFilterBar>

      {/* Switcher & Results status */}
      <div className="flex items-center justify-between gap-3 pt-1 pb-1">
        <div className="text-body-sm text-on-surface-variant font-medium">
          {data ? `${data.total.toLocaleString("vi-VN")} bộ thẻ học` : "Đang tải bộ thẻ..."}
        </div>
        <div className="inline-flex items-center p-0.5 bg-surface-container-low rounded-xl border border-surface-container-high">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-sm font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98] ${
              viewMode === "cards"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
            aria-label="Chế độ xem lưới thẻ"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">grid_view</span>
            <span>Lưới thẻ</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-label-sm font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98] ${
              viewMode === "table"
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
            }`}
            aria-label="Chế độ xem bảng"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">table_rows</span>
            <span>Bảng</span>
          </button>
        </div>
      </div>

      {viewMode === "cards" ? (
        <div className="flex flex-col gap-4">
          {loading && (
            <div className="p-8 text-center text-outline bg-surface-container-lowest rounded-2xl border border-surface-container-high">
              Đang tải danh sách bộ thẻ…
            </div>
          )}
          {error && (
            <div role="alert" className="p-4 rounded-xl bg-error/10 border border-error/20 text-error text-body-sm">
              {error}{" "}
              <button type="button" onClick={() => setRetry((n) => n + 1)} className="underline font-semibold ml-2 cursor-pointer">
                Thử lại
              </button>
            </div>
          )}
          {!loading && !error && rows.length === 0 && (
            <div className="p-8 text-center text-outline bg-surface-container-lowest rounded-2xl border border-surface-container-high">
              Không có bộ thẻ nào khớp với tiêu chí tìm kiếm.
            </div>
          )}
          {!loading && !error && rows.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rows.map((d) => (
                <div
                  key={d.id}
                  className={`admin-deck-card p-4 rounded-2xl border bg-surface-container-lowest shadow-xs transition-colors flex flex-col justify-between ${
                    d.featured ? "border-amber-400 ring-1 ring-amber-300" : "border-surface-container-high"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant font-mono text-[11px]">
                          {d.level}
                        </span>
                        <AdminStatusBadge
                          label={d.visibility === "public" ? "Public" : "Private"}
                          tone={d.visibility === "public" ? "info" : "neutral"}
                        />
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {d.featured && <AdminStatusBadge label="Featured" tone="warn" icon="grade" />}
                        {d.official && <AdminStatusBadge label="Official" tone="success" icon="verified" />}
                      </div>
                    </div>

                    <Link
                      to={`/admin/decks/${encodeURIComponent(d.id)}`}
                      className="font-bold text-body-md text-on-surface hover:text-primary hover:underline line-clamp-1 block"
                    >
                      {d.title}
                    </Link>
                    <div className="text-label-sm text-outline mt-1 line-clamp-1">
                      Chủ: <span className="text-on-surface-variant font-medium">{d.ownerEmail}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-surface-container-high/60 flex items-center justify-between text-body-sm">
                    <button
                      type="button"
                      onClick={() => setPreviewDeckId(d.id)}
                      className="flex items-center gap-1 text-on-surface-variant hover:text-primary font-medium cursor-pointer"
                      title="Mở ngăn lật xem thẻ"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">style</span>
                      <span className="font-semibold">{d.cardCount} thẻ (Lật xem)</span>
                    </button>
                    <div className="flex items-center gap-1 font-mono text-body-sm font-semibold text-amber-600">
                      <span>★</span>
                      <span>{d.avgStars === null ? "—" : d.avgStars.toFixed(1)}</span>
                    </div>
                    <Link
                      to={`/admin/decks/${encodeURIComponent(d.id)}`}
                      className="inline-flex items-center gap-0.5 text-label-sm font-semibold text-primary hover:underline"
                    >
                      <span>Chi tiết</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">chevron_right</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <AdminTableShell
          caption="Danh sách bộ thẻ"
          stickyActions
          loading={loading}
          error={error}
          empty={rows.length === 0}
          emptyText="Không có bộ thẻ nào khớp với tiêu chí tìm kiếm."
          onRetry={() => setRetry((n) => n + 1)}
          statusText={data ? `${data.total.toLocaleString("vi-VN")} bộ thẻ học` : undefined}
        >
          <thead>
            <tr>
              <th scope="col">Bộ thẻ & Tác giả</th>
              <th scope="col">Hiển thị</th>
              <th scope="col">Cờ chứng thực</th>
              <th scope="col">Quy mô</th>
              <th scope="col">Đánh giá & Tải</th>
              <th scope="col">Báo cáo</th>
              <th scope="col" className="w-32 text-right">
                <span className="sr-only">Thao tác</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id} className="admin-deck-row hover:bg-surface-container-low/50 transition-colors">
                <td>
                  <div className="font-semibold text-on-surface text-body-md">
                    <Link to={`/admin/decks/${encodeURIComponent(d.id)}`} className="hover:text-primary hover:underline">
                      {d.title}
                    </Link>
                  </div>
                  <div className="flex items-center gap-2 text-label-sm text-on-surface-variant mt-0.5">
                    <span className="font-semibold px-2 py-0.5 rounded bg-primary-fixed text-on-primary-fixed-variant font-mono text-[11px]">
                      {d.level}
                    </span>
                    {d.category && (
                      <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface-variant text-[11px]">
                        {d.category}
                      </span>
                    )}
                    <span>· Chủ: </span>
                    <Link
                      to={`/admin/users/${d.ownerId}`}
                      className="text-primary hover:underline truncate max-w-[200px]"
                      title={`Xem tài khoản ${d.ownerEmail}`}
                    >
                      {d.ownerEmail}
                    </Link>
                  </div>
                </td>
                <td>
                  <AdminStatusBadge
                    label={d.visibility === "public" ? "Public" : "Private"}
                    tone={d.visibility === "public" ? "info" : "neutral"}
                  />
                </td>
                <td>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {d.official && <AdminStatusBadge label="Official" tone="success" icon="verified" />}
                    {d.featured && <AdminStatusBadge label="Featured" tone="warn" icon="grade" />}
                    {!d.official && !d.featured && <span className="text-outline text-xs">N/A</span>}
                  </div>
                </td>
                <td>
                  <button
                    type="button"
                    onClick={() => setPreviewDeckId(d.id)}
                    className="inline-flex items-center gap-1 text-primary hover:underline font-mono font-bold text-body-sm cursor-pointer"
                    title="Bấm để lật xem các thẻ"
                  >
                    <span>{d.cardCount}</span>
                    <span className="text-outline text-label-sm font-normal">thẻ</span>
                  </button>
                </td>
                <td>
                  <div className="flex items-center gap-1 font-mono text-body-sm font-semibold text-amber-600">
                    <span>★</span>
                    <span>{d.avgStars === null ? "N/A" : d.avgStars.toFixed(1)}</span>
                  </div>
                  <div className="text-xs text-outline">{d.downloads} lượt tải</div>
                </td>
                <td>
                  {d.openReports > 0 ? (
                    <Link to={`/admin/reports?deckId=${encodeURIComponent(d.id)}`}>
                      <AdminStatusBadge label={`${d.openReports} mở`} tone="error" icon="flag" />
                    </Link>
                  ) : (
                    <span className="text-outline font-mono">0</span>
                  )}
                </td>
                <td className="text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewDeckId(d.id)}
                      className="px-2 py-1 rounded-lg border border-outline-variant hover:bg-surface-container text-body-sm font-semibold text-primary transition-colors cursor-pointer"
                      title="Lật xem nhanh các thẻ"
                    >
                      Xem thẻ
                    </button>
                    <Link
                      to={`/admin/decks/${encodeURIComponent(d.id)}`}
                      className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container hover:border-primary text-body-sm font-semibold text-primary transition-colors"
                    >
                      <span>Chi tiết</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">chevron_right</span>
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTableShell>
      )}

      {/* Phân trang: Mặc định 10 dòng, chọn 10/20/50, nhảy trang và thống kê số lượng */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="bộ thẻ"
        />
      )}

      {/* Flashcard Inspector Drawer */}
      <DeckInspectorDrawer
        deckId={previewDeckId}
        onClose={() => setPreviewDeckId(null)}
        onFlagsChanged={() => setRetry((n) => n + 1)}
      />
    </div>
  );
};

const RatingsTab: React.FC<{ q: ReturnType<typeof useAdminQuery>; canAct: boolean }> = ({ q, canAct }) => {
  const pageSize = q.size || 10;
  const dialog = useDialog();
  const [draft, setDraft] = useDebouncedQueryParam(q, "q");
  const [retry, setRetry] = useState(0);

  const { data, loading, error } = useAsync(
    () => fetchAdminRatings({ q: q.get("q"), deckId: q.get("deckId"), page: q.page, size: pageSize }),
    [q.key, retry, pageSize]
  );
  const rows = data?.items ?? [];

  return (
    <>
      <AdminFilterBar
        onSubmit={(e) => {
          e.preventDefault();
          q.set({ q: draft.trim() || undefined });
        }}
      >
        <div className="flex flex-col gap-1 w-full sm:w-72">
          <label className="text-label-sm text-outline font-semibold">Tìm nội dung bình luận</label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-outline select-none pointer-events-none"
            >
              search
            </span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={100}
              className={`${adminFieldClass} w-full pl-8 pr-8`}
              placeholder="Nội dung cần kiểm tra..."
            />
            {draft && (
              <button
                type="button"
                onClick={() => {
                  setDraft("");
                  q.set({ q: undefined });
                }}
                aria-label="Xoá tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5 rounded transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  close
                </span>
              </button>
            )}
          </div>
        </div>

        {q.get("deckId") && (
          <span className="text-body-sm text-on-surface-variant flex items-center gap-1 bg-surface-container px-2.5 py-1.5 rounded-lg border border-surface-container-high">
            <span>Bộ thẻ #{q.get("deckId")}</span>
            <button
              type="button"
              className="underline cursor-pointer text-primary font-semibold ml-1"
              onClick={() => q.set({ deckId: undefined })}
            >
              bỏ lọc
            </button>
          </span>
        )}

        {(draft || q.get("deckId")) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraft("");
              q.set({ q: undefined, deckId: undefined });
            }}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">restart_alt</span>
            Đặt lại
          </Button>
        )}
      </AdminFilterBar>

      <AdminTableShell
        caption="Bình luận đánh giá"
        stickyActions={canAct}
        loading={loading}
        error={error}
        empty={rows.length === 0}
        emptyText="Không có bình luận đánh giá nào."
        onRetry={() => setRetry((n) => n + 1)}
        statusText={data ? `${data.total.toLocaleString("vi-VN")} bình luận` : undefined}
      >
        <thead>
          <tr>
            <th scope="col" className="w-48">Bộ thẻ</th>
            <th scope="col" className="w-48">Người đánh giá</th>
            <th scope="col" className="w-24">Số sao</th>
            <th scope="col">Bình luận của học viên</th>
            <th scope="col" className="w-36">Thời điểm</th>
            {canAct && (
              <th scope="col" className="w-24 text-right">
                <span className="sr-only">Thao tác</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-surface-container-low/40 transition-colors">
              <td>
                <Link
                  to={`/admin/decks/${encodeURIComponent(r.deckId)}`}
                  className="font-semibold text-primary hover:underline line-clamp-2 text-body-sm"
                >
                  {r.deckTitle}
                </Link>
              </td>
              <td>
                <div className="font-semibold text-on-surface text-body-sm">{r.userEmail}</div>
                <div className="text-outline text-label-sm font-mono">ID #{r.userId}</div>
              </td>
              <td>
                <div className="flex items-center gap-0.5 text-amber-500 font-bold text-body-sm">
                  <span>★</span>
                  <span>{r.stars}</span>
                </div>
              </td>
              <td>
                <div className="max-w-xl break-words text-on-surface bg-surface-container-low/40 p-2.5 rounded-xl border border-surface-container-high/60 text-body-sm leading-relaxed">
                  “{r.comment}”
                </div>
              </td>
              <td className="whitespace-nowrap text-on-surface-variant text-label-sm">
                {formatShort(r.updatedAt)}
              </td>
              {canAct && (
                <td className="text-right">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-error hover:bg-error/10 hover:text-error"
                    onClick={async () => {
                      const ok = await dialog.confirm({
                        title: "Xoá bình luận vi phạm?",
                        message: `Bình luận của ${r.userEmail} sẽ bị xoá vĩnh viễn, điểm đánh giá ${r.stars} sao vẫn giữ nguyên.`,
                        confirmLabel: "Xoá bình luận",
                        tone: "danger",
                        action: () => clearRatingComment(r.id),
                      });
                      if (ok) setRetry((n) => n + 1);
                    }}
                  >
                    Xoá
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </AdminTableShell>

      {/* Phân trang: 10 dòng, chọn 10/20/50 */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="bình luận"
        />
      )}
    </>
  );
};

const EXTRACTION_STATUSES = [
  { key: "", label: "Tất cả" },
  { key: "DONE", label: "Hoàn tất" },
  { key: "RUNNING", label: "Đang chạy" },
  { key: "QUEUED", label: "Đang chờ" },
  { key: "FAILED", label: "Thất bại" },
];

const SOURCE_TYPE_LABELS: Record<string, string> = {
  raw_text: "Văn bản dán",
  image: "Hình ảnh",
  pdf: "Tài liệu PDF",
  youtube: "Video YouTube",
  audio: "Tập tin âm thanh",
};

const ExtractionStatusBadge: React.FC<{ status: ExtractionStatus }> = ({ status }) => {
  const tone =
    status === "DONE"
      ? "success"
      : status === "RUNNING"
        ? "info"
        : status === "FAILED"
          ? "error"
          : "neutral";
  return <AdminStatusBadge label={status} tone={tone} />;
};

const isActiveStatus = (status: ExtractionStatus): boolean =>
  status === "RUNNING" || status === "QUEUED";

const ExtractionsTab: React.FC<{ q: ReturnType<typeof useAdminQuery>; canAct: boolean }> = ({ q, canAct }) => {
  const pageSize = q.size || 10;
  const dialog = useDialog();
  const [retry, setRetry] = useState(0);
  const currentStatus = q.get("status");

  const { data, loading, error } = useAsync(
    () => fetchAdminExtractions({ status: q.get("status"), userId: q.get("userId"), page: q.page, size: pageSize }),
    [q.key, retry, pageSize]
  );
  const rows = data?.items ?? [];

  return (
    <div className="flex flex-col gap-space-md">
      {/* Quick filter pills */}
      <div className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit flex-wrap">
        {EXTRACTION_STATUSES.map((st) => {
          const isActive = (currentStatus || "") === st.key;
          return (
            <button
              key={st.key}
              type="button"
              onClick={() => q.set({ status: st.key || undefined })}
              className={`px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 active:scale-[0.98] cursor-pointer ${
                isActive
                  ? "bg-surface-container-lowest text-primary shadow-xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      <AdminFilterBar onSubmit={(e) => e.preventDefault()}>
        <label className={adminLabelClass}>
          Trạng thái xử lý AI
          <SelectDropdown
            value={q.get("status")}
            onValueChange={(nextValue) => q.set({ status: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả trạng thái</option>
            {["QUEUED", "RUNNING", "DONE", "FAILED", "CANCELLED"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </SelectDropdown>
        </label>
        {q.get("userId") && (
          <span className="text-body-sm text-on-surface-variant flex items-center gap-1 bg-surface-container px-2.5 py-1.5 rounded-lg border border-surface-container-high">
            <span>Người dùng #{q.get("userId")}</span>
            <button
              type="button"
              className="underline cursor-pointer text-primary font-semibold ml-1"
              onClick={() => q.set({ userId: undefined })}
            >
              bỏ lọc
            </button>
          </span>
        )}
      </AdminFilterBar>

      <AdminTableShell
        caption="Lượt bóc tách"
        stickyActions={canAct}
        loading={loading}
        error={error}
        empty={rows.length === 0}
        emptyText="Không có tác vụ bóc tách AI nào."
        onRetry={() => setRetry((n) => n + 1)}
        statusText={data ? `${data.total.toLocaleString("vi-VN")} lượt bóc tách` : undefined}
      >
        <thead>
          <tr>
            <th scope="col">Học viên</th>
            <th scope="col">Nguồn tài liệu</th>
            <th scope="col" className="min-w-[180px]">Pipeline AI</th>
            <th scope="col">Thông tin lỗi</th>
            <th scope="col">Khởi tạo</th>
            <th scope="col">Hoàn tất</th>
            {canAct && (
              <th scope="col" className="text-right">
                <span className="sr-only">Thao tác</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ job, userEmail, purpose }) => (
            <tr key={job.id} className="hover:bg-surface-container-low/40 transition-colors">
              <td className="font-semibold text-on-surface">
                <div>{userEmail}</div>
                <div className="text-outline text-label-sm font-mono">ID #{job.id}</div>
              </td>
              <td>
                <div className="font-medium text-body-sm">{SOURCE_TYPE_LABELS[job.sourceType] ?? job.sourceType}</div>
                <div className="text-on-surface-variant truncate max-w-[14rem] text-label-sm">{job.sourceName || "Văn bản dán"}</div>
                {purpose === "learning_path" && (
                  <span className="inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.2 rounded bg-primary-fixed text-on-primary-fixed-variant">
                    Lộ trình học
                  </span>
                )}
              </td>
              <td>
                {/* Pipeline Progress Indicator */}
                <div className="flex flex-col gap-1 min-w-[160px]">
                  <div className="flex items-center justify-between text-[11px]">
                    <ExtractionStatusBadge status={job.status} />
                    <span className="font-mono text-outline">{job.stage || "idle"}</span>
                  </div>
                  <div className="w-full bg-surface-container-high rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-full transition-colors ${
                        job.status === "DONE"
                          ? "w-full bg-secondary"
                          : job.status === "FAILED"
                            ? "w-full bg-error"
                            : job.status === "RUNNING"
                              ? "w-3/4 bg-primary motion-safe:animate-pulse"
                              : "w-1/4 bg-outline/40"
                      }`}
                    />
                  </div>
                </div>
              </td>
              <td className="max-w-xs text-error break-words text-label-sm">{job.errorMessage ?? ""}</td>
              <td className="whitespace-nowrap text-on-surface-variant text-label-sm">{formatShort(job.createdAt)}</td>
              <td className="whitespace-nowrap text-on-surface-variant text-label-sm">{formatShort(job.finishedAt)}</td>
              {canAct && (
                <td className="text-right">
                  {!isActiveStatus(job.status) && purpose !== "learning_path" && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-error hover:bg-error/10 hover:text-error"
                      onClick={async () => {
                        const ok = await dialog.confirm({
                          title: "Xoá lượt bóc tách?",
                          message: "Kết quả bóc tách bị xoá; bộ thẻ đã tạo từ nó vẫn giữ nguyên.",
                          confirmLabel: "Xoá",
                          tone: "danger",
                          action: () => deleteAdminExtraction(job.id),
                        });
                        if (ok) setRetry((n) => n + 1);
                      }}
                    >
                      Xoá
                    </Button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </AdminTableShell>

      {/* Phân trang: 10 dòng, chọn 10/20/50 */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="tác vụ"
        />
      )}
    </div>
  );
};

export const AdminDecksPage: React.FC = () => {
  const q = useAdminQuery({ tab: "decks", size: "10" });
  const { userProfile } = useAuth();
  const canAct = atLeast(userProfile?.role, "ADMIN");
  const tab = (TABS.some((t) => t.key === q.get("tab")) ? q.get("tab") : "decks") as Tab;

  return (
    <section className="flex flex-col gap-space-lg pb-space-xl">
      <AdminPageHeader
        title="Quản trị Nội dung"
        description="Kiểm duyệt kho bộ thẻ tiếng Nhật, bình luận đánh giá và quản lý tác vụ bóc tách AI."
      />

      <nav className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit" aria-label="Loại nội dung">
        {TABS.map((t) => (
          <Link
            key={t.key}
            to={`/admin/decks?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 active:scale-[0.98] ${
              tab === t.key
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{t.icon}</span>
            <span>{t.label}</span>
          </Link>
        ))}
      </nav>

      {tab === "decks" && <DecksTab q={q} />}
      {tab === "ratings" && <RatingsTab q={q} canAct={canAct} />}
      {tab === "extractions" && <ExtractionsTab q={q} canAct={canAct} />}
    </section>
  );
};

export default AdminDecksPage;
