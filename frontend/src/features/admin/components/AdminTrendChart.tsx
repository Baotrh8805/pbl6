import { useState, useMemo, useRef } from "react";
import gsap from "gsap";
import { useGsap } from "../useGsap.ts";
import {
  buildLinePath,
  periodDelta,
} from "../adminUtils.ts";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend,
  type ChartOptions,
  type ScriptableContext,
} from "chart.js";
import { Line } from "react-chartjs-2";

// Đăng ký các module Chart.js cần thiết cho biểu đồ Line diện tích mượt mà
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Filler,
  Legend,
);

export type TrendSeriesKey = "newUsers" | "extractions" | "quizzes";

/** Một chuỗi số liệu của biểu đồ (mặc định 3 chuỗi hoạt động; dashboard OCR truyền bộ chuỗi riêng). */
export interface TrendSeriesMeta<K extends string = string> {
  key: K;
  label: string;
  color: string;
  accentClass?: string;
  dotClass: string;
  /**
   * Đơn vị sau số (vd "%"). Chuỗi có đơn vị là tỉ lệ: thẻ chọn chuỗi không hiện % biến động 7 ngày
   * (cộng dồn tỉ lệ vô nghĩa) và số tiêu đề nên truyền qua summary.
   */
  unit?: string;
  /** Số tiêu đề trên thẻ chọn chuỗi; thiếu = tổng cả kỳ; null = "—". */
  summary?: number | null;
}

/** Một ngày: date + giá trị từng chuỗi (thiếu coi là 0). */
export type TrendRow<K extends string> = { date: string } & Partial<Record<K, number>>;

interface AdminTrendChartProps<K extends string> {
  // NoInfer: K suy từ config (hoặc mặc định), không từ series — tránh suy ra cả khoá "date".
  series: readonly TrendRow<NoInfer<K>>[];
  days: number;
  /** Thiếu = ẩn dải chọn mốc ngày (biểu đồ phụ dùng chung khoảng ngày với biểu đồ chính). */
  onDaysChange?: (days: number) => void;
  isLoading?: boolean;
  /** Bộ chuỗi; thiếu = Đăng ký mới / Bóc tách AI / Lượt quiz như trước. */
  config?: readonly TrendSeriesMeta<K>[];
  title?: string;
  description?: string;
  /** Khoá localStorage nhớ chuỗi đang chọn (mỗi biểu đồ một khoá). */
  storageKey?: string;
}

type SeriesMeta = TrendSeriesMeta<TrendSeriesKey> & { accentClass: string };

const SERIES_CONFIG: Record<TrendSeriesKey, SeriesMeta> = {
  newUsers: {
    key: "newUsers",
    label: "Đăng ký mới",
    color: "#041534",
    accentClass: "text-primary-container border-primary-container/40",
    dotClass: "bg-primary-container",
  },
  extractions: {
    key: "extractions",
    label: "Bóc tách AI",
    color: "#006c4a",
    accentClass: "text-secondary border-secondary/40",
    dotClass: "bg-secondary",
  },
  quizzes: {
    key: "quizzes",
    label: "Lượt quiz",
    color: "#ff546a",
    accentClass: "text-on-tertiary-container border-on-tertiary-container/40",
    dotClass: "bg-on-tertiary-container",
  },
};

const DEFAULT_SERIES: readonly TrendSeriesMeta<TrendSeriesKey>[] = Object.values(SERIES_CONFIG);

const DAY_OPTIONS = [7, 14, 30, 60, 90];

const CARD_GRID: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 lg:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
};
const CARD_GRID_MANY = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5";

const formatValue = (v: number, unit?: string): string =>
  unit ? `${v.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}${unit}` : v.toLocaleString("vi-VN");

const parseDateParts = (iso: string) => {
  const [y, m, d] = (iso || "").split("-");
  return { d: d || "", m: m || "", y: y || "" };
};

const shortDate = (iso: string) => {
  const { d, m } = parseDateParts(iso);
  return `${d}/${m}`;
};

const fullDate = (iso: string) => {
  const { d, m, y } = parseDateParts(iso);
  return `${d}/${m}/${y}`;
};

/** Giá trị số của một chuỗi trong một ngày; thiếu / không phải số -> 0. */
const valueOf = <K extends string>(p: TrendRow<K>, k: K): number => {
  const v: unknown = p[k];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

export function AdminTrendChart<K extends string = TrendSeriesKey>({
  series,
  days,
  onDaysChange,
  isLoading,
  config,
  title = "Xu hướng hoạt động",
  description = "Dữ liệu thống kê từng ngày trong chuỗi thời gian được chọn.",
  storageKey = "admin.trend.series",
}: AdminTrendChartProps<K>) {
  const cfgList = (config ?? DEFAULT_SERIES) as readonly TrendSeriesMeta<K>[];
  const [selectedSeries, setActiveSeries] = useState<K>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved && cfgList.some((c) => c.key === saved)) return saved as K;
    } catch {
      // Bỏ qua lỗi trong private mode
    }
    return cfgList[0].key;
  });

  const activeSeries = cfgList.some((c) => c.key === selectedSeries) ? selectedSeries : cfgList[0].key;
  const currentCfg = cfgList.find((c) => c.key === activeSeries) ?? cfgList[0];
  const rootRef = useRef<HTMLDivElement>(null);

  const handleSelectSeries = (key: K) => {
    setActiveSeries(key);
    try {
      localStorage.setItem(storageKey, key);
    } catch {
      // Bỏ qua
    }
  };

  // GSAP animation: Hiệu ứng xuất hiện mượt mà cho các thẻ thống kê khi khởi tạo
  useGsap(
    rootRef,
    () => {
      gsap.from(".trend-metric-card", {
        opacity: 0,
        y: 10,
        duration: 0.45,
        stagger: 0.06,
        ease: "power2.out",
        clearProps: "all",
      });
    },
    [],
  );

  // Chuẩn bị dữ liệu cho Chart.js
  const chartData = useMemo(() => {
    const labels = series.map((p) => shortDate(p.date));
    const data = series.map((p) => valueOf(p, activeSeries));

    return {
      labels,
      datasets: [
        {
          label: currentCfg.label,
          data,
          fill: true,
          borderColor: currentCfg.color,
          borderWidth: 2.5,
          tension: 0.35, // Độ mượt cubic bezier của đường cong
          pointRadius: series.length > 30 ? 0 : 3,
          pointHoverRadius: 6,
          pointBackgroundColor: currentCfg.color,
          pointBorderColor: "#ffffff",
          pointBorderWidth: 2,
          backgroundColor: (context: ScriptableContext<"line">) => {
            const chart = context.chart;
            const { ctx, chartArea } = chart;
            if (!chartArea) return hexToRgba(currentCfg.color, 0.2);
            const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, hexToRgba(currentCfg.color, 0.25));
            gradient.addColorStop(0.85, hexToRgba(currentCfg.color, 0.02));
            gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
            return gradient;
          },
        },
      ],
    };
  }, [series, activeSeries, currentCfg]);

  // Cấu hình Chart.js Options tối giản Lightmode
  const chartOptions: ChartOptions<"line"> = useMemo(() => {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: {
        duration: 650,
        easing: "easeOutQuart",
      },
      interaction: {
        mode: "index",
        intersect: false,
      },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          enabled: true,
          backgroundColor: "#ffffff",
          titleColor: "#0f172a",
          bodyColor: "#334155",
          borderColor: "#e2e8f0",
          borderWidth: 1,
          padding: 10,
          cornerRadius: 12,
          boxPadding: 4,
          usePointStyle: true,
          titleFont: {
            size: 12,
            weight: "bold",
            family: "'Plus Jakarta Sans', system-ui, sans-serif",
          },
          bodyFont: {
            size: 13,
            weight: "normal",
            family: "'Plus Jakarta Sans', system-ui, sans-serif",
          },
          callbacks: {
            title: (items) => {
              const idx = items[0]?.dataIndex ?? 0;
              const dateIso = series[idx]?.date;
              return dateIso ? `Ngày ${fullDate(dateIso)}` : "";
            },
            label: (item) => {
              const val = item.parsed.y ?? 0;
              return ` ${currentCfg.label}: ${formatValue(val, currentCfg.unit)}`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: {
            display: false,
          },
          ticks: {
            color: "#64748b",
            font: {
              size: 11,
              family: "'Plus Jakarta Sans', system-ui, sans-serif",
            },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: days <= 14 ? 14 : 8,
          },
          border: {
            display: false,
          },
        },
        y: {
          grid: {
            color: "#f1f5f9",
          },
          ticks: {
            color: "#64748b",
            font: {
              size: 11,
              family: "'Plus Jakarta Sans', system-ui, sans-serif",
            },
            callback: (val) => {
              return typeof val === "number" ? formatValue(val, currentCfg.unit) : val;
            },
          },
          border: {
            display: false,
          },
          beginAtZero: true,
        },
      },
    };
  }, [series, currentCfg, days]);

  return (
    <div
      ref={rootRef}
      className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-space-md sm:p-space-lg flex flex-col gap-4 shadow-xs"
    >
      {/* Header Điều khiển: Tiêu đề + Chọn mốc ngày */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-headline-sm text-title-md font-bold text-on-surface">
            {title}
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            {description}
          </p>
        </div>

        {/* Dải nút mốc thời gian pill aria-pressed */}
        {onDaysChange && (
          <div
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container-low border border-surface-container-high self-start sm:self-auto"
            role="group"
            aria-label="Khoảng thời gian"
          >
            {DAY_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => onDaysChange(d)}
                disabled={isLoading}
                className={`px-2.5 py-1 rounded-lg text-label-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 active:scale-[0.98] cursor-pointer ${
                  days === d
                    ? "bg-primary text-on-primary shadow-xs"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`}
              >
                {d} ngày
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hàng thẻ phân loại (Đăng ký mới / Bóc tách / Quiz) với GSAP Stagger */}
      <div
        className={`grid ${CARD_GRID[cfgList.length] ?? CARD_GRID_MANY} gap-3`}
        role="group"
        aria-label="Chọn chuỗi dữ liệu"
      >
        {cfgList.map((cfg) => {
          const key = cfg.key;
          const isSelected = activeSeries === key;
          const totalInPeriod = series.reduce((sum, p) => sum + valueOf(p, key), 0);
          const headline = cfg.summary !== undefined ? cfg.summary : totalInPeriod;
          const delta = days >= 14 && !cfg.unit ? periodDelta(series as unknown as Record<string, unknown>[], key) : null;
          const sparkVals = series.map((p) => valueOf(p, key));
          const sparkMax = sparkVals.reduce((m, v) => (v > m ? v : m), 0);
          const sparkPath = buildLinePath(sparkVals, 60, 20, sparkMax);

          return (
            <button
              key={key}
              type="button"
              aria-pressed={isSelected}
              title={cfg.label}
              onClick={() => handleSelectSeries(key)}
              className={`trend-metric-card p-3.5 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 active:scale-[0.99] cursor-pointer relative overflow-hidden flex items-center justify-between gap-3 ${
                isSelected
                  ? `border-primary bg-surface-container-low shadow-xs ring-2 ring-primary/20`
                  : `border-surface-container-high bg-surface-container-lowest hover:border-outline-variant hover:bg-surface-container-low/40`
              }`}
            >
              <div className="flex flex-col min-w-0">
                <div className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={`w-2.5 h-2.5 mt-[5px] shrink-0 rounded-full ${cfg.dotClass}`}
                  />
                  <span className="text-body-sm font-semibold text-on-surface break-words min-w-0">
                    {cfg.label}
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-headline-sm text-headline-sm font-bold text-on-surface">
                    {headline === null ? "—" : formatValue(headline, cfg.unit)}
                  </span>
                  {delta && delta.pct !== null && (
                    <span
                      className={`text-label-sm font-semibold ${
                        delta.pct > 0
                          ? "text-secondary"
                          : delta.pct < 0
                            ? "text-error"
                            : "text-outline"
                      }`}
                      title={`7 ngày qua: ${delta.last7} so với ${delta.prev7} tuần trước`}
                    >
                      {delta.pct > 0 ? `+${delta.pct}%` : `${delta.pct}%`}
                    </span>
                  )}
                </div>
              </div>

              {/* Sparkline mini 60x20 */}
              <div className="shrink-0" aria-hidden="true">
                <svg width="60" height="20" className="overflow-visible">
                  <path
                    d={sparkPath}
                    fill="none"
                    stroke={cfg.color}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isSelected ? "1" : "0.6"}
                  />
                </svg>
              </div>
            </button>
          );
        })}
      </div>

      {/* Khung vẽ biểu đồ Chart.js (Hardware-accelerated Canvas mượt mà) */}
      <div
        className="relative w-full h-64 sm:h-72 rounded-xl bg-surface-container-low/30 border border-surface-container-high/60 p-3 sm:p-4 outline-none overflow-hidden"
        aria-label={`Biểu đồ ${currentCfg.label}`}
      >
        <div className={`w-full h-full transition-opacity duration-200 ${isLoading ? "opacity-40" : "opacity-100"}`}>
          <Line data={chartData} options={chartOptions} />
        </div>
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-surface-container-lowest/30 backdrop-blur-2xs">
            <span aria-hidden="true" className="material-symbols-outlined text-[24px] animate-spin text-primary">
              progress_activity
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export default AdminTrendChart;
