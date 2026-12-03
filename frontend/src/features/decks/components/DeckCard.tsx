import React, { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, CalendarClock, CircleCheck, Clock3, Layers } from "lucide-react";
import type { Deck } from "@/types/api.types";
import { canEditDeck, deckSourceLabel, type DeckProgress } from "@/lib/deckUtils";
import { relativeDayLabel } from "@/lib/timeLabel";
import { deckUpdatedAt } from "../deckListUtils";

export interface DeckCardProps {
  deck: Deck;
  isNew?: boolean;
  progress?: Pick<DeckProgress, "due" | "newCards">;
  /** ID thư mục cha hiện tại để gắn vào URL và chuyển hướng quay lại */
  folderId?: string;
  onDelete?: (deck: Deck) => void;
  onRemoveFromFolder?: (deck: Deck) => void;
}

const chip = "inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2 whitespace-nowrap";
const menuItem = "w-full text-left px-3 py-2 text-xs flex items-center gap-2 cursor-pointer font-medium";

const LEVEL_BADGES: Record<string, string> = {
  N5: "bg-blue-100 text-blue-900 border-blue-300",
  N4: "bg-emerald-100 text-emerald-900 border-emerald-300",
  N3: "bg-amber-100 text-amber-900 border-amber-300",
  N2: "bg-rose-100 text-rose-900 border-rose-300",
  N1: "bg-purple-100 text-purple-900 border-purple-300",
};

const amberStatus = {
  borderAccent: "[--deck-border-accent:theme(colors.amber.400)]",
  iconColor: "bg-amber-100 text-amber-800",
  actionColor: "bg-amber-100 hover:bg-amber-200 text-amber-900",
};

const DECK_STATUS = {
  mixed: { ...amberStatus, icon: CalendarClock, label: "Đến hạn và có thẻ mới" },
  due: { ...amberStatus, icon: Clock3, label: "Có thẻ đến hạn" },
  new: {
    icon: BookOpen, label: "Có thẻ mới", borderAccent: "[--deck-border-accent:theme(colors.blue.400)]",
    iconColor: "bg-blue-100 text-blue-700", actionColor: "bg-blue-50 hover:bg-blue-100 text-blue-700",
  },
  done: {
    icon: CircleCheck, label: "Xong hôm nay", borderAccent: "[--deck-border-accent:theme(colors.emerald.400)]",
    iconColor: "bg-emerald-100 text-emerald-700", actionColor: "bg-emerald-50 hover:bg-emerald-100 text-emerald-800",
  },
  empty: {
    icon: Layers, label: "Chưa có thẻ", borderAccent: "[--deck-border-accent:theme(colors.slate.400)]",
    iconColor: "bg-slate-100 text-slate-600", actionColor: "bg-slate-100 hover:bg-slate-200 text-slate-700",
  },
};

export const DeckCard: React.FC<DeckCardProps> = ({
  deck,
  isNew = false,
  progress,
  folderId,
  onDelete,
  onRemoveFromFolder,
}) => {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const go = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const id = encodeURIComponent(deck.id);
  const updated = relativeDayLabel(deckUpdatedAt(deck));
  const owner = deck.access === "owner";
  const isReference = deck.deckType === "reference";
  const hasCards = deck.cards.length > 0;
  const editable = canEditDeck(deck);
  const dueCount = progress?.due ?? 0;
  const newCount = progress?.newCards ?? 0;
  const statusKey = !hasCards ? "empty" : !progress ? null
    : dueCount > 0 ? (newCount > 0 ? "mixed" : "due")
    : newCount > 0 ? "new" : "done";
  const status = statusKey ? DECK_STATUS[statusKey] : null;
  const StatusIcon = status?.icon;
  const borderClass = status
    ? `border-[1.5px] border-transparent [background:linear-gradient(white,white)_padding-box,linear-gradient(to_right,var(--deck-border-accent),theme(colors.slate.200)_30%)_border-box] ${status.borderAccent}`
    : "border border-slate-200/90 bg-white";
  const actionLabel = !hasCards ? "Thêm thẻ" : dueCount > 0 ? `Ôn tập (${dueCount})` : newCount > 0 ? `Học (${newCount})` : "Ôn tập";
  const levelClass = LEVEL_BADGES[deck.level] ?? "bg-slate-100 text-slate-800 border-slate-200";

  const folderReturnParam = folderId ? encodeURIComponent(`/folders?folderId=${encodeURIComponent(folderId)}`) : "";
  const deckPath = folderId ? `/decks/${id}?folderId=${encodeURIComponent(folderId)}` : `/decks/${id}`;

  const studyUrl = `/decks/${id}/study${folderReturnParam ? `?returnTo=${folderReturnParam}` : ""}`;
  const quizUrl = `/decks/${id}/quiz${folderReturnParam ? `?returnTo=${folderReturnParam}` : ""}`;
  const actionUrl = hasCards ? studyUrl : `/decks/${id}/add-cards`;

  return (
    <li className={`relative flex flex-col justify-between p-4 sm:p-5 rounded-2xl hover:shadow-md transition-all shadow-xs group ${borderClass} ${isNew ? "ring-2 ring-emerald-400" : ""} ${open ? "z-30" : ""}`}>
      <div>
        {/* Nhãn bộ thẻ bên trái, quyền hiển thị và thao tác bên phải. */}
        <div className="flex items-start justify-between gap-2 mb-2.5">
          <div className="flex min-w-0 flex-wrap items-start gap-1.5">
            <span className={`${chip} text-[11px] font-bold ${levelClass}`}>
              {deck.level}
            </span>
            <span className={`${chip} text-[11px] font-medium bg-slate-100 text-slate-600 border-slate-200/60`}>
              {deck.cards.length} thẻ
            </span>
            {isReference && (
              <span
                title="Bộ thẻ tham chiếu: dùng chung thẻ và đồng bộ tiến độ SRS với bộ gốc"
                className={`${chip} text-[10px] font-semibold bg-indigo-50 text-indigo-700 border-indigo-200/70`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[11px]">link</span>
                Tham chiếu
              </span>
            )}
            {!owner && (
              <span className={`${chip} text-[10px] font-semibold bg-purple-50 text-purple-700 border-purple-200/60`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[11px]">group</span>
                {deckSourceLabel(deck) === "Cá nhân" ? "Cộng đồng" : deckSourceLabel(deck)}
              </span>
            )}
          </div>

          <div className="flex h-7 shrink-0 items-start gap-1.5">
            {owner && (
              deck.visibility === "public" ? (
                <span className={`${chip} text-[10px] font-semibold bg-blue-50 text-blue-700 border-blue-200/60`}>
                  <span className="material-symbols-outlined text-[11px]">public</span>
                  Công khai
                </span>
              ) : (
                <span className={`${chip} text-[10px] font-semibold bg-slate-100 text-slate-700 border-slate-200/60`}>
                  <span className="material-symbols-outlined text-[11px]">lock</span>
                  Riêng tư
                </span>
              )
            )}

            {status && StatusIcon && (
              <span
                role="img"
                aria-label={status.label}
                title={status.label}
                className={`relative z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-md ${status.iconColor}`}
              >
                <StatusIcon size={16} aria-hidden="true" />
              </span>
            )}

            <div className={`relative flex ${open ? "z-40" : "z-10"}`} ref={menuRef}>
              <button
                ref={buttonRef}
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={`Thao tác với bộ thẻ "${deck.title}"`}
                title="Thao tác"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">more_horiz</span>
              </button>

              {open && (
                <div
                  id={menuId}
                  role="menu"
                  className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-white shadow-xl border border-slate-200 py-1 z-50 animate-in fade-in zoom-in-95"
                >
                  {hasCards && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => go(studyUrl)}
                        className={`${menuItem} text-slate-800 hover:bg-slate-50`}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-blue-600">play_arrow</span>
                        {actionLabel}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => go(quizUrl)}
                        className={`${menuItem} text-slate-800 hover:bg-slate-50`}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-indigo-600">quiz</span>
                        Kiểm tra Quiz
                      </button>
                    </>
                  )}
                  {editable && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => go(`/decks/${id}/edit`)}
                      className={`${menuItem} text-slate-800 hover:bg-slate-50`}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-slate-600">edit</span>
                      Chỉnh sửa
                    </button>
                  )}
                  {owner && !isReference && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => go(`/decks/${id}?share=1`)}
                      className={`${menuItem} text-slate-800 hover:bg-slate-50`}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-emerald-600">share</span>
                      Chia sẻ
                    </button>
                  )}
                  {folderId && owner && onRemoveFromFolder && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setOpen(false); onRemoveFromFolder(deck); }}
                      className={`${menuItem} text-slate-800 hover:bg-slate-50`}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-amber-600">folder_off</span>
                      Đưa ra khỏi thư mục
                    </button>
                  )}
                  {owner ? (
                    onDelete && (
                      <>
                        <div role="separator" className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setOpen(false); onDelete(deck); }}
                          className={`${menuItem} text-rose-600 hover:bg-rose-50`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">delete</span>
                          Xoá bộ thẻ
                        </button>
                      </>
                    )
                  ) : (
                    onDelete && (
                      <>
                        <div role="separator" className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setOpen(false); onDelete(deck); }}
                          className={`${menuItem} text-rose-600 hover:bg-rose-50`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">bookmark_remove</span>
                          Bỏ theo dõi
                        </button>
                      </>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Title & Description */}
        <h2 className="font-bold text-slate-900 text-base leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">
          <Link
            to={deckPath}
            className="focus:outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-blue-500"
          >
            {deck.title}
          </Link>
        </h2>
        {deck.description?.trim() && (
          <p className="text-xs text-slate-500 line-clamp-2 mt-1">{deck.description}</p>
        )}
      </div>

      {/* 1-Click Action Footer (relative z-10 so clicks don't hit link) */}
      <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 relative z-10">
        <span className="text-[11px] text-slate-400 font-medium">
          {updated ? `Cập nhật ${updated}` : `${deck.cards.length} thẻ`}
        </span>

        {(hasCards || editable) && (
          <Link
            to={actionUrl}
            className={`px-3 py-1.5 rounded-xl font-bold text-xs whitespace-nowrap transition-colors ${status?.actionColor ?? DECK_STATUS.empty.actionColor}`}
          >
            {actionLabel}
          </Link>
        )}
      </div>
    </li>
  );
};

export default DeckCard;

export const DeckCardSkeleton: React.FC = () => (
  <li className="bg-white rounded-2xl p-4 md:p-5 border border-slate-200/90 shadow-xs flex flex-col justify-between gap-3 animate-pulse" aria-hidden="true">
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="h-5 w-10 rounded bg-slate-200" />
        <div className="h-4 w-16 rounded bg-slate-100" />
      </div>
      <div className="space-y-1.5">
        <div className="h-4 w-4/5 rounded bg-slate-200" />
        <div className="h-3 w-3/5 rounded bg-slate-100" />
      </div>
      <div className="h-3 w-full rounded bg-slate-100" />
    </div>
    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="h-3 w-20 rounded bg-slate-100" />
        <div className="h-3 w-8 rounded bg-slate-100" />
      </div>
      <div className="w-full h-1.5 rounded-full bg-slate-100" />
      <div className="w-full h-8 rounded-xl bg-slate-200" />
    </div>
  </li>
);
