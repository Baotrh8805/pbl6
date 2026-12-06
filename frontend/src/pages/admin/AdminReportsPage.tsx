import React, { useState, useRef, useEffect, useCallback } from "react";
import gsap from "gsap";
import { useGsap } from "@/features/admin/useGsap";
import { datedFileName } from "@/lib/dateFile";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/useAuth";
import { useAsync } from "@/lib/useAsync";
import { atLeast } from "@/lib/roles";
import { Button } from "@/components/ui/Button";
import { fetchReports, fetchAdminStats, dismissReport, resolveReport } from "@/services/adminService";
import {
  downloadCsv,
  fetchAllPages,
  formatShort,
  REPORT_REASON_LABELS,
  REPORT_STATUS_LABELS,
} from "@/features/admin/adminUtils";
import type { ContentReport, ReportStatus } from "@/types/api.types";
import { AdminTableShell } from "@/features/admin/components/AdminTableShell";
import { Pager } from "@/features/admin/components/Pager";
import { ResolveReportModal } from "@/features/admin/components/ResolveReportModal";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { AdminStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { AdminFlash, type AdminFlashMessage } from "@/features/admin/components/AdminFlash";
import { StatCard } from "@/features/admin/components/StatCard";
import { reportActionLabel, type ReportOutcome, reportDoneMessage } from "@/features/admin/moderationUtils";
import { useAdminQuery } from "@/features/admin/useAdminQuery";
import { DictReportsPanel } from "@/features/admin/components/DictReportsPanel";
import { ReportInlinePeeker } from "@/features/admin/components/ReportInlinePeeker";
import { ReportActionPad } from "@/features/admin/components/ReportActionPad";
import { ReportKeyboardHelpModal } from "@/features/admin/components/ReportKeyboardHelpModal";

const STATUSES: ReportStatus[] = ["OPEN", "RESOLVED", "DISMISSED"];

const STATUS_ICONS: Record<ReportStatus, string> = {
  OPEN: "flag",
  RESOLVED: "check_circle",
  DISMISSED: "cancel",
};

const DeckReportsPage: React.FC = () => {
  const q = useAdminQuery({ status: "OPEN", size: "10" });
  const pageSize = q.size || 10;
  const { userProfile } = useAuth();
  const canAct = atLeast(userProfile?.role, "ADMIN");
  const status = (STATUSES.includes(q.get("status") as ReportStatus) ? q.get("status") : "OPEN") as ReportStatus;
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<ContentReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [flash, setFlash] = useState<AdminFlashMessage | null>(null);

  // Chế độ xem: Bảng truyền thống vs Split-View Triage
  const [viewMode, setViewMode] = useState<"table" | "triage">("triage");
  const listKey = `${q.page}|${q.size}|${status}`;
  const [triageState, setTriageState] = useState({ key: listKey, idx: 0 });
  const activeTriageIndex = triageState.key === listKey ? triageState.idx : 0;
  const setActiveTriageIndex = useCallback(
    (next: number | ((prev: number) => number)) => {
      setTriageState((prev) => {
        const cur = prev.key === listKey ? prev.idx : 0;
        return { key: listKey, idx: typeof next === "function" ? next(cur) : next };
      });
    },
    [listKey]
  );

  // Thao tác hàng loạt (Bulk Selection)
  const [selState, setSelState] = useState<{ key: string; ids: number[] }>({ key: listKey, ids: [] });
  const selectedIds = selState.key === listKey ? selState.ids : [];
  const setSelectedIds = useCallback(
    (next: number[] | ((prev: number[]) => number[])) => {
      setSelState((prev) => {
        const cur = prev.key === listKey ? prev.ids : [];
        return { key: listKey, ids: typeof next === "function" ? next(cur) : next };
      });
    },
    [listKey]
  );
  const [bulkBusy, setBulkBusy] = useState(false);

  // Bảng tra cứu phím tắt
  const [showHelp, setShowHelp] = useState(false);

  // Cột Thao tác chỉ xuất hiện khi có hành động (tab Đang mở + quyền ADMIN)
  const showActions = status === "OPEN" && canAct;

  // Lấy dữ liệu thống kê tổng quan
  const { data: statsData } = useAsync(() => fetchAdminStats(90), [retry]);

  const { data, loading, error } = useAsync(
    () => fetchReports({ status, deckId: q.get("deckId"), page: q.page, size: pageSize }),
    [q.key, retry, pageSize]
  );
  const rows = data?.items ?? [];

  const activeReport = rows[activeTriageIndex] ?? null;

  // Xử lý báo cáo thành công (dùng cho ActionPad và Auto-advance)
  const handleReportResolved = useCallback(
    (text: string, _outcome: ReportOutcome) => {
      setFlash({ ok: true, text });
      setRetry((n) => n + 1);
    },
    []
  );

  // Phím tắt bàn phím khi ở chế độ Triage
  useEffect(() => {
    if (viewMode !== "triage") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === "ArrowDown" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        setActiveTriageIndex((prev) => Math.min(prev + 1, rows.length - 1));
      } else if (e.key === "ArrowUp" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveTriageIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "?") {
        e.preventDefault();
        setShowHelp((v) => !v);
      } else if (showActions && activeReport) {
        if (e.key === "1") {
          e.preventDefault();
          void dismissReport(activeReport.id, {}).then(() => {
            handleReportResolved(reportDoneMessage(activeReport, "DISMISS"), "DISMISS");
          });
        } else if (e.key === "2") {
          e.preventDefault();
          void resolveReport(activeReport.id, { action: "NONE" }).then(() => {
            handleReportResolved(reportDoneMessage(activeReport, "NONE"), "NONE");
          });
        } else if (e.key === "3" && activeReport.deckVisibility !== "private") {
          e.preventDefault();
          void resolveReport(activeReport.id, { action: "UNPUBLISH_DECK" }).then(() => {
            handleReportResolved(reportDoneMessage(activeReport, "UNPUBLISH_DECK"), "UNPUBLISH_DECK");
          });
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewMode, rows.length, activeReport, showActions, handleReportResolved, setActiveTriageIndex]);

  // Xử lý bỏ qua hàng loạt
  const handleBulkDismiss = async () => {
    if (selectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedIds.map((id) => dismissReport(id, { note: "Bỏ qua hàng loạt" })));
      setFlash({ ok: true, text: `Đã bỏ qua ${selectedIds.length} báo cáo.` });
      setSelectedIds([]);
      setRetry((n) => n + 1);
    } catch {
      setFlash({ ok: false, text: "Đã xảy ra lỗi khi xử lý một số báo cáo." });
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const allRows = await fetchAllPages((page, size) =>
        fetchReports({ status, deckId: q.get("deckId"), page, size })
      );
      downloadCsv(
        datedFileName(`bao-cao-${status.toLowerCase()}`, "csv"),
        allRows.map((r) => ({
          id: r.id,
          bo_the: r.deckTitle ?? r.deckId,
          nguoi_bao_cao: r.reporterEmail,
          ly_do: r.reason,
          mo_ta: r.detail ?? "",
          trang_thai: r.status,
          hanh_dong: r.action ?? "",
          ghi_chu: r.resolutionNote ?? "",
          xu_ly_boi: r.resolvedByEmail ?? "",
          tao_luc: r.createdAt,
        }))
      );
    } finally {
      setExporting(false);
    }
  };

  const containerRef = useRef<HTMLElement>(null);
  useGsap(
    containerRef,
    () => {
      if (rows.length > 0) {
        gsap.from(".admin-report-row", {
          opacity: 0,
          y: 8,
          duration: 0.35,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "all",
        });
      }
    },
    [rows.length, q.page, q.size, q.key, viewMode]
  );

  return (
    <section ref={containerRef} className="flex flex-col gap-space-lg pb-space-xl">
      <AdminPageHeader
        title="Báo cáo nội dung"
        description="Người học báo cáo các bộ thẻ công khai có vi phạm; kiểm tra nhanh với bảng Triage và phán quyết tức thì."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowHelp(true)}
              className="text-outline hover:text-on-surface"
              title="Xem danh sách phím tắt (?)"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">keyboard</span>
              <span className="hidden sm:inline">Phím tắt</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              isLoading={exporting}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[18px]">download</span>
              Xuất CSV
            </Button>
          </div>
        }
      />

      {/* 3 Thẻ KPI tóm tắt trạng thái báo cáo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => q.set({ status: "OPEN" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error ${
            status === "OPEN"
              ? "ring-2 ring-error ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem báo cáo đang chờ xử lý"
        >
          <StatCard
            label="Đang chờ xử lý"
            value={statsData?.openReports ?? (status === "OPEN" ? (data?.total ?? 0) : 0)}
            sub="Báo cáo bộ thẻ cần duyệt"
            icon="flag"
            tone={(statsData?.openReports ?? 0) > 0 ? "warn" : "default"}
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ status: "RESOLVED" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary ${
            status === "RESOLVED"
              ? "ring-2 ring-secondary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem báo cáo đã xử lý"
        >
          <StatCard
            label="Đã giải quyết"
            value={status === "RESOLVED" ? (data?.total ?? 0) : "Đã duyệt"}
            sub="Đã can thiệp hoặc gỡ bộ thẻ"
            icon="check_circle"
            tone="success"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ status: "DISMISSED" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            status === "DISMISSED"
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem báo cáo đã bỏ qua"
        >
          <StatCard
            label="Đã bỏ qua"
            value={status === "DISMISSED" ? (data?.total ?? 0) : "Bỏ qua"}
            sub="Báo cáo không vi phạm"
            icon="cancel"
            tone="default"
          />
        </button>
      </div>

      {/* Unified Command Strip: Tabs + Lọc + Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest p-2 rounded-2xl border border-surface-container-high shadow-xs">
        <nav
          className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit"
          aria-label="Trạng thái báo cáo"
        >
          {STATUSES.map((s) => {
            const isActive = status === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => q.set({ status: s })}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
                  isActive
                    ? "bg-surface-container-lowest text-primary shadow-xs"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`}
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  {STATUS_ICONS[s]}
                </span>
                <span>{REPORT_STATUS_LABELS[s]}</span>
                {isActive && data && (
                  <span
                    className={`ml-1 px-1.5 py-0.2 rounded-full text-label-sm font-bold ${
                      s === "OPEN" && data.total > 0
                        ? "bg-error text-white"
                        : "bg-surface-container text-on-surface-variant"
                    }`}
                  >
                    {data.total}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {q.get("deckId") && (
            <div className="text-body-sm text-on-surface-variant flex items-center gap-1.5 bg-surface-container-low border border-surface-container-high px-3 py-1.5 rounded-lg">
              <span>Lọc theo bộ thẻ #{q.get("deckId")}</span>
              <button
                type="button"
                className="text-primary font-semibold underline cursor-pointer ml-1 active:scale-[0.98] disabled:opacity-50"
                onClick={() => q.set({ deckId: undefined })}
              >
                Bỏ lọc
              </button>
            </div>
          )}

          {/* Switcher: Bảng vs Triage Split-view */}
          <div className="inline-flex items-center p-0.5 bg-surface-container-low rounded-xl border border-surface-container-high">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-label-sm font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                viewMode === "table"
                  ? "bg-surface-container-lowest text-primary shadow-xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
              title="Chế độ Bảng danh sách"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">table_rows</span>
              <span>Bảng</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("triage")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-label-sm font-semibold transition-colors cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                viewMode === "triage"
                  ? "bg-surface-container-lowest text-primary shadow-xs"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
              title="Chế độ Triage Split-View trực tiếp"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">splitscreen</span>
              <span>Triage</span>
            </button>
          </div>
        </div>
      </div>

      <AdminFlash message={flash} onClose={() => setFlash(null)} />

      {/* CHẾ ĐỘ 1: BẢNG TRUYỀN THỐNG */}
      {viewMode === "table" ? (
        <AdminTableShell
          caption={`Báo cáo ${REPORT_STATUS_LABELS[status]}`}
          stickyActions={showActions}
          loading={loading}
          error={error}
          empty={rows.length === 0}
          emptyText={
            status === "OPEN"
              ? "Tuyệt vời! Không còn báo cáo nào đang mở cần xử lý."
              : "Không có báo cáo nào."
          }
          onRetry={() => setRetry((n) => n + 1)}
          statusText={data ? `${data.total.toLocaleString("vi-VN")} báo cáo` : undefined}
        >
          <thead>
            <tr>
              {showActions && (
                <th scope="col" className="w-10">
                  <span className="sr-only">Chọn</span>
                </th>
              )}
              <th scope="col" className="w-36">Thời gian</th>
              <th scope="col">Bộ thẻ bị báo cáo</th>
              <th scope="col">Người báo cáo</th>
              <th scope="col">Lý do và mô tả</th>
              {status === "OPEN" ? <th scope="col" className="w-24 text-center">Cùng bộ</th> : <th scope="col">Kết quả xử lý</th>}
              {showActions && (
                <th scope="col" className="w-24 text-right">
                  <span className="sr-only">Thao tác</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isChecked = selectedIds.includes(r.id);
              return (
                <tr key={r.id} className="admin-report-row hover:bg-surface-container-low/40 transition-colors">
                  {showActions && (
                    <td>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds((prev) => [...prev, r.id]);
                          else setSelectedIds((prev) => prev.filter((id) => id !== r.id));
                        }}
                        className="rounded border-outline-variant text-primary focus:ring-primary cursor-pointer"
                        aria-label={`Chọn báo cáo #${r.id}`}
                      />
                    </td>
                  )}
                  <td className="whitespace-nowrap text-on-surface-variant text-label-sm">
                    <div className="flex items-center gap-1">
                      <span aria-hidden="true" className="material-symbols-outlined text-[14px] text-outline">schedule</span>
                      <span>{formatShort(r.createdAt)}</span>
                    </div>
                  </td>
                  <td>
                    <div className="font-semibold text-on-surface">
                      <Link
                        to={`/admin/decks/${encodeURIComponent(r.deckId)}`}
                        className="hover:underline text-primary line-clamp-1"
                        title={r.deckTitle ?? r.deckId}
                      >
                        {r.deckTitle ?? r.deckId}
                      </Link>
                    </div>
                    <div className="mt-0.5">
                      <AdminStatusBadge
                        label={r.deckVisibility === "public" ? "Public" : "Private"}
                        tone={r.deckVisibility === "public" ? "info" : "neutral"}
                      />
                    </div>
                  </td>
                  <td>
                    <div className="flex items-center gap-1.5 text-on-surface font-medium text-body-sm">
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-outline">person</span>
                      <span className="truncate max-w-[200px]" title={r.reporterEmail}>
                        {r.reporterEmail}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div className="mb-1">
                      <AdminStatusBadge
                        label={REPORT_REASON_LABELS[r.reason] ?? r.reason}
                        tone={r.reason === "SPAM" || r.reason === "OFFENSIVE" ? "error" : "warn"}
                        icon="report"
                      />
                    </div>
                    {r.detail && (
                      <div className="text-on-surface-variant max-w-sm break-words bg-surface-container-low/40 p-2 rounded-lg border border-surface-container-high/40 text-body-sm italic">
                        “{r.detail}”
                      </div>
                    )}
                  </td>
                  {status === "OPEN" ? (
                    <td className="font-mono text-center">
                      {r.sameDeckOpen > 1 ? (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-error/10 text-error font-bold text-label-sm">
                          +{r.sameDeckOpen - 1} khác
                        </span>
                      ) : (
                        <span className="text-outline text-label-sm">1</span>
                      )}
                    </td>
                  ) : (
                    <td className="text-on-surface-variant text-body-sm">
                      {r.action && (
                        <div className="font-semibold text-on-surface mb-0.5">
                          <AdminStatusBadge
                            label={reportActionLabel(r.action)}
                            tone={r.action === "NONE" ? "neutral" : "warn"}
                          />
                        </div>
                      )}
                      {r.resolutionNote && (
                        <div className="italic text-label-sm line-clamp-2">“{r.resolutionNote}”</div>
                      )}
                      <div className="text-label-sm text-outline mt-0.5">
                        {r.resolvedByEmail} · {formatShort(r.resolvedAt)}
                      </div>
                    </td>
                  )}
                  {showActions && (
                    <td className="text-right">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setSelected(r)}
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">gavel</span>
                        Xử lý
                      </Button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </AdminTableShell>
      ) : (
        /* CHẾ ĐỘ 2: TRIAGE SPLIT-VIEW TRỰC TIẾP (MASTER-DETAIL VỚI ACTION PAD & PEEKER) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Cột Trái (Hàng đợi Triage): 5 / 12 */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-label-sm text-outline font-semibold px-1">
              <span>Hàng đợi ({rows.length})</span>
              <span className="text-[11px] font-normal">Phím J/K để di chuyển</span>
            </div>
            <div className="flex flex-col gap-2 max-h-[720px] overflow-y-auto pr-1">
              {rows.map((r, idx) => {
                const isActive = idx === activeTriageIndex;
                const isChecked = selectedIds.includes(r.id);
                return (
                  <div
                    key={r.id}
                    className={`relative p-3.5 rounded-2xl border transition-colors ${
                      isActive
                        ? "bg-surface-container-lowest border-primary ring-2 ring-primary/20 shadow-sm"
                        : "bg-surface-container-lowest/80 border-surface-container-high hover:border-outline-variant hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {showActions && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedIds((prev) => [...prev, r.id]);
                            else setSelectedIds((prev) => prev.filter((id) => id !== r.id));
                          }}
                          className="mt-1 rounded border-outline-variant text-primary focus:ring-primary cursor-pointer shrink-0"
                          aria-label={`Chọn báo cáo #${r.id}`}
                        />
                      )}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setActiveTriageIndex(idx)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setActiveTriageIndex(idx);
                          }
                        }}
                        className="flex-1 min-w-0 cursor-pointer focus-visible:outline-none"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <AdminStatusBadge
                            label={REPORT_REASON_LABELS[r.reason] ?? r.reason}
                            tone={r.reason === "SPAM" || r.reason === "OFFENSIVE" ? "error" : "warn"}
                            icon="report"
                          />
                          <span className="text-outline text-[11px] whitespace-nowrap">
                            {formatShort(r.createdAt)}
                          </span>
                        </div>

                        <div className="font-bold text-on-surface text-body-md line-clamp-1">
                          {r.deckTitle ?? r.deckId}
                        </div>

                        <div className="flex items-center justify-between text-label-sm text-on-surface-variant mt-1.5">
                          <span className="truncate max-w-[180px]">{r.reporterEmail}</span>
                          {r.sameDeckOpen > 1 && (
                            <span className="text-error font-bold text-[11px] px-1.5 py-0.2 rounded bg-error/10">
                              +{r.sameDeckOpen - 1} báo cáo khác
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cột Phải (Live Inspector & Direct Action Pad): 7 / 12 */}
          <div className="lg:col-span-7 sticky top-4">
            {activeReport ? (
              <div className="rounded-2xl border border-surface-container-high bg-surface-container-lowest p-space-lg shadow-sm flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3 border-b border-surface-container-high pb-4">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <AdminStatusBadge
                        label={activeReport.deckVisibility === "public" ? "Public" : "Private"}
                        tone={activeReport.deckVisibility === "public" ? "info" : "neutral"}
                      />
                      <span className="text-outline text-label-sm font-mono">Báo cáo #{activeReport.id}</span>
                    </div>
                    <h3 className="text-title-md font-bold text-on-surface">
                      {activeReport.deckTitle ?? activeReport.deckId}
                    </h3>
                  </div>

                  <Link
                    to={`/admin/decks/${encodeURIComponent(activeReport.deckId)}`}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-outline-variant bg-surface-container-low hover:bg-surface-container hover:text-primary text-body-sm font-semibold transition-colors shrink-0"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>Mở trang bộ thẻ</span>
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px]">open_in_new</span>
                  </Link>
                </div>

                {/* Chi tiết nội dung vi phạm */}
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-3 text-body-sm">
                    <div className="bg-surface-container-low/40 p-3 rounded-xl border border-surface-container-high/60">
                      <div className="text-outline text-label-sm font-semibold mb-0.5">Người báo cáo</div>
                      <div className="font-semibold text-on-surface truncate">{activeReport.reporterEmail}</div>
                    </div>
                    <div className="bg-surface-container-low/40 p-3 rounded-xl border border-surface-container-high/60">
                      <div className="text-outline text-label-sm font-semibold mb-0.5">Lý do vi phạm</div>
                      <div className="font-semibold text-error">
                        {REPORT_REASON_LABELS[activeReport.reason] ?? activeReport.reason}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="text-outline text-label-sm font-semibold mb-1">
                      Nội dung phản ánh từ người học:
                    </div>
                    <div className="bg-surface-container-low/50 p-3.5 rounded-xl border border-surface-container-high text-body-md text-on-surface italic leading-relaxed">
                      “{activeReport.detail || "(Người học không để lại ghi chú thêm)"}”
                    </div>
                  </div>

                  {/* Bản xem trước Flashcard tại chỗ (In-line Peeker) */}
                  <ReportInlinePeeker deckId={activeReport.deckId} />

                  {/* Kết quả nếu đã xử lý */}
                  {activeReport.status !== "OPEN" && (
                    <div className="p-4 rounded-xl bg-surface-container border border-surface-container-high flex flex-col gap-1.5">
                      <div className="text-label-sm font-bold text-on-surface">Kết quả xử lý:</div>
                      {activeReport.action && (
                        <div>
                          <AdminStatusBadge
                            label={reportActionLabel(activeReport.action)}
                            tone={activeReport.action === "NONE" ? "neutral" : "warn"}
                          />
                        </div>
                      )}
                      {activeReport.resolutionNote && (
                        <div className="text-body-sm italic text-on-surface-variant">
                          “{activeReport.resolutionNote}”
                        </div>
                      )}
                      <div className="text-[11px] text-outline mt-1">
                        Xử lý bởi: {activeReport.resolvedByEmail} · {formatShort(activeReport.resolvedAt)}
                      </div>
                    </div>
                  )}
                </div>

                {/* Bảng phán quyết trực tiếp 1-Click (Khai tử modal che màn hình) */}
                {showActions && (
                  <ReportActionPad
                    key={activeReport.id}
                    report={activeReport}
                    onResolved={handleReportResolved}
                  />
                )}
              </div>
            ) : (
              <div className="p-12 text-center text-outline bg-surface-container-lowest rounded-2xl border border-dashed border-surface-container-high">
                Chọn một báo cáo ở danh sách bên trái để kiểm tra chi tiết.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Thanh thao tác hàng loạt nổi (Floating Bulk Action Bar) */}
      {selectedIds.length > 0 && showActions && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-surface-container-lowest border border-surface-container-high px-5 py-3 rounded-2xl shadow-md flex items-center gap-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 duration-200">
          <span className="text-body-sm font-semibold text-on-surface">
            Đã chọn <strong className="text-primary">{selectedIds.length}</strong> báo cáo
          </span>
          <div className="h-4 w-px bg-surface-container-high" />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkBusy}
              isLoading={bulkBusy}
              onClick={handleBulkDismiss}
            >
              Bỏ qua tất cả đã chọn
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={bulkBusy}
              onClick={() => setSelectedIds([])}
            >
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}

      {/* Phân trang: Mặc định 10 dòng, có dropdown chọn 10/20/50 */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="báo cáo"
        />
      )}

      {/* Modal xử lý dự phòng cho chế độ Bảng */}
      <ResolveReportModal
        key={selected?.id ?? "none"}
        report={selected}
        onClose={() => setSelected(null)}
        onDone={(text) => {
          setFlash({ ok: true, text });
          setRetry((n) => n + 1);
        }}
      />

      {/* Modal trợ giúp phím tắt (?) */}
      <ReportKeyboardHelpModal
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
      />
    </section>
  );
};

/** Báo cáo: bộ thẻ | từ điển (?source=dict). */
export const AdminReportsPage: React.FC = () => {
  const [params] = useSearchParams();
  const dict = params.get("source") === "dict";
  return (
    <div className="flex flex-col gap-space-md">
      <nav aria-label="Nguồn báo cáo" className="flex gap-1.5 p-1 bg-surface-container-low rounded-xl w-fit border border-surface-container-high">
        {[
          { to: "/admin/reports", label: "Bộ thẻ học", icon: "style", active: !dict },
          { to: "/admin/reports?source=dict", label: "Từ điển", icon: "dictionary", active: dict },
        ].map((t) => (
          <Link
            key={t.to}
            to={t.to}
            aria-current={t.active ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors ${
              t.active
                ? "bg-surface-container-lowest text-primary shadow-xs"
                : "text-on-surface-variant hover:bg-surface-container"
            }`}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">{t.icon}</span>
            {t.label}
          </Link>
        ))}
      </nav>
      {dict ? (
        <section className="flex flex-col gap-space-lg pb-space-xl">
          <AdminPageHeader
            title="Báo cáo từ điển"
            description="Báo lỗi mục từ (kèm đề xuất sửa) và báo cáo bình luận của người học."
          />
          <DictReportsPanel />
        </section>
      ) : (
        <DeckReportsPage />
      )}
    </div>
  );
};

export default AdminReportsPage;
