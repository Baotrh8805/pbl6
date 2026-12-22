import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { useAsync } from "@/lib/useAsync";
import { calcLearningStats, EMPTY_STATS } from "@/lib/learningStats";
import { fetchDecks } from "@/services/deckService";
import { fetchAnnouncement } from "@/services/adminService";
import { DATA_CHANGED_EVENT } from "@/services/apiClient";
import { fetchQuizResultCount, fetchQuizResults, fetchReviews } from "@/services/studyService";
import { fetchReviewActivity } from "@/services/activityService";
import type { LearningSettings, UserMetrics } from "@/features/dashboard/types/dashboard.types";
import {
    getTargetWordsByLevel,
    loadLearningSettings,
    saveLearningSettings,
} from "@/features/dashboard/lib/dashboardUtils";
import { DashboardHeader } from "@/features/dashboard/components/DashboardHeader";
import { DashboardSidebar } from "@/features/dashboard/components/DashboardSidebar";
import { LearnerCommandPalette } from "@/features/dashboard/components/LearnerCommandPalette";
import { LearningSettingsModal } from "@/features/dashboard/components/modals/LearningSettingsModal";
import type { ShellContext } from "./shellContext";

const SIDEBAR_COLLAPSED_KEY = "hiyoko_user_sidebar_collapsed";
const SIDEBAR_WIDTH_KEY = "hiyoko_user_sidebar_width";
const SIDEBAR_DEFAULT_WIDTH = 256;
const SIDEBAR_MIN_WIDTH = 200;
const SIDEBAR_MAX_WIDTH = 360;
const SIDEBAR_COLLAPSED_WIDTH = 68;

const readStoredBool = (key: string): boolean => {
    try {
        return localStorage.getItem(key) === "1";
    } catch {
        return false;
    }
};

const readStoredWidth = (key: string): number => {
    try {
        const raw = Number(localStorage.getItem(key));
        if (Number.isFinite(raw) && raw >= SIDEBAR_MIN_WIDTH && raw <= SIDEBAR_MAX_WIDTH) return raw;
    } catch {
        /* ignore storage errors */
    }
    return SIDEBAR_DEFAULT_WIDTH;
};

const loadStatsSource = async () => {
    const [decks, reviews, quizResults, quizCount, activity] = await Promise.all([
        fetchDecks(),
        fetchReviews(),
        fetchQuizResults(),
        fetchQuizResultCount(),
        // A5: nhật ký học theo ngày (streak thật, thẻ đến hạn / thẻ mới). Không bắt buộc: backend chưa có endpoint
        // (404/405) hay lỗi bất kỳ thì dashboard vẫn chạy với số suy luận từ lịch ôn như trước.
        fetchReviewActivity().catch(() => null),
    ]);
    return { decks, reviews, quizResults, quizCount, activity };
};

export const AppLayout: React.FC = () => {
    const { userEmail, userProfile, updateJlptLevel, logout } = useAuth();
    const currentLevel = userProfile?.jlptLevel || "N5";
    const displayName =
        userProfile?.fullName || (userEmail ? userEmail.split("@")[0] : "Học viên");

    // Mục tiêu người dùng đặt theo từng tài khoản: đổi email thì đọc lại (so khóa trong render, không cần effect).
    const [settingsState, setSettingsState] = useState(() => ({
        email: userEmail,
        settings: loadLearningSettings(userEmail),
    }));
    if (settingsState.email !== userEmail) {
        setSettingsState({ email: userEmail, settings: loadLearningSettings(userEmail) });
    }
    const settings = settingsState.settings;

    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => readStoredBool(SIDEBAR_COLLAPSED_KEY));
    const [sidebarWidth, setSidebarWidth] = useState<number>(() => readStoredWidth(SIDEBAR_WIDTH_KEY));
    const [isResizing, setIsResizing] = useState(false);
    const resizeRef = useRef<{ startX: number; startWidth: number } | null>(null);
    const [editMetricsOpen, setEditMetricsOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [statsVersion, setStatsVersion] = useState(0);

    // Lắng nghe phím tắt ⌘K / Ctrl+K để bật/tắt tìm kiếm nhanh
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

    const toggleSidebarCollapse = useCallback(() => {
        setSidebarCollapsed((prev) => {
            const next = !prev;
            try {
                localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
            } catch {
                /* ignore storage errors */
            }
            return next;
        });
    }, []);

    const resetSidebarWidth = useCallback(() => {
        setSidebarWidth(SIDEBAR_DEFAULT_WIDTH);
        try {
            localStorage.setItem(SIDEBAR_WIDTH_KEY, String(SIDEBAR_DEFAULT_WIDTH));
        } catch {
            /* ignore storage errors */
        }
    }, []);

    const handleStartResize = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            e.preventDefault();
            resizeRef.current = { startX: e.clientX, startWidth: sidebarWidth };
            setIsResizing(true);
        },
        [sidebarWidth]
    );

    useEffect(() => {
        if (!isResizing) return;
        const onMove = (e: PointerEvent) => {
            if (!resizeRef.current) return;
            const delta = e.clientX - resizeRef.current.startX;
            const clamped = Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, resizeRef.current.startWidth + delta));
            setSidebarWidth(clamped);
        };
        const onUp = () => {
            setIsResizing(false);
            resizeRef.current = null;
            setSidebarWidth((w) => {
                try {
                    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(w));
                } catch {
                    /* ignore storage errors */
                }
                return w;
            });
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        return () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
        };
    }, [isResizing]);

    // Thông báo toàn hệ thống (Admin Panel > Cấu hình): tải một lần, nút × chỉ ẩn trong phiên này.
    const announcement = useAsync(fetchAnnouncement, []);
    const [announcementHidden, setAnnouncementHidden] = useState(false);
    const announcementText = announcement.data?.trim() ?? "";

    // Layout sống suốt các trang con; Study/Quiz nằm ngoài layout nên quay lại là remount -> số liệu mới.
    const fresh = useAsync(loadStatsSource, [statsVersion]);

    // Mọi thao tác ghi thành công (tạo/sửa/xoá/lưu bản sao...) -> tải lại số liệu. Gộp các request liên tiếp
    // (vd. thêm nhiều bộ thẻ vào thư mục) thành một lần tải.
    useEffect(() => {
        let timer: number | undefined;
        const onChanged = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => setStatsVersion((v) => v + 1), 300);
        };
        window.addEventListener(DATA_CHANGED_EVENT, onChanged);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
        };
    }, []);

    // Đang tải lại: giữ số liệu cũ trên màn hình thay vì nháy về trạng thái "đang tải"
    const [lastData, setLastData] = useState(fresh.data);
    if (fresh.data && fresh.data !== lastData) setLastData(fresh.data);
    const stats = {
        data: fresh.data ?? lastData,
        loading: fresh.loading && !lastData,
        error: fresh.error,
    };

    const metrics: UserMetrics = useMemo(() => {
        const base = stats.data
            ? calcLearningStats(stats.data.decks, stats.data.reviews, stats.data.quizResults, new Date(), stats.data.activity)
            : EMPTY_STATS;
        return {
            ...base,
            // /quiz-results chỉ trả 10 bài gần nhất; tổng số lấy từ endpoint đếm riêng.
            quizCount: stats.data?.quizCount ?? base.quizCount,
            totalTargetWords: settings.targetWords ?? getTargetWordsByLevel(currentLevel),
            dailyGoalWords: settings.dailyGoalWords,
        };
    }, [stats.data, settings, currentLevel]);

    const handleSaveSettings = async (next: LearningSettings, newLevel: string) => {
        if (newLevel !== currentLevel) await updateJlptLevel(newLevel);
        setSettingsState({ email: userEmail, settings: next });
        saveLearningSettings(userEmail, next);
    };

    const context: ShellContext = {
        metrics,
        decks: stats.data?.decks ?? [],
        reviews: stats.data?.reviews ?? {},
        quizResults: stats.data?.quizResults ?? [],
        activity: stats.data?.activity ?? null,
        statsLoading: stats.loading,
        statsError: stats.error,
        reloadStats: () => setStatsVersion((v) => v + 1),
        displayName,
        currentLevel,
        openEditMetrics: () => setEditMetricsOpen(true),
        settings,
        saveSettings: handleSaveSettings,
    };

    return (
        <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen">
            <DashboardHeader
                displayName={displayName}
                userEmail={userEmail}
                avatarUrl={userProfile?.avatarUrl}
                currentLevel={currentLevel}
                metrics={metrics}
                onOpenEditMetrics={() => setEditMetricsOpen(true)}
                onOpenCommandPalette={() => setPaletteOpen(true)}
                onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
                onLogout={logout}
            />

            <DashboardSidebar
                mobileOpen={mobileSidebarOpen}
                onCloseMobile={() => setMobileSidebarOpen(false)}
                metrics={metrics}
                collapsed={sidebarCollapsed}
                onToggleCollapse={toggleSidebarCollapse}
                width={sidebarWidth}
                isResizing={isResizing}
                onStartResize={handleStartResize}
                onResetWidth={resetSidebarWidth}
            />

            <div
                style={{ "--sidebar-w": `${sidebarCollapsed ? SIDEBAR_COLLAPSED_WIDTH : sidebarWidth}px` } as React.CSSProperties}
                className={`pt-16 lg:pl-[var(--sidebar-w)] ${isResizing ? "transition-none" : "transition-[padding] duration-200"}`}
            >
                <main className="w-full px-gutter-mobile sm:px-gutter pt-4 pb-margin md:pt-6">
                    {announcementText && !announcementHidden && (
                        <div
                            role="status"
                            className="mb-space-md flex items-start gap-2 rounded-xl border border-primary-fixed-dim bg-primary-fixed px-3 py-2 text-body-sm text-on-primary-fixed"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">info</span>
                            <span className="flex-1 whitespace-pre-line">{announcementText}</span>
                            <button
                                type="button"
                                onClick={() => setAnnouncementHidden(true)}
                                className="p-0.5 rounded hover:bg-primary-fixed-dim cursor-pointer"
                                aria-label="Ẩn thông báo"
                            >
                                <span aria-hidden="true" className="material-symbols-outlined text-[18px]">close</span>
                            </button>
                        </div>
                    )}
                    <Outlet context={context} />
                </main>
            </div>

            <LearningSettingsModal
                isOpen={editMetricsOpen}
                onClose={() => setEditMetricsOpen(false)}
                settings={settings}
                currentLevel={currentLevel}
                onSave={handleSaveSettings}
            />

            <LearnerCommandPalette
                open={paletteOpen}
                onClose={() => setPaletteOpen(false)}
                decks={stats.data?.decks ?? []}
            />
        </div>
    );
};

export default AppLayout;
