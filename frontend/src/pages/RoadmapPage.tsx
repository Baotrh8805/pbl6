import React, { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/dialogContext";
import { useAsync } from "@/lib/useAsync";
import { deleteLearningPath, fetchLearningPaths } from "@/services/learningPathService";
import type { LearningPath } from "@/types/api.types";
import { CreateLearningPathModal } from "@/features/roadmap/components/CreateLearningPathModal";
import { LearningPathCard, LearningPathCardSkeleton } from "@/features/roadmap/components/LearningPathCard";
import { CountChip } from "@/features/roadmap/components/CountChip";
import { ProgressBar } from "@/features/roadmap/components/ProgressBar";
import { StatCard } from "@/features/roadmap/components/StatCard";
import { PathStatusChip } from "@/features/roadmap/components/PathStatusChip";
import {
  dateForDay,
  firstSessionLabel,
  formatShortDate,
  pathDayLabel,
  sessionUrl,
  todaySessionSize,
} from "@/features/roadmap/roadmapUtils";
import reviewMascot from "@/assets/celebrations/deck-review.png";
import { NextStepsCard } from "@/features/insights/components/NextStepsCard";
import { WeaknessCard } from "@/features/insights/components/WeaknessCard";

type RoadmapTab = "all" | "active" | "draft" | "completed";

/** Ít lộ trình thì tab trạng thái + ô tìm chỉ thêm rối: đủ nhìn hết trên một màn hình. */
const FILTER_MIN_PATHS = 7;

export const RoadmapPage: React.FC = () => {
  const dialog = useDialog();
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<RoadmapTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const { data, error, loading } = useAsync(fetchLearningPaths, [refreshIndex]);
  const paths = useMemo(() => data ?? [], [data]);
  const now = new Date();

  // ?remedial=1 (mục "Bổ khuyết" của Học gì tiếp, kể cả từ Tổng quan): WeaknessCard mở sẵn modal rồi gỡ tham số.
  const [params, setParams] = useSearchParams();
  const autoOpenRemedial = params.get("remedial") === "1";
  const clearRemedialParam = useCallback(() => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("remedial");
        return next;
      },
      { replace: true }
    );
  }, [setParams]);

  const handleDelete = async (path: LearningPath) => {
    const ok = await dialog.confirm({
      title: "Xoá lộ trình?",
      message: "Kế hoạch học sẽ bị xoá. Bộ thẻ và thư mục đã tạo giữ nguyên.",
      confirmLabel: "Xoá",
      tone: "danger",
      action: () => deleteLearningPath(path.id),
    });
    if (ok) setRefreshIndex((n) => n + 1);
  };

  // Lọc theo tab trạng thái và từ khoá tìm kiếm
  const activeSpotlight = useMemo(
    () => paths.find((p) => p.status === "ACTIVE" && !p.completedAt),
    [paths]
  );

  const counts = useMemo(() => {
    const active = paths.filter((p) => p.status === "ACTIVE" && !p.completedAt).length;
    const draft = paths.filter((p) => p.status === "DRAFT" || p.status === "PROCESSING").length;
    const completed = paths.filter((p) => p.status === "ACTIVE" && !!p.completedAt).length;
    // Cộng dồn "hôm nay" của mọi lộ trình đang chạy (kể cả đã hoàn thành: vẫn có thẻ ôn duy trì).
    const running = paths.filter((p) => p.status === "ACTIVE");
    const due = running.reduce((n, p) => n + (p.today?.dueCount ?? 0), 0);
    const behind = running.reduce((n, p) => n + (p.today?.behindCount ?? 0), 0);
    return { all: paths.length, active, draft, completed, due, behind };
  }, [paths]);

  const filteredPaths = useMemo(() => {
    return paths.filter((p) => {
      // Lọc tab
      if (activeTab === "active" && (p.status !== "ACTIVE" || !!p.completedAt)) return false;
      if (activeTab === "draft" && p.status !== "DRAFT" && p.status !== "PROCESSING") return false;
      if (activeTab === "completed" && (p.status !== "ACTIVE" || !p.completedAt)) return false;

      // Lọc từ khoá
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = p.title.toLowerCase().includes(q);
        const matchSource = (p.sourceName ?? "").toLowerCase().includes(q);
        if (!matchTitle && !matchSource) return false;
      }
      return true;
    });
  }, [paths, activeTab, searchQuery]);
  const showFilters = paths.length >= FILTER_MIN_PATHS;
  const gridPaths =
    activeTab === "all" && !searchQuery.trim() && activeSpotlight
      ? filteredPaths.filter((p) => p.id !== activeSpotlight.id)
      : filteredPaths;

  const tabs: { id: RoadmapTab; label: string; count: number }[] = [
    { id: "all", label: "Tất cả", count: counts.all },
    { id: "active", label: "Đang học", count: counts.active },
    { id: "draft", label: "Bản nháp", count: counts.draft },
    { id: "completed", label: "Đã xong", count: counts.completed },
  ];

  const spotlightDue = activeSpotlight?.today?.dueCount ?? 0;

  return (
    <section className="flex flex-col gap-space-lg pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl md:text-3xl font-bold text-on-surface tracking-tight">Lộ trình học tập</h1>
        <Button variant="primary" size="md" onClick={() => setCreateOpen(true)} className="shadow-xs cursor-pointer">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">add</span>
          Tạo lộ trình
        </Button>
      </div>

      {activeSpotlight && <ActivePathSpotlight path={activeSpotlight} />}

      {!loading && paths.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-md">
          <StatCard icon="alt_route" tone="bg-blue-50 text-blue-700" value={counts.active} label="Lộ trình đang học" />
          <StatCard icon="autorenew" tone="bg-emerald-50 text-emerald-700" value={counts.due} label="Thẻ ôn đến hạn hôm nay" />
          <StatCard icon="pending_actions" tone="bg-rose-50 text-rose-700" value={counts.behind} label="Thẻ học bù" />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-space-lg items-start">
        <div className="flex flex-col gap-space-md min-w-0">
          {/* Chỉ có lộ trình đang học (đã ở khối trên) thì bỏ tiêu đề, khỏi hiện mục rỗng */}
          {!(gridPaths.length === 0 && activeSpotlight && filteredPaths.length > 0) && (
            <h2 className="text-base font-bold text-on-surface flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">route</span>
              {activeSpotlight && activeTab === "all" && !searchQuery.trim() ? "Lộ trình khác" : "Lộ trình của bạn"}
            </h2>
          )}
          {/* Tab trạng thái + tìm kiếm: chỉ khi đủ nhiều lộ trình */}
          {showFilters && <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-2 sm:p-2.5 bg-surface-container-lowest rounded-2xl border border-surface-container-high shadow-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                    activeTab === tab.id
                      ? "bg-primary text-on-primary shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[11px] px-1.5 py-0.2 rounded-full ${
                      activeTab === tab.id ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
            <div className="relative min-w-[200px] sm:w-64">
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm lộ trình..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200/80 rounded-xl focus:outline-none focus:border-blue-500 focus:bg-white focus:ring-1 focus:ring-blue-500 text-slate-900 placeholder:text-slate-400"
              />
            </div>
          </div>}

          {error && (
            <p role="alert" className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
              {error}{" "}
              <button type="button" onClick={() => setRefreshIndex((n) => n + 1)} className="underline font-semibold cursor-pointer">
                Thử lại
              </button>
            </p>
          )}

          {loading ? (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Đang tải danh sách lộ trình">
              {Array.from({ length: 6 }).map((_, i) => (
                <LearningPathCardSkeleton key={`skeleton-${i}`} />
              ))}
            </ul>
          ) : gridPaths.length === 0 && activeSpotlight && filteredPaths.length > 0 ? null : gridPaths.length === 0 ? (
            <div className="p-10 text-center rounded-2xl bg-white border border-dashed border-slate-200/90 shadow-xs flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-50 flex items-center justify-center text-slate-400">
                <span aria-hidden="true" className="material-symbols-outlined text-[28px]">alt_route</span>
              </div>
              <p className="text-sm font-medium text-slate-600">
                {paths.length === 0 ? "Bạn chưa có lộ trình học tập nào." : "Không có lộ trình nào phù hợp với bộ lọc."}
              </p>
              {paths.length === 0 && (
                <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)} className="cursor-pointer">
                  Tạo lộ trình đầu tiên
                </Button>
              )}
            </div>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {gridPaths.map((p) => (
                <LearningPathCard key={p.id} path={p} now={now} onDelete={handleDelete} />
              ))}
            </ul>
          )}

        </div>

        {/* Cột phụ: việc nên làm ngoài lộ trình (điểm yếu, gợi ý) */}
        <div className="flex flex-col gap-space-lg min-w-0">
          <WeaknessCard autoOpenRemedial={autoOpenRemedial} onAutoOpenHandled={clearRemedialParam} />
          {activeSpotlight && spotlightDue > 0 && (
            <Link
              to={sessionUrl(activeSpotlight.id, "due")}
              className="group flex items-center gap-4 p-4 rounded-2xl bg-[#eef1fb] border border-surface-container-high hover:border-primary/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <img src={reviewMascot} alt="" className="w-24 h-24 shrink-0 object-contain" />
              <span className="min-w-0">
                <span className="block text-base font-bold text-on-surface group-hover:underline">Ôn tập ngay hôm nay!</span>
                <span className="block mt-1 text-sm text-on-surface-variant">
                  {spotlightDue} thẻ đến hạn trong lộ trình đang học.
                </span>
              </span>
            </Link>
          )}
          <NextStepsCard />
        </div>
      </div>

      <CreateLearningPathModal isOpen={createOpen} onClose={() => setCreateOpen(false)} />
    </section>
  );
};

/** Lộ trình đang học: vị trí hôm nay + một nút đúng việc cần làm (vào thẳng phiên học khi có thẻ). */
const ActivePathSpotlight: React.FC<{ path: LearningPath }> = ({ path }) => {
  const today = path.today ?? null;
  const state = today?.state ?? "during";
  const counts = { newCount: today?.newCount ?? 0, dueCount: today?.dueCount ?? 0, behindCount: today?.behindCount ?? 0 };
  const size = todaySessionSize(counts, path.dailyCap ?? 0, state);
  const position =
    state === "before"
      ? `Buổi đầu tiên: ${firstSessionLabel(path.startDate, path.studyDays)}`
      : pathDayLabel(state, Math.min(Math.max(today?.dayIndex ?? 1, 1), path.totalDays), path.totalDays);
  const detailHref = `/roadmap/${encodeURIComponent(path.id)}`;
  const cta = "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

  const completion = path.completion ?? null;
  const endDate = dateForDay(path.startDate, Math.max(path.totalDays, 1), path.studyDays);

  return (
    <div className="rounded-3xl bg-surface-container-lowest border border-surface-container-high shadow-sm">
      <div className="flex-1 min-w-0 p-5 sm:p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <PathStatusChip status={path.status} />
          <span className="text-sm text-on-surface-variant">{position}</span>
        </div>
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0 flex flex-col gap-1.5">
            <Link to={detailHref} className="text-2xl leading-tight font-bold text-on-surface hover:text-primary line-clamp-2 break-words">
              {path.title}
            </Link>
            <p className="text-sm text-on-surface-variant inline-flex items-center gap-1.5 tabular-nums">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">calendar_month</span>
              {formatShortDate(path.startDate, true)} – {formatShortDate(endDate, true)}
            </p>
          </div>
          <div className="shrink-0">
            {size > 0 ? (
              <Link to={sessionUrl(path.id, "today")} className={`${cta} w-full lg:w-auto`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">play_arrow</span>
                Học hôm nay ({size} thẻ)
              </Link>
            ) : (
              <Link to={detailHref} className={`${cta} w-full lg:w-auto`}>
                {state === "before" ? "Xem buổi đầu tiên" : "Xem lộ trình"}
              </Link>
            )}
          </div>
        </div>
        {completion && completion.total > 0 && (
          <div className="flex items-center gap-3">
            <ProgressBar pct={completion.learnedPct} label={`Đã học ${completion.learned}/${completion.total} thẻ`} tone="primary" className="flex-1" />
            <span className="text-sm text-on-surface-variant tabular-nums shrink-0">
              <strong className="text-on-surface">{completion.learned}</strong> / {completion.total} thẻ
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-primary text-sm font-semibold tabular-nums shrink-0">
              {completion.learnedPct}%
            </span>
          </div>
        )}
        {size > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {counts.dueCount > 0 && <CountChip kind="due" count={counts.dueCount} />}
            {counts.newCount > 0 && <CountChip kind="new" count={counts.newCount} />}
            {counts.behindCount > 0 && <CountChip kind="behind" count={counts.behindCount} />}
          </div>
        )}
      </div>
    </div>
  );
};

export default RoadmapPage;
