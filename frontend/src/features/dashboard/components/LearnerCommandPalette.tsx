import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Deck } from "@/types/api.types";

export interface LearnerCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  decks: Deck[];
}

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Bộ thẻ của bạn" | "Trang học tập" | "Tra cứu nhanh";
  icon: string;
  to: string;
  keywords?: string[];
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

const STATIC_LEARNER_PAGES: CommandItem[] = [
  {
    id: "page-dashboard",
    title: "Tổng quan",
    subtitle: "KPI học tập, mục tiêu hôm nay và gợi ý tiếp theo",
    category: "Trang học tập",
    icon: "dashboard",
    to: "/",
    keywords: ["tong quan", "dashboard", "trang chu", "kpi"],
  },
  {
    id: "page-decks",
    title: "Bộ thẻ của tôi",
    subtitle: "Quản lý, lọc và ôn tập các bộ flashcard",
    category: "Trang học tập",
    icon: "style",
    to: "/decks",
    keywords: ["bo the", "decks", "flashcard", "on tap"],
  },
  {
    id: "page-deck-new",
    title: "Tạo bộ thẻ mới",
    subtitle: "Soạn bộ thẻ từ vựng & Hán tự mới",
    category: "Trang học tập",
    icon: "add_circle",
    to: "/decks/new",
    keywords: ["tao bo the", "them the", "new deck"],
  },
  {
    id: "page-folders",
    title: "Thư mục học",
    subtitle: "Sắp xếp bộ thẻ theo cây thư mục và chia sẻ",
    category: "Trang học tập",
    icon: "folder",
    to: "/folders",
    keywords: ["thu muc", "folders", "nhom"],
  },
  {
    id: "page-extractions",
    title: "Quét tài liệu AI",
    subtitle: "Trích xuất từ vựng tiếng Nhật từ PDF, ảnh, văn bản",
    category: "Trang học tập",
    icon: "document_scanner",
    to: "/extractions",
    keywords: ["quet tai lieu", "ocr", "ai", "trich xuat", "pdf"],
  },
  {
    id: "page-roadmap",
    title: "Lộ trình học tập",
    subtitle: "Kế hoạch ôn tập hằng ngày và củng cố điểm yếu",
    category: "Trang học tập",
    icon: "alt_route",
    to: "/roadmap",
    keywords: ["lo trinh", "roadmap", "ke hoach", "diem yeu"],
  },
  {
    id: "page-classrooms",
    title: "Lớp học",
    subtitle: "Tham gia lớp học hoặc quản lý bài tập cùng giáo viên",
    category: "Trang học tập",
    icon: "school",
    to: "/classrooms",
    keywords: ["lop hoc", "classroom", "giao vien", "hoc vien"],
  },
  {
    id: "page-quiz",
    title: "Phòng thi Quiz",
    subtitle: "Kiểm tra trắc nghiệm và xem lịch sử làm bài",
    category: "Trang học tập",
    icon: "quiz",
    to: "/quiz",
    keywords: ["quiz", "kiem tra", "thi thu", "trac nghiem"],
  },
  {
    id: "page-library",
    title: "Thư viện cộng đồng",
    subtitle: "Khám phá và sao chép bộ thẻ chuẩn JLPT N5–N1",
    category: "Trang học tập",
    icon: "auto_stories",
    to: "/library",
    keywords: ["thu vien", "cong dong", "library", "jlpt"],
  },
  {
    id: "page-dict",
    title: "Từ điển Nhật–Việt",
    subtitle: "Tra từ vựng, câu ví dụ, Hán tự và âm Hán-Việt",
    category: "Trang học tập",
    icon: "menu_book",
    to: "/dictionary",
    keywords: ["tu dien", "dictionary", "kanji", "han viet", "so tay"],
  },
  {
    id: "page-graph",
    title: "Sơ đồ chữ Hán",
    subtitle: "Khám phá cấu tạo bộ thủ, thành phần chỉ âm và từ ghép",
    category: "Trang học tập",
    icon: "account_tree",
    to: "/graph",
    keywords: ["so do", "chu han", "kanji", "bo thu", "graph"],
  },
  {
    id: "page-profile",
    title: "Hồ sơ & Cài đặt",
    subtitle: "Trình độ JLPT, mục tiêu ngày, bảo mật và thống kê",
    category: "Trang học tập",
    icon: "person",
    to: "/profile",
    keywords: ["ho so", "profile", "cai dat", "muc tieu"],
  },
];

/** Bảng tìm kiếm nhanh (⌘K / Ctrl+K) cho Learner: tìm bộ thẻ, nhảy trang và tra cứu Từ điển / Sơ đồ Hán tự. */
export const LearnerCommandPalette: React.FC<LearnerCommandPaletteProps> = ({ open, onClose, decks }) => {
  if (!open) return null;
  return <LearnerCommandPaletteBody onClose={onClose} decks={decks} />;
};

const LearnerCommandPaletteBody: React.FC<Omit<LearnerCommandPaletteProps, "open">> = ({ onClose, decks }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, []);

  const items = useMemo<CommandItem[]>(() => {
    const q = fold(query);
    const trimmed = query.trim();

    const deckItems: CommandItem[] = decks
      .filter((d) => !q || fold(d.title).includes(q) || fold(d.level).includes(q))
      .slice(0, q ? 6 : 4)
      .map((d) => ({
        id: `deck-${d.id}`,
        title: d.title,
        subtitle: `${d.level} · ${d.cards.length} thẻ`,
        category: "Bộ thẻ của bạn",
        icon: "style",
        to: `/decks/${d.id}`,
      }));

    const pageItems = STATIC_LEARNER_PAGES.filter(
      (p) =>
        !q ||
        fold(p.title).includes(q) ||
        fold(p.subtitle).includes(q) ||
        p.keywords?.some((k) => k.includes(q))
    );

    const quickLookup: CommandItem[] = trimmed
      ? [
          {
            id: "lookup-dict",
            title: `Tra từ điển: "${trimmed}"`,
            subtitle: "Mở kết quả trong Từ điển Nhật–Việt",
            category: "Tra cứu nhanh",
            icon: "menu_book",
            to: `/dictionary?q=${encodeURIComponent(trimmed)}`,
          },
          {
            id: "lookup-graph",
            title: `Xem Sơ đồ chữ Hán: "${trimmed}"`,
            subtitle: "Phân tích bộ thủ và mạng lưới từ ghép",
            category: "Tra cứu nhanh",
            icon: "account_tree",
            to: `/graph?q=${encodeURIComponent(trimmed)}`,
          },
        ]
      : [];

    return [...deckItems, ...pageItems, ...quickLookup];
  }, [decks, query]);

  const activeIndex = items.length === 0 ? 0 : Math.min(selectedIndex, items.length - 1);

  const handleSelect = (item: CommandItem) => {
    onClose();
    navigate(item.to);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex(items.length > 0 ? (activeIndex + 1) % items.length : 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(items.length > 0 ? (activeIndex - 1 + items.length) % items.length : 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[activeIndex]) handleSelect(items[activeIndex]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  let currentCategory = "";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh"
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-16 sm:pt-24 px-4 motion-safe:animate-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-xl border border-slate-200 overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center px-4 py-3 border-b border-slate-200/80 gap-3 bg-white">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-slate-400 shrink-0">
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Tìm bộ thẻ, chuyển trang nhanh, hoặc gõ từ cần tra…"
            className="w-full bg-transparent text-sm text-on-surface placeholder:text-slate-400 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Xóa từ khóa"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
            </button>
          ) : (
            <kbd className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
              ESC
            </kbd>
          )}
        </div>

        <div className="overflow-y-auto p-2 space-y-0.5">
          {items.length === 0 ? (
            <div className="p-8 text-center text-slate-500 text-sm">
              Không tìm thấy kết quả phù hợp với &ldquo;{query}&rdquo;.
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === activeIndex;
              const showHeader = item.category !== currentCategory;
              if (showHeader) currentCategory = item.category;

              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold text-slate-400">
                      {item.category}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => handleSelect(item)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      isSelected ? "bg-primary/5 text-primary" : "text-on-surface hover:bg-slate-50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`material-symbols-outlined text-[20px] shrink-0 ${
                        isSelected ? "text-primary" : "text-slate-400"
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold truncate">{item.title}</span>
                      <span className="block text-xs text-slate-500 truncate">{item.subtitle}</span>
                    </span>
                    {isSelected && (
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary shrink-0">
                        keyboard_return
                      </span>
                    )}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
