import React, { useEffect, useRef } from "react";
import hiyokoRunning from "@/assets/hiyoko-running.png";
import type { QueueCounts } from "@/features/study/studyUtils";
import styles from "./StudyProgress.module.css";

interface StudyProgressProps {
    /** Số thẻ đã rời hàng đợi (chấm khác "Lại"). */
    done: number;
    size: number;
    counts: QueueCounts;
    /** Nếu truyền: hiển thị thanh tiến độ dành riêng cho chế độ Lướt thẻ. */
    swipeCounts?: { round: number; known: number; unknown: number };
}

const GROUPS: { key: keyof QueueCounts; label: string; dot: string; pill: string }[] = [
    { key: "new", label: "Mới", dot: "bg-blue-500", pill: "text-blue-700 bg-blue-50/80 border-blue-200/60" },
    { key: "review", label: "Ôn", dot: "bg-emerald-500", pill: "text-emerald-700 bg-emerald-50/80 border-emerald-200/60" },
    { key: "relearn", label: "Học lại", dot: "bg-rose-500", pill: "text-rose-700 bg-rose-50/80 border-rose-200/60" },
];

const RUN_DURATION_MS = 480;

/** Thanh tiến độ hiện đại + bộ đếm "Đã xong X/Y thẻ" và các nhóm "Mới · Ôn · Học lại" (hoặc trạng thái Lướt thẻ). */
export const StudyProgress: React.FC<StudyProgressProps> = ({ done, size, counts, swipeCounts }) => {
    const progress = size > 0 ? Math.max(0, Math.min(100, (done / size) * 100)) : 0;
    const pct = Math.round(progress);
    const previousProgress = useRef(progress);
    const hiyoko = useRef<HTMLImageElement>(null);

    useEffect(() => {
        const advanced = progress > previousProgress.current;
        previousProgress.current = progress;
        const mascot = hiyoko.current;
        const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (!advanced || motion.matches || !mascot) return;

        const run = mascot.animate([
            { transform: "translateY(0) rotate(0deg)" },
            { transform: "translateY(-3px) rotate(4deg)" },
            { transform: "translateY(0) rotate(0deg)" },
        ], { duration: RUN_DURATION_MS / 3, iterations: 3, easing: "ease-in-out" });
        const stop = () => run.cancel();
        motion.addEventListener("change", stop);
        return () => {
            motion.removeEventListener("change", stop);
            stop();
        };
    }, [progress]);

    return (
        <div className="flex flex-col gap-2">
            <div className={`relative isolate ${size > 0 ? "pt-6" : ""}`}>
                <div
                    role="progressbar"
                    aria-label="Tiến độ phiên học"
                    aria-valuemin={0}
                    aria-valuemax={size}
                    aria-valuenow={done}
                    aria-valuetext={`Xong ${done}/${size} thẻ (${pct}%)`}
                    className={`relative h-5 overflow-hidden rounded-full ${styles.road}`}
                >
                    <div
                        className={`my-0.5 h-4 rounded-full transition-[width] ease-out motion-reduce:transition-none ${
                            swipeCounts ? "bg-gradient-to-r from-emerald-500 to-teal-600" : "bg-gradient-to-r from-blue-500 to-indigo-600"
                        }`}
                        style={{ width: `${progress}%`, transitionDuration: `${RUN_DURATION_MS}ms` }}
                    />
                    <span aria-hidden="true" className={`pointer-events-none absolute inset-x-2 bottom-[9px] h-0.5 opacity-85 ${styles.laneMarkings}`} />
                </div>
                {size > 0 && (
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-2.5 size-9 -translate-x-1/2 transition-[left] ease-out motion-reduce:transition-none"
                        style={{ left: `clamp(18px, ${progress}%, calc(100% - 18px))`, transitionDuration: `${RUN_DURATION_MS}ms` }}
                    >
                        <img
                            ref={hiyoko}
                            src={hiyokoRunning}
                            alt=""
                            width={36}
                            height={36}
                            draggable={false}
                            className="size-full origin-bottom object-contain object-bottom"
                        />
                    </span>
                )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-label-sm">
                <span className="font-medium text-slate-600">
                    {swipeCounts ? (
                        <>
                            Vòng {swipeCounts.round} · Đã lướt{" "}
                            <span className="font-semibold text-slate-900 tabular-nums">{done}</span>/{size} thẻ{" "}
                            <span className="text-slate-500 font-normal">({pct}%)</span>
                        </>
                    ) : (
                        <>
                            Đã học <span className="font-semibold text-slate-900 tabular-nums">{done}</span>/{size} thẻ{" "}
                            <span className="text-slate-500 font-normal">({pct}%)</span>
                        </>
                    )}
                </span>
                {swipeCounts ? (
                    <p aria-live="polite" className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium text-rose-700 bg-rose-50/80 border-rose-200/60">
                            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Chưa thuộc <span className="font-semibold tabular-nums">{swipeCounts.unknown}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium text-emerald-700 bg-emerald-50/80 border-emerald-200/60">
                            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Thuộc rồi <span className="font-semibold tabular-nums">{swipeCounts.known}</span>
                        </span>
                    </p>
                ) : (
                    <p aria-live="polite" className="flex flex-wrap items-center gap-1.5">
                        {GROUPS.map((g) => (
                            <span
                                key={g.key}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium ${g.pill}`}
                            >
                                <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${g.dot}`} />
                                {g.label} <span className="font-semibold tabular-nums">{counts[g.key]}</span>
                            </span>
                        ))}
                    </p>
                )}
            </div>
        </div>
    );
};
