import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useDialog } from "@/components/ui/dialogContext";
import { useAsync } from "@/lib/useAsync";
import {
  fetchAdminUser,
  patchAdminUser,
  revokeUserSessions,
} from "@/services/adminService";
import {
  adminAccountStatus,
  formatShort,
  stringToHslColor,
  stringToTextColor,
} from "../adminUtils";
import { getInitials } from "@/lib/textUtils";
import { AdminStatusBadge, RoleStatusBadge } from "./AdminStatusBadge";
import type { AdminFlashMessage } from "./AdminFlash";

interface Customer360DrawerProps {
  userId: number | null;
  onClose: () => void;
  onUserUpdated?: () => void;
  onFlash?: (msg: AdminFlashMessage) => void;
}

/**
 * Slide-over Drawer xem nhanh hồ sơ 360° của học viên & staff:
 * - Tra cứu toàn diện thông tin học liệu, phiên đăng nhập, vi phạm AI.
 * - Thao tác trực tiếp (Cấp/Huỷ Pro, Khoá/Mở khoá, Đăng xuất phiên) mà không cần rời trang danh sách.
 */
export const Customer360Drawer: React.FC<Customer360DrawerProps> = ({
  userId,
  onClose,
  onUserUpdated,
  onFlash,
}) => {
  const dialog = useDialog();
  const [reload, setReload] = useState(0);
  const [copied, setCopied] = useState(false);

  // Lắng nghe phím Esc để đóng Drawer
  useEffect(() => {
    if (!userId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [userId, onClose]);

  const { data: user, loading, error } = useAsync(
    () => (userId ? fetchAdminUser(userId) : Promise.resolve(null)),
    [userId, reload]
  );

  if (!userId) return null;

  const handleCopy = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
    }
  };

  const handleToggleLock = async () => {
    if (!user) return;
    const locking = !user.lockedAt;
    const ok = await dialog.confirm({
      title: locking ? `Khoá tài khoản ${user.email}?` : `Mở khoá tài khoản ${user.email}?`,
      message: locking
        ? "Người này sẽ bị khoá và đăng xuất khỏi mọi thiết bị ngay lập tức."
        : "Người này có thể đăng nhập bình thường trở lại.",
      confirmLabel: locking ? "Khoá ngay" : "Mở khoá",
      tone: locking ? "danger" : "info",
      action: () =>
        patchAdminUser(user.id, {
          locked: locking,
          ...(locking ? { lockedReason: "Quản trị viên khoá tài khoản" } : {}),
        }),
    });
    if (ok) {
      onFlash?.({
        ok: true,
        text: locking ? `Đã khoá ${user.email}.` : `Đã mở khoá ${user.email}.`,
      });
      setReload((n) => n + 1);
      onUserUpdated?.();
    }
  };

  const handleTogglePremium = async () => {
    if (!user) return;
    const makingPro = !user.isPremium;
    const ok = await dialog.confirm({
      title: makingPro ? `Cấp gói Pro cho ${user.email}?` : `Huỷ gói Pro của ${user.email}?`,
      message: makingPro
        ? "Người dùng sẽ được nâng cấp lên gói Pro vĩnh viễn (hoặc đến khi thay đổi lại)."
        : "Người dùng sẽ chuyển về gói Miễn phí (Free).",
      confirmLabel: makingPro ? "Cấp gói Pro" : "Huỷ gói Pro",
      tone: makingPro ? "info" : "warning",
      action: () =>
        patchAdminUser(user.id, {
          premium: makingPro,
          premiumUntil: null,
        }),
    });
    if (ok) {
      onFlash?.({
        ok: true,
        text: makingPro ? `Đã nâng cấp ${user.email} lên Pro.` : `Đã hạ ${user.email} về Free.`,
      });
      setReload((n) => n + 1);
      onUserUpdated?.();
    }
  };

  const handleRevokeSessions = async () => {
    if (!user) return;
    const ok = await dialog.confirm({
      title: `Đăng xuất ${user.email} khỏi mọi thiết bị?`,
      message: "Toàn bộ phiên làm việc trên các trình duyệt/app sẽ bị huỷ bỏ ngay lập tức.",
      confirmLabel: "Đăng xuất tất cả",
      tone: "warning",
      action: () => revokeUserSessions(user.id),
    });
    if (ok) {
      onFlash?.({
        ok: true,
        text: `Đã huỷ phiên đăng nhập của ${user.email}.`,
      });
      setReload((n) => n + 1);
    }
  };

  const initials = user ? getInitials(user.fullName || user.email) : "U";
  const avatarBg = user ? stringToHslColor(user.email) : "#ccc";
  const avatarColor = user ? stringToTextColor(user.email) : "#000";
  const accStatus = user ? adminAccountStatus(user) : null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden" role="dialog" aria-modal="true" aria-label="Hồ sơ người dùng">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md sm:max-w-lg bg-surface-container-lowest border-l border-surface-container-high shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-surface-container-high bg-surface-container-low/40 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-primary">
                badge
              </span>
              <h2 className="font-bold text-title-md text-on-surface">Hồ sơ 360° Người dùng</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer transition-colors"
              aria-label="Đóng ngăn xem nhanh"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">
                close
              </span>
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-5">
            {loading ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-outline">
                <span aria-hidden="true" className="material-symbols-outlined text-4xl animate-spin">
                  progress_activity
                </span>
                <span className="text-body-sm font-medium">Đang tải hồ sơ 360°...</span>
              </div>
            ) : error || !user ? (
              <div className="p-4 rounded-xl bg-error/10 border border-error/20 text-error flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
                    error
                  </span>
                  <span>Không thể tải thông tin người dùng</span>
                </div>
                <p className="text-label-sm">{error || "Người dùng không tồn tại hoặc đã bị xoá hoàn toàn."}</p>
              </div>
            ) : (
              <>
                {/* User Identity Card */}
                <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-container-high flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="w-14 h-14 rounded-full flex items-center justify-center font-bold text-title-md shrink-0 shadow-sm"
                      style={{ backgroundColor: avatarBg, color: avatarColor }}
                    >
                      {initials}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-title-sm text-on-surface truncate">
                          {user.fullName || "Chưa đặt họ tên"}
                        </span>
                        <span className="font-mono text-label-xs px-1.5 py-0.5 rounded bg-surface-container-high text-outline">
                          #{user.id}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 mt-0.5 text-on-surface-variant text-body-sm">
                        <span className="truncate">{user.email}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(user.email)}
                          title={copied ? "Đã sao chép email!" : "Sao chép email"}
                          className="text-outline hover:text-on-surface p-0.5 rounded hover:bg-surface-container-high transition-colors"
                        >
                          <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                            {copied ? "check" : "content_copy"}
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <RoleStatusBadge role={user.role} />
                        {accStatus === "deleted" ? (
                          <AdminStatusBadge label="Đã xoá" tone="neutral" icon="person_off" />
                        ) : user.lockedAt ? (
                          <AdminStatusBadge label="Đang khoá" tone="error" icon="lock" />
                        ) : user.emailVerified === false ? (
                          <AdminStatusBadge label="Chưa xác thực" tone="warn" icon="mark_email_unread" />
                        ) : (
                          <AdminStatusBadge label="Hoạt động" tone="success" icon="check_circle" />
                        )}
                        {user.role === "USER" && (
                          user.isPremium ? (
                            <AdminStatusBadge label="Pro" tone="info" icon="star" />
                          ) : (
                            <span className="text-label-sm font-semibold text-outline px-2 py-0.5 rounded-full bg-surface-container">Free</span>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Cảnh báo khoá tài khoản nếu có */}
                  {user.lockedAt && (
                    <div className="p-3 rounded-xl bg-error/10 border border-error/20 flex flex-col gap-1 text-label-sm">
                      <div className="flex items-center gap-1.5 font-bold text-error">
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                          lock
                        </span>
                        <span>Tài khoản đang bị khoá</span>
                      </div>
                      <p className="text-on-surface-variant">
                        Lý do: <strong className="text-on-surface">{user.lockedReason || "Không ghi rõ lý do"}</strong>
                      </p>
                      <span className="text-outline font-mono text-label-xs">
                        Thời điểm: {formatShort(user.lockedAt)}
                      </span>
                    </div>
                  )}
                </div>

                {/* 4 Chỉ số KPI Hoạt động */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1 text-label-sm text-outline">
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">
                        style
                      </span>
                      <span>Học liệu</span>
                    </div>
                    <div className="text-title-sm font-bold text-on-surface">
                      {user.cardCount.toLocaleString("vi-VN")}{" "}
                      <span className="text-label-sm font-normal text-outline">thẻ</span>
                    </div>
                    <div className="text-label-xs text-on-surface-variant font-medium">
                      trong {user.deckCount} bộ flashcard
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1 text-label-sm text-outline">
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-secondary">
                        quiz
                      </span>
                      <span>Luyện thi</span>
                    </div>
                    <div className="text-title-sm font-bold text-on-surface">
                      {user.quizCount.toLocaleString("vi-VN")}{" "}
                      <span className="text-label-sm font-normal text-outline">lượt</span>
                    </div>
                    <div className="text-label-xs text-on-surface-variant font-medium">
                      bài kiểm tra trắc nghiệm
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1 text-label-sm text-outline">
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-amber-500">
                        smart_toy
                      </span>
                      <span>AI Bóc tách</span>
                    </div>
                    <div className="text-title-sm font-bold text-on-surface">
                      {user.extractionsToday}{" "}
                      <span className="text-label-sm font-normal text-outline">
                        / {user.extractionDailyLimit ?? 5} hôm nay
                      </span>
                    </div>
                    <div className="text-label-xs text-on-surface-variant font-medium">
                      Tổng {user.extractionCount} tác vụ
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1 text-label-sm text-outline">
                      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-info">
                        devices
                      </span>
                      <span>Thiết bị</span>
                    </div>
                    <div className="text-title-sm font-bold text-on-surface">
                      {user.activeSessions}{" "}
                      <span className="text-label-sm font-normal text-outline">phiên</span>
                    </div>
                    <div className="text-label-xs text-on-surface-variant font-medium">
                      đang trực tuyến
                    </div>
                  </div>
                </div>

                {/* Chi tiết học tập & hệ thống */}
                <div className="flex flex-col gap-2">
                  <h3 className="text-label-md font-bold text-outline uppercase tracking-wider">
                    Thông tin học tập & tài khoản
                  </h3>
                  <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-2 text-body-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-outline">Trình độ JLPT:</span>
                      <span className="font-semibold text-on-surface">
                        {user.jlptLevel ? (
                          <span className="px-2 py-0.5 rounded bg-primary/10 text-primary font-bold">
                            {user.jlptLevel}
                          </span>
                        ) : (
                          "Chưa thiết lập"
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-outline">Ôn tập lần cuối:</span>
                      <span className="font-mono text-label-sm text-on-surface">
                        {formatShort(user.lastReviewAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-outline">Ngày gia nhập:</span>
                      <span className="font-mono text-label-sm text-on-surface">
                        {formatShort(user.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-outline">Xác thực email:</span>
                      <span className="text-on-surface">
                        {user.emailVerified ? (
                          <span className="text-secondary font-semibold">✓ Đã xác thực</span>
                        ) : (
                          <span className="text-amber-500 font-semibold">Chưa xác thực</span>
                        )}
                      </span>
                    </div>

                    {user.isPremium && (
                      <div className="flex items-center justify-between pt-1 border-t border-surface-container-high/40">
                        <span className="text-outline">Hạn gói Pro:</span>
                        <span className="font-semibold text-primary">
                          {user.premiumUntil ? formatShort(user.premiumUntil) : "Vĩnh viễn"}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Kiểm duyệt & An toàn (Trust & Safety) */}
                <div className="flex flex-col gap-2">
                  <h3 className="text-label-md font-bold text-outline uppercase tracking-wider">
                    An toàn & Kiểm duyệt (Trust & Safety)
                  </h3>
                  <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-container-high/60 flex flex-col gap-2 text-body-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-outline">Vi phạm bình luận (30 ngày):</span>
                      <span
                        className={`font-bold ${
                          (user.moderationBlocked30d ?? 0) > 0 ? "text-error" : "text-secondary"
                        }`}
                      >
                        {user.moderationBlocked30d ?? 0} lần bị AI chặn
                      </span>
                    </div>

                    {user.commentLockedUntil && (
                      <div className="flex items-center justify-between text-error font-medium">
                        <span>Khoá bình luận đến:</span>
                        <span>{formatShort(user.commentLockedUntil)}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-outline">Yêu cầu đổi mật khẩu:</span>
                      <span className="font-semibold text-on-surface">
                        {user.mustChangePassword ? "Bắt buộc đổi" : "Bình thường"}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Footer Quick Actions */}
          {user && !user.deleted && (
            <div className="p-4 sm:p-5 border-t border-surface-container-high bg-surface-container-low/60 flex flex-col gap-2.5">
              <div className="grid grid-cols-2 gap-2">
                {user.role === "USER" && (
                  <Button
                    type="button"
                    variant={user.isPremium ? "outline" : "primary"}
                    size="sm"
                    onClick={handleTogglePremium}
                  >
                    <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-amber-500">
                      star
                    </span>
                    <span>{user.isPremium ? "Huỷ gói Pro" : "Cấp gói Pro"}</span>
                  </Button>
                )}

                <Button
                  type="button"
                  variant={user.lockedAt ? "outline" : "outline"}
                  size="sm"
                  onClick={handleToggleLock}
                  className={user.lockedAt ? "text-secondary hover:text-secondary" : "text-error hover:text-error"}
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    {user.lockedAt ? "lock_open" : "lock"}
                  </span>
                  <span>{user.lockedAt ? "Mở khoá tài khoản" : "Khoá tài khoản"}</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRevokeSessions}
                  title="Đăng xuất khỏi tất cả trình duyệt và ứng dụng"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-outline">
                    logout
                  </span>
                  <span>Đăng xuất thiết bị</span>
                </Button>

                <Link
                  to={`/admin/decks?ownerId=${user.id}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-outline-variant hover:border-primary bg-surface-container-lowest text-body-sm font-semibold text-primary transition-colors"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    style
                  </span>
                  <span>Xem {user.deckCount} bộ thẻ ↗</span>
                </Link>
              </div>

              <div className="pt-2 border-t border-surface-container-high/60 flex items-center justify-between">
                <Link
                  to={`/admin/users/${user.id}`}
                  className="inline-flex items-center gap-1 text-primary text-body-sm font-semibold hover:underline"
                >
                  <span>Mở trang chi tiết toàn diện</span>
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">
                    open_in_new
                  </span>
                </Link>

                <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                  Đóng ngăn
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
