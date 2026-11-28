import React, { useState, useRef } from "react";
import gsap from "gsap";
import { useGsap } from "@/features/admin/useGsap";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/useAuth";
import { useAsync } from "@/lib/useAsync";
import { atLeast } from "@/lib/roles";
import { fetchAppeals } from "@/services/adminService";
import { formatShort } from "@/features/admin/adminUtils";
import {
  APPEAL_STATUS_LABELS,
  appealLockLabel,
  parseAppealStatus,
  type AppealStatusKey,
} from "@/features/admin/moderationUtils";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { AdminTableShell } from "@/features/admin/components/AdminTableShell";
import { AdminStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { BreakableEmail } from "@/features/admin/components/BreakableEmail";
import { AdminStatusTabs } from "@/features/admin/components/AdminStatusTabs";
import { AdminFlash, type AdminFlashMessage } from "@/features/admin/components/AdminFlash";
import { ResolveAppealModal } from "@/features/admin/components/ResolveAppealModal";
import { AppealReason } from "@/features/admin/components/AppealReason";
import { StatCard } from "@/features/admin/components/StatCard";
import { Pager } from "@/features/admin/components/Pager";
import { useAdminQuery } from "@/features/admin/useAdminQuery";
import { useAdminQueues } from "@/features/admin/useAdminQueues";
import type { AccountAppeal } from "@/types/adminModeration.types";

const TAB_ICONS: Record<AppealStatusKey, string> = {
  OPEN: "mark_email_unread",
  RESOLVED: "check_circle",
  DISMISSED: "cancel",
};

export const AdminAppealsPage: React.FC = () => {
  // Mặc định 10 khiếu nại / trang
  const q = useAdminQuery({ status: "OPEN", size: "10" });
  const pageSize = q.size || 10;
  const status = parseAppealStatus(q.get("status"));
  const { userProfile } = useAuth();
  const canAct = atLeast(userProfile?.role, "ADMIN");
  const [retry, setRetry] = useState(0);
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<AccountAppeal | null>(null);
  const [flash, setFlash] = useState<AdminFlashMessage | null>(null);

  const { data, loading, error } = useAsync(
    () => fetchAppeals({ status, page: q.page, size: pageSize }),
    [q.key, retry, pageSize],
    reload
  );

  // Số khiếu nại mở từ hàng đợi AdminLayout
  const { queues } = useAdminQueues();
  const rows = data?.items ?? [];
  const openCount = status === "OPEN" ? (data?.total ?? null) : (queues?.openAppeals ?? null);

  const containerRef = useRef<HTMLElement>(null);
  useGsap(
    containerRef,
    () => {
      if (rows.length > 0) {
        gsap.from(".admin-appeal-row", {
          opacity: 0,
          y: 8,
          duration: 0.35,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "all",
        });
      }
    },
    [rows.length, q.page, q.size, q.key]
  );

  return (
    <section ref={containerRef} className="flex flex-col gap-space-lg pb-space-xl">
      <AdminPageHeader
        title="Khiếu nại tài khoản"
        description="Người dùng bị khoá gửi khiếu nại từ trang đăng nhập; xem xét lý do khoá và quyết định mở khoá hay giữ nguyên."
      />

      {/* 3 Thẻ KPI Thống kê Khiếu nại */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => q.set({ status: "OPEN" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 ${
            status === "OPEN"
              ? "ring-2 ring-error ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem khiếu nại đang chờ xử lý"
        >
          <StatCard
            label="Chờ xem xét"
            value={openCount ?? 0}
            sub="Khiếu nại tài khoản bị khoá"
            icon="mark_email_unread"
            tone={(openCount ?? 0) > 0 ? "warn" : "default"}
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ status: "RESOLVED" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 ${
            status === "RESOLVED"
              ? "ring-2 ring-secondary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem khiếu nại đã giải quyết"
        >
          <StatCard
            label="Đã giải quyết"
            value={status === "RESOLVED" ? (data?.total ?? 0) : "Đã xử lý"}
            sub="Đã mở khoá hoặc giữ khoá"
            icon="check_circle"
            tone="success"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ status: "DISMISSED" })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 ${
            status === "DISMISSED"
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem khiếu nại đã từ chối"
        >
          <StatCard
            label="Đã từ chối"
            value={status === "DISMISSED" ? (data?.total ?? 0) : "Từ chối"}
            sub="Bác bỏ yêu cầu khiếu nại"
            icon="cancel"
            tone="default"
          />
        </button>
      </div>

      <AdminStatusTabs
        label="Trạng thái khiếu nại"
        active={status}
        hrefFor={(s) => `/admin/appeals?status=${s}`}
        tabs={(Object.keys(APPEAL_STATUS_LABELS) as AppealStatusKey[]).map((s) => ({
          key: s,
          label: APPEAL_STATUS_LABELS[s],
          icon: TAB_ICONS[s],
          count: s === "OPEN" ? openCount : s === status ? (data?.total ?? null) : null,
          urgent: s === "OPEN",
        }))}
      />

      <AdminFlash message={flash} onClose={() => setFlash(null)} />

      <AdminTableShell
        caption={`Khiếu nại ${APPEAL_STATUS_LABELS[status].toLowerCase()}`}
        stickyActions={status === "OPEN"}
        loading={loading}
        error={error}
        empty={rows.length === 0}
        emptyText={status === "OPEN" ? "Không có khiếu nại nào đang chờ xử lý." : "Không có khiếu nại nào."}
        onRetry={() => setRetry((n) => n + 1)}
        statusText={data ? `${data.total.toLocaleString("vi-VN")} khiếu nại` : undefined}
      >
        <thead>
          <tr>
            <th scope="col" className="w-36">Gửi lúc</th>
            <th scope="col">Email</th>
            <th scope="col">Tài khoản</th>
            <th
              scope="col"
              title="Lý do khoá lúc người dùng gửi khiếu nại, không đổi khi tài khoản được mở / khoá lại."
            >
              Lý do khoá
            </th>
            <th scope="col" className="min-w-[240px]">Nội dung khiếu nại</th>
            {status === "OPEN" ? (
              <th scope="col" className="w-24 text-right">
                <span className="sr-only">Thao tác</span>
              </th>
            ) : (
              <th scope="col">Kết quả</th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr
              key={a.id}
              onClick={() => setSelected(a)}
              className="admin-appeal-row hover:bg-surface-container-low/60 transition-colors cursor-pointer"
            >
              <td className="whitespace-nowrap text-label-sm text-on-surface-variant">
                <div className="flex items-center gap-1">
                  <span aria-hidden="true" className="material-symbols-outlined text-[14px] text-outline">schedule</span>
                  <span>{formatShort(a.createdAt)}</span>
                </div>
              </td>
              <td className="font-semibold break-words" onClick={(e) => e.stopPropagation()}>
                {a.userId != null ? (
                  <Link to={`/admin/users/${a.userId}`} className="text-primary hover:underline" title="Xem thông tin tài khoản">
                    <BreakableEmail email={a.email} />
                  </Link>
                ) : (
                  <BreakableEmail email={a.email} />
                )}
              </td>
              <td>
                <AdminStatusBadge
                  label={appealLockLabel(a)}
                  tone={a.userLocked ? "error" : a.userId == null ? "neutral" : "success"}
                  icon={a.userLocked ? "lock" : a.userId == null ? "person_off" : "lock_open"}
                />
              </td>
              <td className="text-on-surface-variant break-words max-w-[220px]">
                <AppealReason appeal={a} />
              </td>
              <td>
                <div className="bg-surface-container-low/40 p-2 rounded-lg border border-surface-container-high/40 text-body-sm leading-relaxed max-w-md">
                  <p className="whitespace-pre-line break-words line-clamp-4" title={a.message}>
                    “{a.message}”
                  </p>
                </div>
              </td>
              {status === "OPEN" ? (
                <td className="text-right" onClick={(e) => e.stopPropagation()}>
                  {canAct && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => setSelected(a)}
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">gavel</span>
                      Xử lý
                    </Button>
                  )}
                </td>
              ) : (
                <td className="text-body-sm text-on-surface-variant min-w-[180px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {a.status === "RESOLVED" && a.action && (
                        <div className="mb-0.5">
                          <AdminStatusBadge
                            label={a.action === "UNLOCK" ? "Đã mở khoá" : "Giữ khoá"}
                            tone={a.action === "UNLOCK" ? "success" : "warn"}
                            icon={a.action === "UNLOCK" ? "lock_open" : "lock"}
                          />
                        </div>
                      )}
                      {a.status === "DISMISSED" && (
                        <div className="mb-0.5">
                          <AdminStatusBadge label="Đã từ chối" tone="neutral" icon="cancel" />
                        </div>
                      )}
                      {a.resolutionNote && (
                        <div className="italic text-label-sm line-clamp-2 break-words text-on-surface">“{a.resolutionNote}”</div>
                      )}
                      <div className="text-label-sm text-outline mt-0.5">
                        {a.resolvedByEmail ?? "—"} · {formatShort(a.resolvedAt)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelected(a);
                      }}
                      title="Xem hồ sơ đối chiếu hai phía"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">visibility</span>
                      <span>Hồ sơ</span>
                    </Button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </AdminTableShell>

      {/* Phân trang: Mặc định 10 dòng, có dropdown chọn 10/20/50 và nhảy trang */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="khiếu nại"
        />
      )}

      {/* Modal xử lý & xem hồ sơ khiếu nại (Dual-Column Case View) */}
      <ResolveAppealModal
        key={selected?.id ?? "none"}
        appeal={selected}
        viewerRole={userProfile?.role}
        readOnly={status !== "OPEN"}
        onClose={() => setSelected(null)}
        onDone={(text) => {
          setFlash({ ok: true, text });
          setReload((n) => n + 1);
        }}
      />
    </section>
  );
};

export default AdminAppealsPage;
