import React, { useState } from "react";
import type { UserMetrics } from "../types/dashboard.types";
import type { Deck, QuizResult } from "@/types/api.types";
import type { ReviewActivity } from "@/types/learner.types";
import type { Review } from "@/lib/srs";
import { KpiDetailModal, type KpiTab } from "./modals/KpiDetailModal";

interface LearningKpiGridProps {
  displayName: string;
  currentLevel: string;
  metrics: UserMetrics;
  onOpenEditMetrics: () => void;
  /** Đang tải số liệu thật: hiện "…" thay vì số 0 gây hiểu nhầm. */
  loading?: boolean;
  activity?: ReviewActivity | null;
  quizResults?: QuizResult[];
  decks?: Deck[];
  reviews?: Record<string, Review>;
}

export const LearningKpiGrid: React.FC<LearningKpiGridProps> = ({
  displayName,
  currentLevel,
  metrics,
  onOpenEditMetrics,
  loading = false,
  activity = null,
  quizResults = [],
  decks = [],
  reviews = {},
}) => {
  const [selectedKpiTab, setSelectedKpiTab] = useState<KpiTab | null>(null);

  const inferred = metrics.activitySource !== "server";

  const weekTotal = metrics.reviewsLast7Days.reduce((a, b) => a + b, 0);
  const weekMax = Math.max(1, ...metrics.reviewsLast7Days);
  const sparkPath = metrics.reviewsLast7Days
    .map((v, i) => `${i === 0 ? "M" : "L"}${(2 + i * 12.67).toFixed(1)} ${(24 - (v / weekMax) * 22).toFixed(1)}`)
    .join(" ");

  const today = new Date();
  const daysOfWeek = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const formattedDate = `Hôm nay: ${daysOfWeek[today.getDay()]}, ${today.getDate()}/${today.getMonth() + 1}`;

  const hour = today.getHours();
  const greeting =
    hour < 11 ? "Chào buổi sáng" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";

  return (
    <section className="flex flex-col gap-4">
      {/* Greeting Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-2 border-b border-slate-200/80">
        <div>
          <h1 className="font-headline text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
            {greeting}, {displayName}!
          </h1>
          <p className="text-sm md:text-base text-slate-600 mt-1">
            Hôm nay mục tiêu là{" "}
            <strong className="text-slate-900 font-semibold">
              {metrics.dailyGoalWords} thẻ mới
            </strong>{" "}
            &amp; ôn tập vững vàng kiến thức{" "}
            <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold text-xs">
              JLPT {currentLevel}
            </span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenEditMetrics}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 hover:text-blue-700 border border-slate-200 shadow-xs cursor-pointer transition-all text-xs font-semibold whitespace-nowrap"
            title="Đặt trình độ và mục tiêu học mỗi ngày"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-blue-600">tune</span>
            <span>Mục tiêu học tập</span>
          </button>

          <div className="flex items-center gap-1.5 bg-slate-100 px-3.5 py-2 rounded-xl border border-slate-200/70 text-slate-700 text-xs font-medium whitespace-nowrap">
            <span aria-hidden="true" className="material-symbols-outlined text-slate-500 text-[16px]">calendar_today</span>
            <span>{formattedDate}</span>
          </div>
        </div>
      </div>

      {/* 3 KPI VITAL CARDS - Clickable to open rich details */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Số thẻ ôn 7 ngày qua */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSelectedKpiTab("reviews")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSelectedKpiTab("reviews");
            }
          }}
          className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-lg hover:border-emerald-300 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between group relative select-none"
        >
          {/* Subtle View Detail Indicator */}
          <div className="absolute top-3.5 right-14 opacity-0 group-hover:opacity-100 transition-opacity bg-emerald-50 text-emerald-700 text-[11px] font-bold px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-0.5 shadow-xs">
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
          </div>

          <div>
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <span
                  className="text-xs uppercase tracking-wider font-semibold text-slate-500 group-hover:text-emerald-700 transition-colors"
                  title={
                    inferred
                      ? "Ước tính từ lịch ôn: mỗi thẻ chỉ tính lần chấm gần nhất"
                      : "Mỗi từ tính một lần trong ngày; tổng 7 ngày cộng số từ của từng ngày"
                  }
                >
                  Từ Đã Ôn 7 Ngày Qua
                </span>
                <div className="flex items-baseline gap-1.5">
                  {loading ? (
                    <span className="h-8 w-20 rounded-lg bg-slate-200 animate-pulse inline-block" />
                  ) : (
                    <>
                      <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                        {weekTotal.toLocaleString("vi-VN")}
                      </span>
                      <span className="text-xs text-slate-500 font-medium">từ đã ôn</span>
                    </>
                  )}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors shadow-xs">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">event_repeat</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-end justify-between gap-2">
            <div className="flex items-center gap-1 text-emerald-700 text-xs bg-emerald-50 border border-emerald-200/60 px-2.5 py-1 rounded-full font-semibold whitespace-nowrap">
              <span aria-hidden="true" className="material-symbols-outlined text-[14px]">today</span>
              <span>
                Hôm nay {metrics.reviewedToday}/{metrics.dailyGoalWords}
              </span>
            </div>
            <svg
              className="w-20 h-8 text-emerald-500 shrink-0"
              fill="none"
              viewBox="0 0 80 28"
              role="img"
              aria-label={`Số từ đã ôn 7 ngày: ${metrics.reviewsLast7Days.join(", ")}`}
            >
              {weekTotal > 0 ? (
                <>
                  <path d={sparkPath} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
                  <path d={`${sparkPath} V 28 H 2 Z`} fill="currentColor" fillOpacity="0.12" />
                </>
              ) : (
                <path d="M2 24 L78 24" stroke="currentColor" strokeLinecap="round" strokeWidth="2" strokeDasharray="4 4" opacity="0.5" />
              )}
            </svg>
          </div>
        </div>

        {/* Card 2: Độ Chính Xác Quiz */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSelectedKpiTab("quiz")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSelectedKpiTab("quiz");
            }
          }}
          className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-lg hover:border-indigo-300 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between group relative select-none"
        >
          {/* Subtle View Detail Indicator */}
          <div className="absolute top-3.5 right-14 opacity-0 group-hover:opacity-100 transition-opacity bg-indigo-50 text-indigo-700 text-[11px] font-bold px-2 py-0.5 rounded-full border border-indigo-200 flex items-center gap-0.5 shadow-xs">
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
          </div>

          <div>
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 group-hover:text-indigo-700 transition-colors">
                  Độ Chính Xác Quiz
                </span>
                <div className="flex items-baseline gap-1.5">
                  {loading ? (
                    <span className="h-8 w-20 rounded-lg bg-slate-200 animate-pulse inline-block" />
                  ) : metrics.quizAccuracy !== null ? (
                    <>
                      <span className="text-3xl font-extrabold text-slate-900 tracking-tight">
                        {metrics.quizAccuracy.toFixed(1)}
                      </span>
                      <span className="text-sm font-bold text-indigo-600">%</span>
                    </>
                  ) : (
                    <span className="text-base text-slate-400 font-semibold">
                      Chưa có lượt thi
                    </span>
                  )}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-colors shadow-xs">
                <span aria-hidden="true" className="material-symbols-outlined text-[20px]">verified</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
              <span>Số bài: <strong className="text-slate-900">{metrics.quizCount}</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-100 font-medium text-slate-700">
                Gần nhất: {metrics.lastQuizPct !== null ? `${metrics.lastQuizPct}%` : "--"}
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Chuỗi Học Tập (Streak) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setSelectedKpiTab("streak")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setSelectedKpiTab("streak");
            }
          }}
          className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs hover:shadow-lg hover:border-amber-300 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col justify-between group relative select-none"
        >
          {/* Subtle View Detail Indicator */}
          <div className="absolute top-3.5 right-14 opacity-0 group-hover:opacity-100 transition-opacity bg-amber-50 text-amber-700 text-[11px] font-bold px-2 py-0.5 rounded-full border border-amber-200 flex items-center gap-0.5 shadow-xs">
            <span>Chi tiết</span>
            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
          </div>

          <div>
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <span
                  className="text-xs uppercase tracking-wider font-semibold text-slate-500 group-hover:text-amber-700 transition-colors"
                  title={
                    inferred
                      ? "Ước tính từ lịch ôn (máy chủ chưa gửi nhật ký học), có thể thấp hơn thực tế"
                      : "Ngày có ôn thẻ hoặc làm quiz; hôm nay chưa học thì chuỗi tính tới hôm qua"
                  }
                >
                  Chuỗi Học (Streak)
                </span>
                <div className="flex items-baseline gap-2">
                  {loading ? (
                    <span className="h-8 w-16 rounded-lg bg-slate-200 animate-pulse inline-block" />
                  ) : (
                    <>
                      <span className="text-3xl font-extrabold text-amber-600 tracking-tight flex items-center gap-1">
                        {metrics.currentStreak}
                        <span
                          aria-hidden="true"
                          className="material-symbols-outlined text-amber-500 text-[26px]"
                          style={{ fontVariationSettings: "'FILL' 1" }}
                        >
                          local_fire_department
                        </span>
                      </span>
                      <span className="text-xs text-slate-500 font-medium">
                        {metrics.currentStreak > 0
                          ? metrics.reviewedToday > 0
                            ? "ngày (đã an toàn)"
                            : "ngày liên tiếp"
                          : "bắt đầu hôm nay"}
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 group-hover:bg-amber-500 group-hover:text-white transition-colors shadow-xs">
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                >
                  local_fire_department
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Kỷ lục: <strong className="text-slate-800">{metrics.maxStreak} ngày</strong>
            </span>
            {metrics.reviewedToday > 0 ? (
              <span className="text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-full whitespace-nowrap text-[11px] flex items-center gap-1">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Đã giữ chuỗi hôm nay
              </span>
            ) : (
              <span className="text-amber-800 font-semibold bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-full whitespace-nowrap text-[11px]">
                {metrics.currentStreak >= metrics.maxStreak
                  ? "Đang giữ kỷ lục"
                  : `Còn ${metrics.maxStreak - metrics.currentStreak} ngày lập kỷ lục`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* DETAIL MODAL WHEN CLICKING ANY CARD */}
      <KpiDetailModal
        isOpen={selectedKpiTab !== null}
        onClose={() => setSelectedKpiTab(null)}
        initialTab={selectedKpiTab ?? "reviews"}
        metrics={metrics}
        activity={activity}
        quizResults={quizResults}
        decks={decks}
        reviews={reviews}
        currentLevel={currentLevel}
      />
    </section>
  );
};
