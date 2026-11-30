import React, { useState, useRef, useEffect, useMemo } from "react";
import gsap from "gsap";
import { useGsap } from "@/features/admin/useGsap";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { clearAdminStatsCache, fetchAdminHealth, fetchAdminStats } from "@/services/adminService";
import { extractErrorMessage } from "@/services/apiClient";
import type { AdminStats } from "@/types/api.types";
import { StatCard } from "@/features/admin/components/StatCard";
import { formatShort, periodDelta } from "@/features/admin/adminUtils";
import {
  aiEngineRows,
  engineHealthList,
  enrichSummary,
  ocrChartRows,
  queueCounts,
} from "@/features/admin/moderationUtils";
import { AdminTrendChart } from "@/features/admin/components/AdminTrendChart";
import { AdminOcrChart } from "@/features/admin/components/AdminOcrChart";
import { AdminAiPerformance } from "@/features/admin/components/AdminAiPerformance";
import { AdminBreakdown } from "@/features/admin/components/AdminBreakdown";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";

const Dot: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <span className="inline-flex items-center gap-1 text-body-sm">
    <span aria-hidden="true" className={`inline-block w-2 h-2 rounded-full ${ok ? "bg-secondary" : "bg-error"}`} />
    {label} {ok ? "ok" : "down"}
  </span>
);

/** Thẻ hàng đợi kiểm duyệt: số > 0 tô cảnh báo, chân thẻ là link tới trang xử lý. */
const QueueCard: React.FC<{ label: string; value: number; icon: string; to: string; linkText: string }> = ({
  label,
  value,
  icon,
  to,
  linkText,
}) => (
  <StatCard
    label={label}
    value={value}
    icon={icon}
    tone={value > 0 ? "warn" : "default"}
    sub={
      <Link to={to} className="underline font-semibold">
        {linkText}
      </Link>
    }
  />
);

export const AdminDashboardPage: React.FC = () => {
  const [days, setDays] = useState(30);
  const [refresh, setRefresh] = useState(0);
  const [s, setS] = useState<AdminStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [loadedRefresh, setLoadedRefresh] = useState<number | null>(null);
  const initialLoading = s === null && loadedRefresh === null && statsError === null;

  const health = useAsync(() => fetchAdminHealth(refresh > 0), [refresh]);

  useEffect(() => {
    let active = true;
    const isForce = refresh > 0;
    // Tải đủ 90 ngày (mức tối đa backend hỗ trợ) để phân đoạn chuỗi thời gian cục bộ tức thì (0ms)
    fetchAdminStats(90, isForce)
      .then((data) => {
        if (!active) return;
        setS(data);
        setStatsError(null);
        setLoadedRefresh(refresh);
      })
      .catch((err) => {
        if (!active) return;
        setStatsError(extractErrorMessage(err));
        setLoadedRefresh(refresh);
      });

    return () => {
      active = false;
    };
  }, [refresh]);

  const handleReload = () => {
    clearAdminStatsCache();
    setStatsError(null);
    setRefresh((n) => n + 1);
  };

  // Cắt chuỗi thời gian tức thì theo mốc ngày đã chọn từ tập 90 ngày đã tải
  const series = s?.series;
  const displayedSeries = useMemo(() => {
    if (!series) return [];
    return series.slice(-days);
  }, [series, days]);

  const ocrSeries = s?.ocrSeries;
  const ocrRows = useMemo(() => {
    const allRows = ocrChartRows(ocrSeries);
    return allRows.slice(-days);
  }, [ocrSeries, days]);

  const userDelta = s && days >= 14 ? periodDelta(displayedSeries, "newUsers") : null;
  const extDelta = s && days >= 14 ? periodDelta(displayedSeries, "extractions") : null;

  // Hợp đồng đợt 2 (§4, §6, §1.3, §8): mọi trường mới đều tuỳ chọn — backend cũ thiếu thì phần tương ứng tự ẩn.
  const queues = queueCounts(s);
  const hasQueues = queues.openDictReports !== null || queues.openAppeals !== null || queues.openQuestionFlags !== null;
  const engineRows = aiEngineRows(s?.ai?.engines);
  const enrich = enrichSummary(s?.ai?.enrich);
  // Cờ thành phần có thể nằm ở /admin/health hoặc trong stats.health (hợp đồng §8 ghi "health.engines").
  const engineFlags = engineHealthList(health.data?.engines ?? s?.health?.engines);
  const showAi = engineRows.length > 0 || enrich !== null || engineFlags.length > 0;
  const enginesDown = engineFlags.filter((e) => !e.ok).length;
  const cardsContainerRef = useRef<HTMLDivElement>(null);
  const hasAnimatedRef = useRef(false);
  const totalPending =
    (s?.openReports || 0) +
    (s?.openModeration || 0) +
    (queues.openDictReports || 0) +
    (queues.openAppeals || 0) +
    (queues.openQuestionFlags || 0);

  // GSAP animation: Chỉ chạy 1 lần khi dữ liệu lần đầu xuất hiện, không nhấp nháy khi đổi dải ngày
  useGsap(
    cardsContainerRef,
    () => {
      if (!s || hasAnimatedRef.current) return;
      hasAnimatedRef.current = true;
      gsap.from(".admin-stat-card-item", {
        opacity: 0,
        y: 12,
        duration: 0.45,
        stagger: 0.05,
        ease: "power2.out",
        clearProps: "all",
      });
    },
    [s?.users.total],
  );

  return (
    <section className="flex flex-col gap-space-lg pb-space-xl">
      <AdminPageHeader
        title="Tổng quan hệ thống"
        description="Số liệu tính trực tiếp từ cơ sở dữ liệu."
        actions={
          <>
            {health.data && (
              <>
                <Dot ok={health.data.db === "ok"} label="DB" />
                <Dot ok={health.data.aiService === "ok"} label="AI" />
                {health.data.mail && <Dot ok={health.data.mail === "ok"} label={health.data.mail === "ok" ? "Email" : "Email (chưa cấu hình SMTP)"} />}
                {engineFlags.length > 0 && (
                  <a
                    href="#admin-ai-perf-title"
                    className={`inline-flex items-center gap-1 text-body-sm hover:underline ${enginesDown > 0 ? "text-error font-semibold" : ""}`}
                  >
                    <span aria-hidden="true" className={`inline-block w-2 h-2 rounded-full ${enginesDown > 0 ? "bg-error" : "bg-secondary"}`} />
                    Thành phần AI {engineFlags.length - enginesDown}/{engineFlags.length}
                  </a>
                )}
                {health.data.backup !== "unmonitored" && (
                  <span
                    className={`inline-flex items-center gap-1 text-body-sm ${health.data.backup === "ok" ? "" : "text-error font-semibold"}`}
                    title={health.data.lastBackupAt ? `Sao lưu gần nhất ${formatShort(health.data.lastBackupAt)}` : "Chưa có bản sao lưu nào"}
                  >
                    <span aria-hidden="true" className={`inline-block w-2 h-2 rounded-full ${health.data.backup === "ok" ? "bg-secondary" : "bg-error"}`} />
                    Sao lưu {health.data.backup === "ok" ? "ok" : health.data.backup === "stale" ? "quá 48 giờ" : "chưa có"}
                  </span>
                )}
                <span className="text-label-sm text-outline">v{health.data.version}</span>
              </>
            )}
            <Button variant="outline" size="sm" onClick={handleReload} isLoading={initialLoading}>
              Tải lại
            </Button>
          </>
        }
      />

      {statsError && (
        <p role="alert" className="p-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm">
          {statsError}
        </p>
      )}

      {/* Skeleton loading mượt mà khi tải trang lần đầu tiên */}
      {initialLoading && !s && (
        <div className="flex flex-col gap-space-lg motion-safe:animate-pulse" aria-busy="true" aria-label="Đang tải dữ liệu tổng quan">
          <div className="h-20 rounded-2xl bg-surface-container-low border border-surface-container-high/40" />
          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-surface-container-low border border-surface-container-high/40 p-4 flex flex-col justify-between">
                <div className="w-20 h-3 bg-surface-container-high/60 rounded" />
                <div className="w-16 h-6 bg-surface-container-high/60 rounded" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-20 rounded-2xl bg-surface-container-low border border-surface-container-high/40" />
            ))}
          </div>
          <div className="h-80 rounded-2xl bg-surface-container-low border border-surface-container-high/40" />
        </div>
      )}

      {s && (
        <>
          {totalPending > 0 && (
            <div className="p-4 rounded-2xl bg-surface-container-lowest border border-warning/40 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start md:items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-warning/10 border border-warning/20 flex items-center justify-center shrink-0">
                  <span aria-hidden="true" className="material-symbols-outlined text-warning text-[22px]">pending_actions</span>
                </div>
                <div>
                  <div className="text-body-md font-bold text-on-surface flex items-center gap-2">
                    <span>Khu vực xử lý khẩn cấp</span>
                    <span className="px-2 py-0.5 rounded-full text-label-sm font-semibold bg-warning-container text-on-warning-container">
                      {totalPending} việc đang chờ
                    </span>
                  </div>
                  <div className="text-body-sm text-outline mt-0.5 flex items-center gap-3 flex-wrap">
                    {s.openReports > 0 && (
                      <Link to="/admin/reports" className="hover:underline hover:text-primary font-medium flex items-center gap-1">
                        <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-error">flag</span>
                        <span>{s.openReports} báo cáo</span>
                      </Link>
                    )}
                    {(s.openModeration ?? 0) > 0 && (
                      <Link to="/admin/moderation" className="hover:underline hover:text-primary font-medium flex items-center gap-1">
                        <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-error">shield</span>
                        <span>{s.openModeration} cờ AI</span>
                      </Link>
                    )}
                    {queues.openDictReports !== null && queues.openDictReports > 0 && (
                      <Link to="/admin/dictionary?tab=queue" className="hover:underline hover:text-primary font-medium flex items-center gap-1">
                        <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-primary">menu_book</span>
                        <span>{queues.openDictReports} báo cáo từ điển</span>
                      </Link>
                    )}
                    {queues.openAppeals !== null && queues.openAppeals > 0 && (
                      <Link to="/admin/appeals" className="hover:underline hover:text-primary font-medium flex items-center gap-1">
                        <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-primary">gavel</span>
                        <span>{queues.openAppeals} khiếu nại</span>
                      </Link>
                    )}
                    {queues.openQuestionFlags !== null && queues.openQuestionFlags > 0 && (
                      <Link to="/admin/questions?flagged=true" className="hover:underline hover:text-primary font-medium flex items-center gap-1">
                        <span aria-hidden="true" className="material-symbols-outlined text-[15px] text-error">quiz</span>
                        <span>{queues.openQuestionFlags} câu hỏi lỗi</span>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
              <Link
                to={s.openReports > 0 ? "/admin/reports" : (s.openModeration ?? 0) > 0 ? "/admin/moderation" : (queues.openDictReports ?? 0) > 0 ? "/admin/dictionary?tab=queue" : "/admin/reports"}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-label-sm font-semibold bg-primary text-on-primary hover:bg-primary-container hover:text-on-primary shadow-xs transition-colors shrink-0"
              >
                <span>Bắt đầu xử lý</span>
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">arrow_forward</span>
              </Link>
            </div>
          )}

          <div ref={cardsContainerRef} className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
            <StatCard
              label="Người dùng"
              value={s.users.total}
              icon="group"
              delta={userDelta && userDelta.pct !== null ? { value: userDelta.pct, label: "Tăng trưởng so với 7 ngày trước" } : null}
              sub={`+${s.users.new7d} / 7 ngày · ${s.users.locked} khoá · ${s.users.premium} Pro`}
            />
            <StatCard
              label="Hoạt động 7 ngày"
              value={s.users.active7d}
              icon="bolt"
              tone="success"
              sub="có ít nhất một lượt ôn"
            />
            <StatCard
              label="Bộ thẻ"
              value={s.decks.total}
              icon="style"
              sub={`${s.decks.public} public · ${s.decks.official} official`}
            />
            <StatCard
              label="Thẻ"
              value={s.cards}
              icon="view_carousel"
            />
            <StatCard
              label="Bóc tách"
              value={s.extractions.total}
              icon="psychology"
              delta={extDelta && extDelta.pct !== null ? { value: extDelta.pct, label: "Biến động so với 7 ngày trước" } : null}
              sub={`${s.extractions.failed} FAILED · ${s.extractions.running} đang chạy`}
            />
            {s.users.staffPendingSetup > 0 && (
              <StatCard
                label="Staff chưa bảo mật"
                value={s.users.staffPendingSetup}
                icon="shield_person"
                tone="warn"
                sub={
                  <Link to="/admin/users?role=STAFF" className="underline font-semibold">
                    chưa đổi mật khẩu mặc định
                  </Link>
                }
              />
            )}
            <StatCard
              label="Báo cáo mở"
              value={s.openReports}
              icon="flag"
              tone={s.openReports > 0 ? "warn" : "default"}
              sub={
                <Link to="/admin/reports" className="underline font-semibold">
                  xem hàng đợi
                </Link>
              }
            />
          </div>

          {hasQueues && (
            <section aria-labelledby="admin-queues-title" className="flex flex-col gap-2">
              <h2 id="admin-queues-title" className="text-label-sm uppercase tracking-wider text-outline font-bold px-1">
                Hàng đợi kiểm duyệt
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {queues.openDictReports !== null && (
                  <QueueCard
                    label="Báo cáo từ điển"
                    value={queues.openDictReports}
                    icon="menu_book"
                    to="/admin/dictionary?tab=queue"
                    linkText="xử lý từ điển"
                  />
                )}
                {queues.openAppeals !== null && (
                  <QueueCard
                    label="Khiếu nại mở"
                    value={queues.openAppeals}
                    icon="gavel"
                    to="/admin/appeals"
                    linkText="xử lý khiếu nại"
                  />
                )}
                {queues.openQuestionFlags !== null && (
                  <QueueCard
                    label="Câu hỏi bị báo lỗi"
                    value={queues.openQuestionFlags}
                    icon="quiz"
                    to="/admin/questions?flagged=true"
                    linkText="xem ngân hàng câu hỏi"
                  />
                )}
              </div>
            </section>
          )}

          <AdminTrendChart
            series={displayedSeries}
            days={days}
            onDaysChange={setDays}
            isLoading={false}
          />

          {ocrRows.length > 0 && <AdminOcrChart rows={ocrRows} days={days} isLoading={false} />}

          {showAi && <AdminAiPerformance engines={engineRows} enrich={enrich} health={engineFlags} />}

          <AdminBreakdown stats={s} />

          <p className="text-label-sm text-outline px-1">
            {s.quizAttempts.toLocaleString("vi-VN")} lượt quiz · {s.learningPaths.toLocaleString("vi-VN")} lộ trình học tập
          </p>
        </>
      )}
    </section>
  );
};


export default AdminDashboardPage;
