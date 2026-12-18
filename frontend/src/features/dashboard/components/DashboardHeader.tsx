import React, { useEffect, useId, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import { NotificationBell } from "./NotificationBell";
import type { UserMetrics } from "../types/dashboard.types";
import { getInitials } from "@/lib/textUtils";

interface DashboardHeaderProps {
  displayName: string;
  userEmail: string | null;
  avatarUrl?: string | null;
  currentLevel: string;
  metrics: UserMetrics;
  onOpenEditMetrics: () => void;
  onOpenCommandPalette?: () => void;
  onToggleMobileSidebar: () => void;
  onLogout: () => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  displayName,
  userEmail,
  avatarUrl,
  currentLevel,
  metrics,
  onOpenEditMetrics,
  onOpenCommandPalette,
  onToggleMobileSidebar,
  onLogout,
}) => {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountPanelId = useId();

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [userMenuOpen]);

  // Avatar ảnh từ Google OAuth (nếu có), hoặc fallback chữ cái đầu từ tên thật
  const initials = getInitials(displayName);
  const showAvatarImg = Boolean(avatarUrl && failedAvatarUrl !== avatarUrl);

  return (
    <header className="fixed top-0 left-0 right-0 z-50 h-16 bg-surface-container-lowest/90 backdrop-blur-xl shadow-[0_1px_8px_rgba(4,21,52,0.05)] border-b border-surface-container-high/40">
      <div className="h-full w-full px-gutter-mobile sm:px-gutter flex items-center justify-between gap-2 sm:gap-space-md">
        {/* Left: Brand Logo (điều hướng nằm ở sidebar) */}
        <div className="flex items-center gap-2 sm:gap-space-md shrink-0">
          {/* Mobile hamburger button */}
          <button
            onClick={onToggleMobileSidebar}
            className="md:hidden flex size-9 items-center justify-center rounded-lg text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            aria-label="Mở menu"
          >
            <span aria-hidden="true" className="material-symbols-outlined size-6 overflow-hidden text-[24px]">menu</span>
          </button>

          {/* Logo */}
          <div className="flex items-center gap-space-sm shrink-0 select-none">
            <img src="/hiyoko-logo.png" alt="" width="52" height="52" className="size-12 shrink-0 sm:size-[52px]" />
            <span className="font-headline-sm text-headline-sm text-primary tracking-tight font-bold whitespace-nowrap">
              Hiyoko
            </span>
          </div>
        </div>

        {/* Center: Quick Search Trigger (⌘K) */}
        {onOpenCommandPalette && (
          <div className="hidden md:flex flex-1 max-w-sm mx-4">
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title="Tìm kiếm nhanh bộ thẻ, trang hoặc từ điển (⌘K hoặc Ctrl+K)"
              className="w-full flex items-center justify-between gap-3 px-3.5 py-1.5 rounded-xl bg-surface hover:bg-surface-container-low border border-slate-200/90 hover:border-slate-300 text-slate-500 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-slate-400 shrink-0">
                  search
                </span>
                <span className="text-body-sm truncate">Tìm bộ thẻ, từ điển, lộ trình…</span>
              </span>
              <kbd className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-white text-slate-500 border border-slate-200 shrink-0">
                ⌘K
              </kbd>
            </button>
          </div>
        )}

        {/* Right: Quick Badges + User Profile */}
        <div className="flex items-center gap-1 sm:gap-space-sm shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              aria-label="Tìm kiếm nhanh"
              className="md:hidden flex size-9 items-center justify-center rounded-lg text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">search</span>
            </button>
          )}
          <NotificationBell />
          {/* Streak: tính từ lịch sử ôn/thi, chỉ hiển thị */}
          <div
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container text-on-surface font-label-sm text-label-sm whitespace-nowrap"
            title="Số ngày học liên tiếp"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-tertiary-container text-[16px]">
              local_fire_department
            </span>
            <span className="text-on-surface font-semibold">{metrics.currentStreak} Ngày</span>
          </div>

          <div
            ref={menuRef}
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setUserMenuOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !userMenuOpen) return;
              e.stopPropagation();
              setUserMenuOpen(false);
              accountButtonRef.current?.focus();
            }}
          >
            <button
              ref={accountButtonRef}
              type="button"
              onClick={() => setUserMenuOpen((open) => !open)}
              aria-label={`Tài khoản ${displayName}`}
              aria-expanded={userMenuOpen}
              aria-controls={accountPanelId}
              className="flex min-h-11 min-w-11 items-center justify-center gap-space-xs cursor-pointer select-none p-1 rounded-lg hover:bg-surface-container-low transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="hidden max-w-40 truncate font-label-md text-label-md text-on-surface font-semibold xl:block">
                {displayName}
              </span>
              {showAvatarImg ? (
                <img
                  src={avatarUrl!}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setFailedAvatarUrl(avatarUrl ?? null)}
                  className="w-8 h-8 rounded-full object-cover shadow-sm ring-1 ring-surface-container-high shrink-0"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold shadow-sm ring-1 ring-surface-container-high shrink-0"
                >
                  {initials}
                </span>
              )}
            </button>

            <div
              id={accountPanelId}
              hidden={!userMenuOpen}
              className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-surface-container-lowest rounded-xl shadow-xl border border-surface-container-high p-2 z-50"
            >
              <div className="px-3 py-2 border-b border-surface-container text-xs text-on-surface-variant">
                <div className="font-semibold text-on-surface truncate">{displayName}</div>
                {userEmail && <div className="text-[11px] text-outline break-all">{userEmail}</div>}
                <div className="text-[11px] text-secondary font-medium flex items-center gap-1 mt-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                  <span>Mục tiêu JLPT {currentLevel}</span>
                </div>
              </div>

              <div className="py-1">
                <NavLink
                  to="/profile"
                  onClick={() => {
                    setUserMenuOpen(false);
                    accountButtonRef.current?.focus();
                  }}
                  className="w-full px-3 py-2 rounded-lg text-xs font-label-md text-on-surface hover:bg-surface-container flex items-center gap-2 font-medium"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-secondary">person</span>
                  <span>Trang cá nhân</span>
                </NavLink>
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    accountButtonRef.current?.focus();
                    onOpenEditMetrics();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-label-md text-on-surface hover:bg-surface-container flex items-center gap-2 cursor-pointer font-medium"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-secondary">tune</span>
                  <span>Mục tiêu học tập</span>
                </button>
              </div>

              <div className="pt-1 border-t border-surface-container">
                <button
                  type="button"
                  onClick={() => {
                    setUserMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-xs font-label-md text-error hover:bg-error-container/20 flex items-center gap-2 font-medium cursor-pointer"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">logout</span>
                  <span>Đăng xuất</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
