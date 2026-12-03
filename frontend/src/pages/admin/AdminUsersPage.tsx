import { SelectDropdown } from "@/components/ui/SelectDropdown";
import React, { useState, useRef, useEffect, useCallback } from "react";
import gsap from "gsap";
import { useGsap } from "@/features/admin/useGsap";
import { datedFileName } from "@/lib/dateFile";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/dialogContext";
import { useAsync } from "@/lib/useAsync";
import {
  fetchAdminUsers,
  fetchAdminStats,
  patchAdminUser,
  revokeUserSessions,
} from "@/services/adminService";
import {
  STAFF_ROLES,
  STAFF_ROLE_FILTER,
  adminAccountStatus,
  downloadCsv,
  fetchAllPages,
  formatShort,
  mergeStaffPage,
  stringToHslColor,
  stringToTextColor,
} from "@/features/admin/adminUtils";
import { getInitials } from "@/lib/textUtils";
import { AdminTableShell } from "@/features/admin/components/AdminTableShell";
import { Pager } from "@/features/admin/components/Pager";
import { AdminPageHeader } from "@/features/admin/components/AdminPageHeader";
import { AdminFilterBar, adminFieldClass, adminLabelClass } from "@/features/admin/components/AdminFilterBar";
import { AdminStatusBadge, RoleStatusBadge } from "@/features/admin/components/AdminStatusBadge";
import { AdminFlash, type AdminFlashMessage } from "@/features/admin/components/AdminFlash";
import { StatCard } from "@/features/admin/components/StatCard";
import { Customer360Drawer } from "@/features/admin/components/Customer360Drawer";
import { useAdminQuery, useDebouncedQueryParam } from "@/features/admin/useAdminQuery";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import type { AdminUserRow } from "@/types/api.types";

export const AdminUsersPage: React.FC = () => {
  // Mặc định 10 dòng / trang theo tiêu chuẩn UI/UX tối ưu viewport
  const q = useAdminQuery({ size: "10" });
  const pageSize = q.size || 10;
  const dialog = useDialog();

  const [draft, setDraft] = useDebouncedQueryParam(q, "q");
  const [retry, setRetry] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [flash, setFlash] = useState<AdminFlashMessage | null>(null);
  const selectionKey = `${q.page}|${q.size}|${q.key}`;
  const [selState, setSelState] = useState<{ key: string; ids: Set<number> }>({ key: selectionKey, ids: new Set() });
  const selectedIds = selState.key === selectionKey ? selState.ids : new Set<number>();
  const setSelectedIds = (next: Set<number> | ((prev: Set<number>) => Set<number>)) => {
    setSelState((prev) => {
      const cur = prev.key === selectionKey ? prev.ids : new Set<number>();
      return { key: selectionKey, ids: typeof next === "function" ? next(cur) : next };
    });
  };
  const [menuState, setMenuState] = useState<{ key: string; id: number | null }>({ key: selectionKey, id: null });
  const menuUserId = menuState.key === selectionKey ? menuState.id : null;
  const setMenuUserId = useCallback(
    (next: number | null | ((prev: number | null) => number | null)) => {
      setMenuState((prev) => {
        const cur = prev.key === selectionKey ? prev.id : null;
        return { key: selectionKey, id: typeof next === "function" ? next(cur) : next };
      });
    },
    [selectionKey]
  );
  const [drawerUserId, setDrawerUserId] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Đóng dropdown thao tác khi click ra ngoài
  useEffect(() => {
    if (menuUserId === null) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuUserId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuUserId, setMenuUserId]);

  // Tải thống kê người dùng cho 4 Metric KPI Cards
  const { data: statsData } = useAsync(() => fetchAdminStats(90), [retry]);

  // ?role=STAFF (tab "Đội ngũ Staff"): backend chỉ lọc một vai trò mỗi lần -> tải đủ ADMIN và SUPER_ADMIN rồi gộp
  const isStaffFilter = q.get("role") === STAFF_ROLE_FILTER;
  const baseFilter = () => ({
    q: q.get("q"),
    premium: q.get("premium"),
    locked: q.get("locked"),
    verified: q.get("verified"),
  });

  const fetchAllStaff = async () =>
    (
      await Promise.all(
        STAFF_ROLES.map((role) =>
          fetchAllPages((page, size) => fetchAdminUsers({ ...baseFilter(), role, page, size }))
        )
      )
    ).flat();

  const { data, loading, error } = useAsync(
    async () =>
      isStaffFilter
        ? mergeStaffPage(await fetchAllStaff(), q.page, pageSize)
        : fetchAdminUsers({ ...baseFilter(), role: q.get("role"), page: q.page, size: pageSize }),
    [q.key, retry, pageSize]
  );
  const users = data?.items ?? [];

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const rows = isStaffFilter
        ? mergeStaffPage(await fetchAllStaff(), 0, Number.MAX_SAFE_INTEGER).items
        : await fetchAllPages((page, size) => fetchAdminUsers({ ...baseFilter(), role: q.get("role"), page, size }));
      downloadCsv(
        datedFileName("nguoi-dung", "csv"),
        rows.map((u) => ({
          id: u.id,
          email: u.email,
          ten: u.fullName ?? "",
          vai_tro: u.role,
          premium: u.isPremium ? 1 : 0,
          khoa_tu: u.lockedAt ?? "",
          da_xoa: u.deleted ? 1 : 0,
          tao_luc: u.createdAt ?? "",
          so_bo_the: u.deckCount,
        }))
      );
    } finally {
      setExporting(false);
    }
  };

  const copyEmail = (id: number, email: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(email).then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 1500);
      });
    }
  };

  // Thao tác nhanh cho từng người dùng
  const toggleLockUser = async (u: AdminUserRow) => {
    const locking = !u.lockedAt;
    const ok = await dialog.confirm({
      title: locking ? `Khoá tài khoản ${u.email}?` : `Mở khoá ${u.email}?`,
      message: locking
        ? "Người này sẽ bị khoá và đăng xuất khỏi mọi thiết bị ngay lập tức."
        : "Người này có thể đăng nhập bình thường trở lại.",
      confirmLabel: locking ? "Khoá tài khoản" : "Mở khoá",
      tone: locking ? "danger" : "info",
      action: () =>
        patchAdminUser(u.id, {
          locked: locking,
          ...(locking ? { lockedReason: "Quản trị viên khoá tài khoản" } : {}),
        }),
    });
    if (ok) {
      setFlash({ ok: true, text: locking ? `Đã khoá ${u.email}` : `Đã mở khoá ${u.email}` });
      setRetry((n) => n + 1);
    }
  };

  const togglePremiumUser = async (u: AdminUserRow) => {
    const granting = !u.isPremium;
    const ok = await dialog.confirm({
      title: granting ? `Cấp gói Pro cho ${u.email}?` : `Thu hồi gói Pro của ${u.email}?`,
      message: granting
        ? "Tài khoản này sẽ được nâng cấp lên gói Pro không giới hạn thời hạn."
        : "Tài khoản này sẽ trở về gói Free mặc định.",
      confirmLabel: granting ? "Cấp Pro" : "Thu hồi gói",
      tone: granting ? "info" : "warning",
      action: () => patchAdminUser(u.id, { premium: granting }),
    });
    if (ok) {
      setFlash({ ok: true, text: granting ? `Đã cấp gói Pro cho ${u.email}` : `Đã thu hồi Pro của ${u.email}` });
      setRetry((n) => n + 1);
    }
  };

  const revokeSessions = async (u: AdminUserRow) => {
    const ok = await dialog.confirm({
      title: `Đăng xuất mọi thiết bị của ${u.email}?`,
      message: "Tất cả các phiên đăng nhập đang hoạt động của người này sẽ bị vô hiệu hoá.",
      confirmLabel: "Đăng xuất",
      tone: "warning",
      action: () => revokeUserSessions(u.id),
    });
    if (ok) {
      setFlash({ ok: true, text: `Đã huỷ mọi phiên đăng nhập của ${u.email}.` });
    }
  };

  // Bulk actions (Chọn nhiều)
  const toggleSelectOne = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected = users.length > 0 && users.every((u) => selectedIds.has(u.id));
  const toggleSelectAll = () => {
    if (allOnPageSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(users.map((u) => u.id)));
    }
  };

  const handleBulkLock = async () => {
    const ids = Array.from(selectedIds);
    const ok = await dialog.confirm({
      title: `Khoá ${ids.length} tài khoản đã chọn?`,
      message: "Tất cả các tài khoản này sẽ bị khoá và đăng xuất ngay lập tức.",
      confirmLabel: "Khoá tất cả",
      tone: "danger",
      action: async () => {
        await Promise.allSettled(
          ids.map((id) =>
            patchAdminUser(id, {
              locked: true,
              lockedReason: "Quản trị viên khoá hàng loạt",
            })
          )
        );
      },
    });
    if (ok) {
      setSelectedIds(new Set());
      setFlash({ ok: true, text: `Đã xử lý khoá ${ids.length} tài khoản.` });
      setRetry((n) => n + 1);
    }
  };

  const handleBulkUnlock = async () => {
    const ids = Array.from(selectedIds);
    const ok = await dialog.confirm({
      title: `Mở khoá ${ids.length} tài khoản đã chọn?`,
      message: "Tất cả các tài khoản này sẽ được phép đăng nhập lại bình thường.",
      confirmLabel: "Mở khoá tất cả",
      tone: "info",
      action: async () => {
        await Promise.allSettled(ids.map((id) => patchAdminUser(id, { locked: false })));
      },
    });
    if (ok) {
      setSelectedIds(new Set());
      setFlash({ ok: true, text: `Đã mở khoá ${ids.length} tài khoản.` });
      setRetry((n) => n + 1);
    }
  };

  const handleBulkExportCsv = () => {
    const selectedRows = users.filter((u) => selectedIds.has(u.id));
    downloadCsv(
      datedFileName("nguoi-dung-da-chon", "csv"),
      selectedRows.map((u) => ({
        id: u.id,
        email: u.email,
        ten: u.fullName ?? "",
        vai_tro: u.role,
        premium: u.isPremium ? 1 : 0,
        khoa_tu: u.lockedAt ?? "",
        da_xoa: u.deleted ? 1 : 0,
        tao_luc: u.createdAt ?? "",
        so_bo_the: u.deckCount,
      }))
    );
  };

  const currentRole = q.get("role");
  const currentPremium = q.get("premium");
  const currentLocked = q.get("locked");
  const currentVerified = q.get("verified");
  const hasFilters = Boolean(q.get("q") || currentRole || currentPremium || currentLocked || currentVerified);
  const isAllFilterActive = !currentRole && !currentPremium && !currentLocked && !currentVerified;

  const containerRef = useRef<HTMLElement>(null);
  useGsap(
    containerRef,
    () => {
      if (users.length > 0) {
        gsap.from(".admin-user-row", {
          opacity: 0,
          y: 8,
          duration: 0.35,
          stagger: 0.025,
          ease: "power2.out",
          clearProps: "all",
        });
      }
    },
    [users.length, q.page, q.size, q.key]
  );

  return (
    <section ref={containerRef} className="flex flex-col gap-space-lg pb-space-2xl">
      <AdminPageHeader
        title="Quản lý Người dùng"
        description="Tra cứu, quản trị tài khoản học viên, cấp gói Pro và kiểm soát quyền hạn Staff."
        actions={
          <div className="flex items-center gap-2">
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

      <AdminFlash message={flash} onClose={() => setFlash(null)} />

      {/* 4 Thẻ Thống kê nhanh (Metric KPI Cards) hỗ trợ click để lọc */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => q.set({ role: undefined, premium: undefined, locked: undefined, verified: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            isAllFilterActive
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Xem tất cả người dùng"
        >
          <StatCard
            label="Tổng người dùng"
            value={statsData?.users.total ?? (data?.total ?? 0)}
            sub="Tất cả tài khoản hệ thống"
            icon="group"
            tone="default"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ premium: "true", role: undefined, locked: undefined, verified: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            currentPremium === "true"
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Lọc học viên Pro"
        >
          <StatCard
            label="Học viên Pro"
            value={statsData?.users.premium ?? 0}
            sub="Đang sử dụng gói Premium"
            icon="star"
            tone="success"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ locked: "true", premium: undefined, role: undefined, verified: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error ${
            currentLocked === "true"
              ? "ring-2 ring-error ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Lọc tài khoản bị khoá"
        >
          <StatCard
            label="Đang bị khoá"
            value={statsData?.users.locked ?? 0}
            sub="Tài khoản bị hạn chế"
            icon="lock"
            tone="warn"
          />
        </button>

        <button
          type="button"
          onClick={() => q.set({ role: STAFF_ROLE_FILTER, premium: undefined, locked: undefined, verified: undefined })}
          className={`text-left rounded-2xl transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            currentRole === STAFF_ROLE_FILTER
              ? "ring-2 ring-primary ring-offset-2 ring-offset-background shadow-xs"
              : "opacity-85 hover:opacity-100"
          }`}
          title="Lọc đội ngũ Staff"
        >
          <StatCard
            label="Đội ngũ Staff"
            value={statsData?.users.staffPendingSetup !== undefined ? "Admin / Staff" : "Staff"}
            sub="Quản trị & Kiểm duyệt"
            icon="shield"
            tone="default"
          />
        </button>
      </div>

      {/* Dải nút lọc nhanh (Quick Preset Filters) */}
      <div className="flex items-center gap-1.5 p-1 bg-surface-container-low rounded-xl border border-surface-container-high w-fit flex-wrap">
        <button
          type="button"
          onClick={() => q.set({ role: undefined, premium: undefined, locked: undefined, verified: undefined })}
          className={`px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer ${
            isAllFilterActive
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Tất cả người dùng
        </button>
        <button
          type="button"
          onClick={() => q.set({ premium: "true", role: undefined, locked: undefined, verified: undefined })}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer ${
            currentPremium === "true"
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-warning">star</span>
          <span>Học viên Pro</span>
        </button>
        <button
          type="button"
          onClick={() => q.set({ locked: "true", premium: undefined, role: undefined, verified: undefined })}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer ${
            currentLocked === "true"
              ? "bg-surface-container-lowest text-error shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">lock</span>
          <span>Đang bị khoá</span>
        </button>
        <button
          type="button"
          onClick={() => q.set({ role: STAFF_ROLE_FILTER, premium: undefined, locked: undefined, verified: undefined })}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer ${
            currentRole === STAFF_ROLE_FILTER
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">shield</span>
          <span>Đội ngũ Staff</span>
        </button>
        <button
          type="button"
          onClick={() => q.set({ verified: "false", role: undefined, premium: undefined, locked: undefined })}
          title="Tài khoản đã đăng ký nhưng chưa bấm link xác thực email"
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-body-sm font-semibold transition-colors cursor-pointer whitespace-nowrap active:opacity-80 disabled:opacity-50 ${
            currentVerified === "false"
              ? "bg-surface-container-lowest text-primary shadow-xs"
              : "text-on-surface-variant hover:text-on-surface"
          }`}
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[16px]">mail</span>
          <span>Chưa xác thực</span>
        </button>
      </div>

      {/* Thanh tìm kiếm & bộ lọc chi tiết với Debounce */}
      <AdminFilterBar
        onSubmit={(e) => {
          e.preventDefault();
          q.set({ q: draft.trim() || undefined });
        }}
      >
        <div className="flex flex-col gap-1 w-full sm:w-72">
          <label className="text-label-sm text-outline font-semibold">Tìm kiếm</label>
          <div className="relative">
            <span
              aria-hidden="true"
              className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-outline select-none pointer-events-none"
            >
              search
            </span>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={100}
              className={`${adminFieldClass} w-full pl-8 pr-8`}
              placeholder="Tìm theo email, họ tên..."
            />
            {draft && (
              <button
                type="button"
                onClick={() => {
                  setDraft("");
                  q.set({ q: undefined });
                }}
                aria-label="Xoá tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer p-0.5 rounded transition-colors"
              >
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                  close
                </span>
              </button>
            )}
          </div>
        </div>

        <label className={adminLabelClass}>
          Vai trò
          <SelectDropdown
            value={q.get("role")}
            onValueChange={(nextValue) => q.set({ role: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả vai trò</option>
            <option value={STAFF_ROLE_FILTER}>Toàn bộ staff (Admin + Super admin)</option>
            {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </SelectDropdown>
        </label>

        <label className={adminLabelClass}>
          Gói cước
          <SelectDropdown
            value={q.get("premium")}
            onValueChange={(nextValue) => q.set({ premium: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả gói</option>
            <option value="true">Premium (Pro)</option>
            <option value="false">Miễn phí (Free)</option>
          </SelectDropdown>
        </label>

        <label className={adminLabelClass}>
          Trạng thái
          <SelectDropdown
            value={q.get("locked")}
            onValueChange={(nextValue) => q.set({ locked: nextValue || undefined })}
            className={adminFieldClass}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="true">Đang khoá</option>
            <option value="false">Bình thường</option>
          </SelectDropdown>
        </label>

        <div className="flex items-center gap-2">
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft("");
                q.set({ q: undefined, role: undefined, premium: undefined, locked: undefined, verified: undefined });
              }}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">restart_alt</span>
              Đặt lại
            </Button>
          )}
        </div>
      </AdminFilterBar>

      {/* Bảng danh sách người dùng được chuẩn hoá UI/UX */}
      <AdminTableShell
        caption="Danh sách người dùng"
        stickyActions
        loading={loading}
        error={error}
        empty={users.length === 0}
        emptyText="Không tìm thấy tài khoản nào khớp với điều kiện lọc."
        onRetry={() => setRetry((n) => n + 1)}
        statusText={data ? `${data.total.toLocaleString("vi-VN")} tài khoản học viên & staff` : undefined}
      >
        <thead>
          <tr>
            <th scope="col" className="w-10 px-3">
              <span className="sr-only">Chọn tất cả</span>
              <input
                type="checkbox"
                checked={allOnPageSelected}
                onChange={toggleSelectAll}
                aria-label="Chọn tất cả người dùng trên trang này"
                className="w-4 h-4 rounded text-primary border-outline-variant focus:ring-primary cursor-pointer align-middle"
              />
            </th>
            <th scope="col" className="w-14 text-center">ID</th>
            <th scope="col">Học viên</th>
            <th scope="col">Vai trò</th>
            <th scope="col">Trạng thái</th>
            <th scope="col">Gói dịch vụ</th>
            <th scope="col" className="text-center">Bộ thẻ</th>
            <th scope="col">Ngày gia nhập</th>
            <th scope="col" className="w-32 text-right">
              <span className="sr-only">Thao tác</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const isCopied = copiedId === u.id;
            const initials = getInitials(u.fullName || u.email);
            const avatarBg = stringToHslColor(u.email);
            const avatarColor = stringToTextColor(u.email);
            const isSelected = selectedIds.has(u.id);
            const accStatus = adminAccountStatus(u);

            return (
              <tr
                key={u.id}
                className={`admin-user-row transition-colors group ${
                  isSelected ? "bg-primary/5 hover:bg-primary/10" : "hover:bg-surface-container-low/50"
                }`}
              >
                {/* Checkbox chọn dòng */}
                <td className="px-3">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectOne(u.id)}
                    aria-label={`Chọn người dùng ${u.email}`}
                    className="w-4 h-4 rounded text-primary border-outline-variant focus:ring-primary cursor-pointer align-middle"
                  />
                </td>

                {/* ID */}
                <td className="text-outline font-mono text-label-sm text-center">{u.id}</td>

                {/* Học viên: Tên in đậm + Email kèm copy */}
                <td>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setDrawerUserId(u.id)}
                      className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-label-sm shrink-0 select-none shadow-2xs hover:scale-105 transition-transform cursor-pointer"
                      style={{ backgroundColor: avatarBg, color: avatarColor }}
                      aria-label={`Xem hồ sơ của ${u.fullName || u.email}`}
                    >
                      {initials}
                    </button>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold text-on-surface">
                        <button
                          type="button"
                          onClick={() => setDrawerUserId(u.id)}
                          className="hover:underline truncate hover:text-primary cursor-pointer text-left font-semibold text-on-surface"
                          title="Bấm để xem nhanh hồ sơ 360°"
                        >
                          {u.fullName || u.email}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => copyEmail(u.id, u.email, e)}
                          title={isCopied ? "Đã sao chép email!" : "Sao chép email"}
                          aria-label={`Sao chép email ${u.email}`}
                          className="text-outline hover:text-on-surface p-0.5 rounded hover:bg-surface-container cursor-pointer transition-colors opacity-70 group-hover:opacity-100"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                            {isCopied ? "check" : "content_copy"}
                          </span>
                        </button>
                      </div>
                      <div className="text-on-surface-variant text-label-sm truncate">
                        {u.fullName ? (
                          <span>{u.email}</span>
                        ) : (
                          <span className="italic text-outline">Chưa đặt họ tên</span>
                        )}
                      </div>
                    </div>
                  </div>
                </td>

                {/* Cột Vai trò thuần tuý */}
                <td>
                  <RoleStatusBadge role={u.role} />
                </td>

                {/* Cột Trạng thái riêng biệt */}
                <td>
                  {accStatus === "deleted" ? (
                    <AdminStatusBadge label="Đã xoá" tone="neutral" icon="person_off" />
                  ) : u.lockedAt ? (
                    <AdminStatusBadge label="Đang khoá" tone="error" icon="lock" />
                  ) : u.emailVerified === false ? (
                    <AdminStatusBadge label="Chưa xác thực" tone="warn" icon="mark_email_unread" />
                  ) : (
                    <AdminStatusBadge label="Hoạt động" tone="success" icon="check_circle" />
                  )}
                </td>

                {/* Gói dịch vụ */}
                <td>
                  {u.role === "USER" ? (
                    u.isPremium ? (
                      <AdminStatusBadge label="Pro" tone="info" icon="star" />
                    ) : (
                      <span className="text-on-surface-variant text-label-sm font-medium">Free</span>
                    )
                  ) : (
                    <span className="text-outline text-xs">N/A</span>
                  )}
                </td>

                {/* Bộ thẻ */}
                <td className="text-center">
                  {u.role === "USER" ? (
                    <Link
                      to={`/admin/decks?ownerId=${u.id}`}
                      title="Xem các bộ thẻ của người dùng này"
                      className="inline-flex items-center gap-1 font-mono font-semibold text-primary hover:underline"
                    >
                      <span>{u.deckCount}</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                        open_in_new
                      </span>
                    </Link>
                  ) : (
                    <span className="text-outline text-xs">N/A</span>
                  )}
                </td>

                {/* Ngày gia nhập */}
                <td className="text-on-surface-variant text-label-sm whitespace-nowrap">
                  {formatShort(u.createdAt)}
                </td>

                {/* Cột Thao tác: Xem nhanh 360° + Chi tiết + Action menu */}
                <td className="text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDrawerUserId(u.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-primary/30 bg-primary/5 hover:bg-primary/10 text-body-sm font-semibold text-primary transition-colors cursor-pointer"
                      title="Xem nhanh hồ sơ 360° (ngăn trượt)"
                    >
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">visibility</span>
                      <span>Xem nhanh</span>
                    </button>

                    <Link
                      to={`/admin/users/${u.id}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container hover:border-primary text-body-sm font-medium text-on-surface-variant hover:text-primary transition-colors"
                      title="Mở toàn màn hình trang chi tiết người dùng"
                    >
                      <span className="hidden sm:inline">Chi tiết</span>
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px]">chevron_right</span>
                    </Link>

                    {/* Action Menu (3 chấm) */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuUserId(menuUserId === u.id ? null : u.id);
                        }}
                        aria-label="Tuỳ chọn thêm"
                        className="p-1 rounded-lg border border-outline-variant hover:bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer transition-colors"
                      >
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">more_vert</span>
                      </button>

                      {menuUserId === u.id && (
                        <div
                          ref={menuRef}
                          className="absolute right-0 top-full mt-1 w-52 py-1.5 rounded-xl border border-surface-container-high bg-surface-container-lowest shadow-lg z-20 flex flex-col text-left"
                        >
                          <button
                            type="button"
                            className="flex items-center gap-2 px-3 py-1.5 text-body-sm text-primary font-semibold hover:bg-surface-container cursor-pointer whitespace-nowrap active:opacity-80 disabled:opacity-50"
                            onClick={() => {
                              setMenuUserId(null);
                              setDrawerUserId(u.id);
                            }}
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">visibility</span>
                            <span>Hồ sơ 360°</span>
                          </button>

                          <Link
                            to={`/admin/users/${u.id}`}
                            className="flex items-center gap-2 px-3 py-1.5 text-body-sm text-on-surface hover:bg-surface-container whitespace-nowrap"
                            onClick={() => setMenuUserId(null)}
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-outline">open_in_new</span>
                            <span>Trang chi tiết đầy đủ</span>
                          </Link>

                          {u.role === "USER" && (
                            <Link
                              to={`/admin/decks?ownerId=${u.id}`}
                              className="flex items-center gap-2 px-3 py-1.5 text-body-sm text-on-surface hover:bg-surface-container whitespace-nowrap"
                              onClick={() => setMenuUserId(null)}
                            >
                              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-outline">style</span>
                              <span>Xem {u.deckCount} bộ thẻ</span>
                            </Link>
                          )}

                          <div className="my-1 border-t border-surface-container-high" />

                          {/* Cấp / Thu hồi Pro */}
                          {u.role === "USER" && !u.deleted && (
                            <button
                              type="button"
                              className="flex items-center gap-2 px-3 py-1.5 text-body-sm text-on-surface hover:bg-surface-container cursor-pointer whitespace-nowrap"
                              onClick={() => {
                                setMenuUserId(null);
                                void togglePremiumUser(u);
                              }}
                            >
                              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-warning">star</span>
                              <span>{u.isPremium ? "Huỷ gói Pro" : "Cấp gói Pro"}</span>
                            </button>
                          )}

                          {/* Khoá / Mở khoá */}
                          {!u.deleted && (
                            <button
                              type="button"
                              className={`flex items-center gap-2 px-3 py-1.5 text-body-sm hover:bg-surface-container cursor-pointer whitespace-nowrap ${
                                u.lockedAt ? "text-secondary" : "text-error"
                              }`}
                              onClick={() => {
                                setMenuUserId(null);
                                void toggleLockUser(u);
                              }}
                            >
                              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                                {u.lockedAt ? "lock_open" : "lock"}
                              </span>
                              <span>{u.lockedAt ? "Mở khoá tài khoản" : "Khoá tài khoản"}</span>
                            </button>
                          )}

                          {/* Đăng xuất mọi phiên */}
                          <button
                            type="button"
                            className="flex items-center gap-2 px-3 py-1.5 text-body-sm text-on-surface hover:bg-surface-container cursor-pointer whitespace-nowrap active:opacity-80 disabled:opacity-50"
                            onClick={() => {
                              setMenuUserId(null);
                              void revokeSessions(u);
                            }}
                          >
                            <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-outline">logout</span>
                            <span>Đăng xuất phiên</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </AdminTableShell>

      {/* Phân trang nâng cao: Mặc định 10 dòng, có dropdown chọn 10/20/50, nhảy trang và hiển thị số lượng */}
      {data && (
        <Pager
          page={data.page}
          size={data.size}
          total={data.total}
          onPage={q.setPage}
          onSizeChange={q.setSize}
          sizeOptions={[10, 20, 50]}
          itemLabel="người dùng"
        />
      )}

      {/* Floating Action Bar khi chọn hàng loạt */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 bg-surface-container-highest/95 backdrop-blur-md border border-surface-container-high px-5 py-3 rounded-2xl shadow-md flex items-center gap-4 flex-wrap motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-2 font-semibold text-body-sm text-on-surface">
            <span className="w-2.5 h-2.5 rounded-full bg-primary" />
            <span>
              Đã chọn <strong className="text-primary">{selectedIds.size}</strong> người dùng
            </span>
          </div>

          <div className="h-4 w-px bg-outline-variant hidden sm:block" />

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBulkLock}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-error">lock</span>
              Khoá đã chọn
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBulkUnlock}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-secondary">lock_open</span>
              Mở khoá đã chọn
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleBulkExportCsv}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[16px]">download</span>
              Xuất CSV ({selectedIds.size})
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(new Set())}
            >
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}

      {/* Slide-over Customer 360° Drawer */}
      <Customer360Drawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
        onUserUpdated={() => setRetry((n) => n + 1)}
        onFlash={setFlash}
      />
    </section>
  );
};

export default AdminUsersPage;
