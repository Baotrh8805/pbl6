import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { useAsync } from "@/lib/useAsync";
import { STAFF_ACCOUNT_PATH, type Role } from "@/lib/roles";
import { DATA_CHANGED_EVENT } from "@/services/apiClient";
import { clearAdminStatsCache, fetchAdminQueueCounts } from "@/services/adminService";
import { fetchFlaggedQuestionCount } from "@/services/adminQuestionService";
import { RoleStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { AdminErrorBoundary } from "@/features/admin/components/AdminErrorBoundary";
import { AdminCommandPalette } from "@/features/admin/components/AdminCommandPalette";
import type { AdminOutletContext, QueueCounts, QueueKey } from "@/features/admin/useAdminQueues";

interface NavItem {
  to: string;
  icon: string;
  label: string;
  end?: boolean;
  /** Hàng đợi hiện badge số việc chờ; badgeLabel đọc cho trình đọc màn hình ("{n} …"). */
  badge?: QueueKey;
  badgeLabel?: string;
}

interface NavGroup {
  name: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    name: "Vận hành",
    items: [
      { to: "/admin", icon: "monitoring", label: "Tổng quan hệ thống", end: true },
      { to: "/admin/users", icon: "group", label: "Người dùng" },
      { to: "/admin/decks", icon: "style", label: "Nội dung" },
      { to: "/admin/reports", icon: "flag", label: "Báo cáo", badge: "openReports", badgeLabel: "báo cáo đang mở" },
      { to: "/admin/questions", icon: "quiz", label: "Ngân hàng câu hỏi", badge: "openQuestionFlags", badgeLabel: "câu hỏi bị báo lỗi" },
      { to: "/admin/dictionary", icon: "menu_book", label: "Từ điển", badge: "openDictReports", badgeLabel: "báo cáo từ điển đang mở" },
      { to: "/admin/moderation", icon: "shield", label: "Kiểm duyệt AI", badge: "openModeration", badgeLabel: "bình luận AI gắn cờ / chặn chờ xem" },
      { to: "/admin/appeals", icon: "gavel", label: "Khiếu nại", badge: "openAppeals", badgeLabel: "khiếu nại đang mở" },
    ],
  },
  {
    name: "Hệ thống",
    items: [
      { to: "/admin/audit", icon: "history", label: "Nhật ký" },
      { to: "/admin/settings", icon: "settings", label: "Cấu hình" },
      { to: STAFF_ACCOUNT_PATH, icon: "manage_accounts", label: "Hồ sơ của tôi" },
    ],
  },
];

/**
 * Số việc chờ cho badge, gom vào một lần gọi /admin/stats (thay cho fetchReports riêng như trước). Backend đợt 2 làm song
 * song: stats cũ chưa có openQuestionFlags -> đếm qua danh sách câu hỏi bị báo lỗi; vẫn null (endpoint chưa có) thì ẩn badge.
 */
const loadQueueCounts = async (): Promise<QueueCounts> => {
  const counts = await fetchAdminQueueCounts();
  if (counts.openQuestionFlags !== null) return counts;
  return { ...counts, openQuestionFlags: await fetchFlaggedQuestionCount() };
};

export const AdminLayout: React.FC = () => {
  const { userEmail, userProfile, logout } = useAuth();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem("admin.sidebar") === "collapsed";
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("admin.sidebar", next ? "collapsed" : "expanded");
      } catch {
        // Bỏ qua
      }
      return next;
    });
  };

  const [version, setVersion] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Lắng nghe phím tắt toàn cục ⌘K / Ctrl+K để bật/tắt Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // reload (không phải deps): tải lại ngầm, badge giữ số cũ thay vì chớp tắt mỗi lần dữ liệu đổi
  const queues = useAsync(loadQueueCounts, [], version);
  // Số việc chờ đọc từ /admin/stats (cache 45 giây): dữ liệu vừa đổi thì bỏ cache, không thì badge cũ tới 45 giây
  const reloadQueues = useCallback(() => {
    clearAdminStatsCache();
    setVersion((v) => v + 1);
  }, []);
  // Trang kiểm duyệt đọc số này cho tab (useAdminQueues) thay vì tự gọi lại /admin/stats lần nữa.
  const outletContext = useMemo<AdminOutletContext>(
    () => ({ queues: queues.data ?? null, reloadQueues }),
    [queues.data, reloadQueues]
  );

  useEffect(() => {
    let timer: number | undefined;
    const onChanged = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reloadQueues, 300);
    };
    window.addEventListener(DATA_CHANGED_EVENT, onChanged);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
    };
  }, [reloadQueues]);

  // null (trường chưa có) và 0 đều không hiện badge
  const badgeCount = (key: QueueKey | undefined): number => (key ? queues.data?.[key] ?? 0 : 0);
  // Thu gọn: aria-label của link thay cả nội dung, nên số việc chờ phải nằm trong nhãn (dot không đọc được)
  const navTitle = (item: NavItem): string => {
    const n = badgeCount(item.badge);
    return n > 0 ? `${item.label} (${n} ${item.badgeLabel ?? "việc chờ"})` : item.label;
  };
  const role = userProfile?.role as Role | undefined;

  return (
    <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen">
      <header className="fixed top-0 left-0 right-0 z-50 h-16 bg-surface-container-lowest/90 backdrop-blur-xl border-b border-surface-container-high/40 shadow-admin-header">
        <div className="h-full px-gutter flex items-center justify-between gap-space-md">
          {/* shrink-0: chỗ thiếu thì email bên phải co lại (truncate), không để tên app tràn đè lên badge vai trò. */}
          <div className="flex items-center gap-space-sm shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-surface-container-high"
              aria-label={mobileOpen ? "Đóng menu" : "Mở menu"}
              aria-expanded={mobileOpen}
              aria-controls="admin-sidebar"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[24px]">menu</span>
            </button>
            <img src="/hiyoko-logo.png" alt="" width="52" height="52" className="size-12 shrink-0 sm:size-[52px]" />
            <span className="sr-only min-[480px]:not-sr-only font-headline-sm text-headline-sm text-primary font-bold whitespace-nowrap">
              Hiyoko
            </span>
            <span className="hidden sm:inline text-label-sm px-2 py-0.5 rounded-full bg-primary-container text-on-primary font-semibold">
              Quản trị
            </span>
          </div>

          {/* Quick Search trigger (Command Palette ⌘K) & System Status */}
          <div className="hidden lg:flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 bg-surface-container-low hover:bg-surface-container px-3 py-1.5 rounded-xl border border-surface-container-high/60 text-body-sm text-outline hover:text-on-surface transition-colors cursor-pointer group whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
              title="Tìm kiếm nhanh hoặc nhảy trang (⌘K hoặc Ctrl+K)"
              aria-label="Mở Command Palette tìm kiếm nhanh"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-outline group-hover:text-primary transition-colors">
                search
              </span>
              <span className="text-body-sm">Tìm kiếm…</span>
              <kbd className="text-[10px] font-mono bg-surface-container-lowest px-1.5 py-0.5 rounded border border-surface-container-high text-outline font-semibold group-hover:border-primary/40 group-hover:text-primary transition-colors">
                ⌘K
              </kbd>
            </button>
            <div className="flex items-center gap-1.5 text-label-sm text-outline px-2.5 py-1 rounded-full bg-surface-container-low border border-surface-container-high/60">
              <span className="inline-block w-2 h-2 rounded-full bg-secondary" aria-hidden="true" />
              <span>Hệ thống trực tuyến</span>
            </div>
          </div>

          <div className="flex items-center gap-space-sm min-w-0">
            <Link
              to={STAFF_ACCOUNT_PATH}
              className="hidden sm:block text-body-sm text-on-surface-variant hover:text-primary hover:underline truncate max-w-[200px]"
              title={`${userEmail ?? ""} · Hồ sơ của tôi (đổi mật khẩu)`}
            >
              {userEmail}
            </Link>
            {role && <RoleStatusBadge role={role} />}
            <button
              type="button"
              onClick={logout}
              className="text-body-sm font-semibold text-on-surface-variant hover:text-error px-2 py-1 rounded-lg hover:bg-surface-container cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error active:bg-surface-container-high"
            >
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <div aria-hidden="true" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-inverse-surface/40 lg:hidden" />
      )}

      {/* Sidebar: w-64 mặc định, w-16 khi thu gọn trên desktop */}
      <aside
        id="admin-sidebar"
        className={`fixed left-0 top-16 bottom-0 z-40 bg-surface-container-lowest/95 backdrop-blur-md border-r border-surface-container-high/40 flex flex-col justify-between ${
          isCollapsed ? "lg:w-16 p-2" : "lg:w-64 p-3.5"
        } ${mobileOpen ? "w-64 p-3.5 translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
      >
        <nav className="space-y-4 overflow-y-auto" aria-label="Quản trị">
          {NAV_GROUPS.map((group, groupIdx) => (
            <div key={group.name} className="space-y-1">
              {!isCollapsed ? (
                <div className="text-xs font-semibold text-outline px-3 py-1 flex items-center justify-between">
                  <span>{group.name}</span>
                  {groupIdx === 0 && (
                    <button
                      type="button"
                      onClick={toggleCollapsed}
                      title="Thu gọn thanh bên"
                      aria-label="Thu gọn thanh bên"
                      className="hidden lg:inline-flex items-center justify-center p-1 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-surface-container-high"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                        menu_open
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                groupIdx === 0 && (
                  <div className="hidden lg:flex justify-center pb-1 mb-1 border-b border-surface-container-high/40">
                    <button
                      type="button"
                      onClick={toggleCollapsed}
                      title="Mở rộng thanh bên"
                      aria-label="Mở rộng thanh bên"
                      className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-surface-container-high"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                        menu
                      </span>
                    </button>
                  </div>
                )
              )}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={isCollapsed ? navTitle(item) : undefined}
                  aria-label={isCollapsed ? navTitle(item) : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `relative flex items-center ${
                      isCollapsed ? "justify-center px-2" : "justify-between px-3"
                    } py-2 rounded-lg text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:bg-surface-container-high ${
                      isActive
                        ? "bg-primary-container text-on-primary shadow-sm font-semibold before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:bg-secondary before:rounded-r"
                        : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                    }`
                  }
                >
                  {({ isActive }) => {
                    const count = badgeCount(item.badge);
                    const countLabel = `${count} ${item.badgeLabel ?? "việc chờ"}`;
                    return (
                      <>
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            aria-hidden="true"
                            className={`material-symbols-outlined text-[20px] shrink-0 ${
                              isActive ? "text-white" : "text-outline"
                            }`}
                          >
                            {item.icon}
                          </span>
                          {!isCollapsed && <span className="truncate">{item.label}</span>}
                        </span>

                        {/* Badge hàng đợi (báo cáo, mẹo nhớ, câu hỏi, khiếu nại): pill khi mở rộng, dot nhỏ góc icon khi thu gọn */}
                        {count > 0 && (
                          isCollapsed ? (
                            <span
                              className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-error ring-2 ring-surface-container-lowest"
                              aria-label={countLabel}
                            />
                          ) : (
                            <span
                              className="shrink-0 text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-error text-white"
                              aria-label={countLabel}
                            >
                              {count > 99 ? "99+" : count}
                            </span>
                          )
                        )}
                      </>
                    );
                  }}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main content padding đồng bộ với trạng thái thu gọn */}
      <div className={`pt-16 ${isCollapsed ? "lg:pl-16" : "lg:pl-64"}`}>
        <main className="w-full px-gutter-mobile sm:px-gutter pt-4 pb-margin md:pt-6">
          {/* key: chuyển trang thì ranh giới lỗi dựng lại, trang lỗi trước không chặn trang sau. */}
          <AdminErrorBoundary key={pathname}>
            <Outlet context={outletContext} />
          </AdminErrorBoundary>
        </main>
      </div>
      {/* Command Palette Modal (⌘K / Ctrl+K) */}
      <AdminCommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
};

export default AdminLayout;
