import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

export interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  category: "Tra cứu nhanh" | "Trang quản trị";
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

const STATIC_ADMIN_PAGES: CommandItem[] = [
  {
    id: "page-dashboard",
    title: "Tổng quan hệ thống",
    subtitle: "Xem KPI, hàng đợi và sức khoẻ hệ thống",
    category: "Trang quản trị",
    icon: "monitoring",
    to: "/admin",
    keywords: ["tong quan", "dashboard", "kpi", "trang chu", "analytics"],
  },
  {
    id: "page-users",
    title: "Quản lý Người dùng",
    subtitle: "Danh sách người dùng, phân quyền, trạng thái và khoá tài khoản",
    category: "Trang quản trị",
    icon: "group",
    to: "/admin/users",
    keywords: ["nguoi dung", "users", "tai khoan", "role", "email", "khoa", "thanh vien"],
  },
  {
    id: "page-decks",
    title: "Nội dung & Thư viện thẻ",
    subtitle: "Quản trị thư viện bộ thẻ flashcard và thẻ học hệ thống",
    category: "Trang quản trị",
    icon: "style",
    to: "/admin/decks",
    keywords: ["noi dung", "bo the", "decks", "flashcards", "the hoc", "tu vung"],
  },
  {
    id: "page-reports",
    title: "Báo cáo vi phạm",
    subtitle: "Xử lý hàng đợi báo cáo vi phạm nội dung, thẻ, bình luận",
    category: "Trang quản trị",
    icon: "flag",
    to: "/admin/reports",
    keywords: ["bao cao", "reports", "vi pham", "to cao", "flag"],
  },
  {
    id: "page-questions",
    title: "Ngân hàng câu hỏi",
    subtitle: "Quản lý câu hỏi quiz trắc nghiệm và câu hỏi bị báo lỗi",
    category: "Trang quản trị",
    icon: "quiz",
    to: "/admin/questions",
    keywords: ["ngan hang cau hoi", "cau hoi", "quiz", "questions", "trac nghiem", "loi"],
  },
  {
    id: "page-dictionary",
    title: "Từ điển & Thuật ngữ",
    subtitle: "Tra cứu, sửa mục từ điển JMDict, kanji và bình luận từ điển",
    category: "Trang quản trị",
    icon: "menu_book",
    to: "/admin/dictionary",
    keywords: ["tu dien", "dictionary", "nghia", "kanji", "jmdict", "tra cuu"],
  },
  {
    id: "page-moderation",
    title: "Kiểm duyệt AI",
    subtitle: "Duyệt bình luận AI gắn cờ, chặn từ nhạy cảm và quét lại",
    category: "Trang quản trị",
    icon: "shield",
    to: "/admin/moderation",
    keywords: ["kiem duyet ai", "moderation", "ai", "toxic", "chan", "flag", "nhay cam"],
  },
  {
    id: "page-appeals",
    title: "Khiếu nại người dùng",
    subtitle: "Xem xét khiếu nại mở khoá tài khoản và mở khoá bình luận",
    category: "Trang quản trị",
    icon: "gavel",
    to: "/admin/appeals",
    keywords: ["khieu nai", "appeals", "mo khoa", "giai trinh", "don tu"],
  },
  {
    id: "page-audit",
    title: "Nhật ký hệ thống",
    subtitle: "Lịch sử thao tác của các quản trị viên (Audit Log)",
    category: "Trang quản trị",
    icon: "history",
    to: "/admin/audit",
    keywords: ["nhat ky", "audit", "logs", "lich su", "history", "thao tac"],
  },
  {
    id: "page-settings",
    title: "Cấu hình hệ thống",
    subtitle: "Thông báo toàn trang, giới hạn bóc tách AI, mở/đóng đăng ký",
    category: "Trang quản trị",
    icon: "settings",
    to: "/admin/settings",
    keywords: ["cau hinh", "settings", "he thong", "bao tri", "dang ky", "config", "han muc"],
  },
  {
    id: "page-account",
    title: "Hồ sơ của tôi",
    subtitle: "Đổi mật khẩu và xem thông tin tài khoản quản trị",
    category: "Trang quản trị",
    icon: "manage_accounts",
    to: "/admin/account",
    keywords: ["ho so", "account", "profile", "doi mat khau", "password"],
  },
];

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const [queryState, setQueryState] = useState({ open, query: "" });
  const query = queryState.open === open ? queryState.query : "";
  const setQuery = (next: string) => setQueryState({ open, query: next });
  const [selState, setSelState] = useState({ open, query, idx: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Tự động focus input khi mở
  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 50);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  // Chặn scroll body khi modal mở
  useEffect(() => {
    if (open) {
      const original = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = original;
      };
    }
  }, [open]);

  // Sinh danh sách kết quả (Tra cứu nhanh + Trang quản trị)
  const items = useMemo<CommandItem[]>(() => {
    const rawQ = query.trim();
    const qFold = fold(rawQ);
    const dynamicItems: CommandItem[] = [];

    if (rawQ) {
      // 1. Tìm kiếm theo tiền tố @ (Người dùng)
      if (rawQ.startsWith("@")) {
        const target = rawQ.slice(1).trim();
        if (/^\d+$/.test(target)) {
          dynamicItems.push({
            id: `dyn-user-id-${target}`,
            title: `Xem chi tiết Người dùng #${target}`,
            subtitle: `Chuyển thẳng đến trang chi tiết người dùng ID ${target}`,
            category: "Tra cứu nhanh",
            icon: "person",
            to: `/admin/users/${target}`,
          });
        } else if (target) {
          dynamicItems.push({
            id: `dyn-user-q-${target}`,
            title: `Tìm người dùng: "${target}"`,
            subtitle: `Lọc danh sách người dùng theo email hoặc họ tên`,
            category: "Tra cứu nhanh",
            icon: "person_search",
            to: `/admin/users?q=${encodeURIComponent(target)}`,
          });
        }
      }
      // 2. Tìm kiếm theo tiền tố # (Bộ thẻ)
      else if (rawQ.startsWith("#")) {
        const target = rawQ.slice(1).trim();
        if (/^\d+$/.test(target)) {
          dynamicItems.push({
            id: `dyn-deck-id-${target}`,
            title: `Xem chi tiết Bộ thẻ #${target}`,
            subtitle: `Chuyển thẳng đến trang chi tiết bộ thẻ ID ${target}`,
            category: "Tra cứu nhanh",
            icon: "style",
            to: `/admin/decks/${target}`,
          });
        } else if (target) {
          dynamicItems.push({
            id: `dyn-deck-q-${target}`,
            title: `Tìm bộ thẻ: "${target}"`,
            subtitle: `Lọc danh sách bộ thẻ theo tên`,
            category: "Tra cứu nhanh",
            icon: "search",
            to: `/admin/decks?q=${encodeURIComponent(target)}`,
          });
        }
      }
      // 3. Nếu là dạng email hoặc có chứa @
      else if (rawQ.includes("@")) {
        dynamicItems.push({
          id: `dyn-email-${rawQ}`,
          title: `Tìm người dùng email: "${rawQ}"`,
          subtitle: `Chuyển tới quản lý người dùng với email này`,
          category: "Tra cứu nhanh",
          icon: "alternate_email",
          to: `/admin/users?q=${encodeURIComponent(rawQ)}`,
        });
      }
      // 4. Nếu là số thuần tuý (ID)
      else if (/^\d+$/.test(rawQ)) {
        dynamicItems.push(
          {
            id: `dyn-id-user-${rawQ}`,
            title: `Mở trực tiếp Người dùng ID #${rawQ}`,
            subtitle: `/admin/users/${rawQ}`,
            category: "Tra cứu nhanh",
            icon: "person",
            to: `/admin/users/${rawQ}`,
          },
          {
            id: `dyn-id-deck-${rawQ}`,
            title: `Mở trực tiếp Bộ thẻ ID #${rawQ}`,
            subtitle: `/admin/decks/${rawQ}`,
            category: "Tra cứu nhanh",
            icon: "style",
            to: `/admin/decks/${rawQ}`,
          }
        );
      }

      // Luôn gợi ý tra từ điển cho từ khoá nhập vào
      dynamicItems.push({
        id: `dyn-dict-${rawQ}`,
        title: `Tra từ điển cho "${rawQ}"`,
        subtitle: `Mở tab Tìm & sửa trong Quản trị từ điển`,
        category: "Tra cứu nhanh",
        icon: "menu_book",
        to: `/admin/dictionary?tab=search&q=${encodeURIComponent(rawQ)}`,
      });
    }

    // Lọc các trang tĩnh
    const matchedPages = rawQ
      ? STATIC_ADMIN_PAGES.filter((page) => {
          const tFold = fold(page.title);
          const sFold = fold(page.subtitle);
          if (tFold.includes(qFold) || sFold.includes(qFold)) return true;
          return page.keywords?.some((k) => fold(k).includes(qFold));
        })
      : STATIC_ADMIN_PAGES;

    return [...dynamicItems, ...matchedPages];
  }, [query]);

  const selectedIndex =
    selState.open === open && selState.query === query && selState.idx < items.length ? selState.idx : 0;
  const setSelectedIndex = (updater: number | ((prev: number) => number)) => {
    setSelState((prev) => {
      const cur = prev.open === open && prev.query === query && prev.idx < items.length ? prev.idx : 0;
      const next = typeof updater === "function" ? updater(cur) : updater;
      return { open, query, idx: next };
    });
  };

  // Cuộn item được chọn vào view
  useEffect(() => {
    if (!listRef.current) return;
    const selectedEl = listRef.current.querySelector<HTMLElement>(`[data-index="${selectedIndex}"]`);
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  const handleSelect = (item: CommandItem) => {
    onClose();
    navigate(item.to);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[selectedIndex]) {
        handleSelect(items[selectedIndex]);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette Tìm kiếm nhanh"
      className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center pt-16 sm:pt-24 px-4 p-4 motion-safe:animate-in motion-safe:fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-md border border-surface-container-high overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input Bar */}
        <div className="flex items-center px-4 py-3 border-b border-surface-container-high/50 gap-3 bg-surface-container-lowest">
          <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-outline shrink-0">
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm trang, @người dùng, #bộ thẻ, tra từ…"
            className="w-full bg-transparent text-body-md text-on-surface placeholder:text-outline focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-outline hover:text-on-surface cursor-pointer"
              title="Xoá nội dung"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                close
              </span>
            </button>
          ) : (
            <kbd className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-container text-outline border border-surface-container-high">
              ESC
            </kbd>
          )}
        </div>

        {/* Quick Syntax Hint Tags */}
        <div className="px-4 py-2 bg-surface-container-low/50 border-b border-surface-container-high/30 flex items-center gap-2 overflow-x-auto text-[11px] text-outline">
          <span className="font-semibold text-on-surface-variant shrink-0">Gợi ý cú pháp:</span>
          <button
            type="button"
            onClick={() => {
              setQuery("@");
              inputRef.current?.focus();
            }}
            className="px-2 py-0.5 rounded-full bg-surface-container hover:bg-surface-container-high transition-colors shrink-0 cursor-pointer"
          >
            <span className="font-mono font-bold text-primary">@</span> Tìm người dùng
          </button>
          <button
            type="button"
            onClick={() => {
              setQuery("#");
              inputRef.current?.focus();
            }}
            className="px-2 py-0.5 rounded-full bg-surface-container hover:bg-surface-container-high transition-colors shrink-0 cursor-pointer"
          >
            <span className="font-mono font-bold text-secondary">#</span> Tìm bộ thẻ
          </button>
          <button
            type="button"
            onClick={() => {
              setQuery("tu dien");
              inputRef.current?.focus();
            }}
            className="px-2 py-0.5 rounded-full bg-surface-container hover:bg-surface-container-high transition-colors shrink-0 cursor-pointer"
          >
            <span className="font-semibold text-on-surface">Từ điển</span>
          </button>
        </div>

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto p-2 space-y-1 divide-y divide-surface-container-high/20">
          {items.length === 0 ? (
            <div className="p-8 text-center text-outline text-body-sm">
              <span aria-hidden="true" className="material-symbols-outlined text-[36px] mb-2 opacity-50 block">
                search_off
              </span>
              Không tìm thấy lệnh hoặc trang nào phù hợp với &quot;{query}&quot;
            </div>
          ) : (
            (() => {
              let currentCategory = "";
              return items.map((item, idx) => {
                const isSelected = idx === selectedIndex;
                const showCategoryHeader = item.category !== currentCategory;
                if (showCategoryHeader) currentCategory = item.category;

                return (
                  <React.Fragment key={item.id}>
                    {showCategoryHeader && (
                      <div className="text-xs font-semibold text-outline px-3 pt-2.5 pb-1 select-none">
                        {item.category}
                      </div>
                    )}
                    <button
                      type="button"
                      data-index={idx}
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-primary-container text-on-primary font-medium shadow-2xs"
                          : "text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isSelected
                              ? "bg-primary text-on-primary"
                              : "bg-surface-container text-on-surface-variant"
                          }`}
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                            {item.icon}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className={`text-body-sm truncate font-semibold ${isSelected ? "text-on-primary" : "text-on-surface"}`}>
                            {item.title}
                          </div>
                          <div className={`text-body-xs truncate ${isSelected ? "text-on-primary/80" : "text-outline"}`}>
                            {item.subtitle}
                          </div>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="text-[11px] font-mono shrink-0 flex items-center gap-1 text-on-primary/80">
                          <span>Nhấn</span>
                          <kbd className="px-1.5 py-0.5 rounded bg-surface-container-lowest/80 text-primary font-bold border border-primary/20">
                            ↵
                          </kbd>
                        </span>
                      )}
                    </button>
                  </React.Fragment>
                );
              });
            })()
          )}
        </div>

        {/* Footer Shortcut Navigation Bar */}
        <div className="px-4 py-2.5 bg-surface-container-low/70 border-t border-surface-container-high/40 flex items-center justify-between text-[11px] text-outline">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="flex items-center gap-1">
              <kbd className="font-mono bg-surface-container-lowest px-1.5 py-0.5 rounded border border-surface-container-high text-on-surface">
                ↑↓
              </kbd>
              <span>Di chuyển</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="font-mono bg-surface-container-lowest px-1.5 py-0.5 rounded border border-surface-container-high text-on-surface">
                ↵
              </kbd>
              <span>Mở trang</span>
            </span>
            <span className="flex items-center gap-1">
              <kbd className="font-mono bg-surface-container-lowest px-1.5 py-0.5 rounded border border-surface-container-high text-on-surface">
                ESC
              </kbd>
              <span>Đóng</span>
            </span>
          </div>
          <span className="text-[11px] text-outline">NihonGen Command</span>
        </div>
      </div>
    </div>
  );
};
