import React, { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useAsync } from "@/lib/useAsync";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { extractErrorMessage } from "@/services/apiClient";
import { dismissAppeal, fetchAdminUser, resolveAppeal } from "@/services/adminService";
import type { AccountAppeal, AppealAction } from "@/types/adminModeration.types";
import {
  REVIEW_NOTE_MAX,
  appealActionState,
  appealWithAccount,
  appealLockLabel,
} from "../moderationUtils";
import { formatShort } from "../adminUtils";
import { adminFieldClass } from "./AdminFilterBar";
import { AppealReason } from "./AppealReason";
import { AdminStatusBadge } from "./AdminStatusBadge";

interface ResolveAppealModalProps {
  appeal: AccountAppeal | null;
  viewerRole: string | null | undefined;
  readOnly?: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

const DECISION_TEMPLATES: Array<{
  label: string;
  icon: string;
  action: AppealAction;
  note: string;
  tone: "success" | "warn" | "error" | "neutral";
}> = [
  {
    label: "Cảnh cáo lần đầu & Mở khoá",
    icon: "lock_open",
    action: "UNLOCK",
    note: "Cảnh cáo vi phạm lần đầu. Tài khoản đã được khôi phục, vui lòng tuân thủ quy tắc cộng đồng.",
    tone: "success",
  },
  {
    label: "Mở khoá thử thách (14 ngày)",
    icon: "timer",
    action: "UNLOCK",
    note: "Chấp thuận khiếu nại có điều kiện. Tài khoản đặt dưới chế độ giám sát 14 ngày, nếu tái phạm sẽ khoá vĩnh viễn.",
    tone: "warn",
  },
  {
    label: "Bác bỏ - Vi phạm nghiêm trọng",
    icon: "block",
    action: "NONE",
    note: "Bác bỏ khiếu nại do hành vi vi phạm điều khoản nghiêm trọng hoặc tái phạm nhiều lần. Quyết định khoá được giữ nguyên.",
    tone: "error",
  },
  {
    label: "Bác bỏ - Chưa đủ căn cứ",
    icon: "help_outline",
    action: "NONE",
    note: "Nội dung giải trình chưa cung cấp đủ bằng chứng chứng minh sự nhầm lẫn. Khiếu nại bị từ chối.",
    tone: "neutral",
  },
];

/**
 * Xử lý khiếu nại tài khoản theo kiến trúc Dual-Column Case View:
 * Cột trái: Hồ sơ & Bằng chứng hệ thống (Tài khoản, Lý do khoá, Lịch sử vi phạm).
 * Cột phải: Lời giải trình của học viên & Mẫu phán quyết nhanh (Decision Templates).
 */
export const ResolveAppealModal: React.FC<ResolveAppealModalProps> = ({
  appeal,
  viewerRole,
  readOnly = false,
  onClose,
  onDone,
}) => {
  const [choice, setChoice] = useState<AppealAction | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"resolve" | "dismiss" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const noteId = useId();
  const hintId = useId();

  const needLookup = !!appeal && appeal.userRole === undefined && appeal.userId != null;
  const target = useAsync(
    () => (needLookup && appeal?.userId != null ? fetchAdminUser(appeal.userId) : Promise.resolve(null)),
    [needLookup ? appeal?.userId : null]
  );

  if (!appeal) return null;

  const targetRole: string | null | undefined =
    appeal.userRole !== undefined ? appeal.userRole : !needLookup ? null : target.loading ? undefined : (target.data?.role ?? null);
  const current = appealWithAccount(appeal, target.data);
  const state = appealActionState(current, targetRole, viewerRole);
  const effective: AppealAction | null = choice === "UNLOCK" && !state.canUnlock ? null : choice;
  const isViewOnly = readOnly || appeal.status !== "OPEN";

  const run = async (kind: "resolve" | "dismiss") => {
    setBusy(kind);
    setError(null);
    try {
      const trimmed = note.trim() || undefined;
      if (kind === "resolve") {
        if (!effective) return;
        await resolveAppeal(appeal.id, { action: effective, note: trimmed });
        onDone(effective === "UNLOCK" ? `Đã mở khoá ${appeal.email}.` : `Đã giữ khoá ${appeal.email} và đóng khiếu nại.`);
      } else {
        await dismissAppeal(appeal.id, { note: trimmed });
        onDone(`Đã bỏ qua khiếu nại của ${appeal.email}.`);
      }
      onClose();
    } catch (e) {
      setError(extractErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const roleLabel = targetRole && targetRole in ROLE_LABELS ? ROLE_LABELS[targetRole as Role] : null;

  return (
    <Modal
      isOpen={!!appeal}
      onClose={onClose}
      title={`Hồ sơ khiếu nại #${appeal.id}`}
      subtitle={appeal.email}
      icon="gavel"
      size="3xl"
      closeOnBackdrop={!busy}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {isViewOnly ? (
            <Button variant="outline" size="sm" onClick={onClose}>
              Đóng hồ sơ
            </Button>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                disabled={!!busy}
                isLoading={busy === "dismiss"}
                onClick={() => void run("dismiss")}
              >
                Bỏ qua khiếu nại
              </Button>
              <Button variant="outline" size="sm" onClick={onClose} disabled={!!busy}>
                Huỷ
              </Button>
              <Button
                variant={effective === "UNLOCK" ? "secondary" : "primary"}
                size="sm"
                disabled={!!busy || !effective}
                isLoading={busy === "resolve"}
                onClick={() => void run("resolve")}
              >
                {effective === "UNLOCK"
                  ? "Mở khoá & đóng"
                  : effective === "NONE"
                  ? "Giữ khoá & đóng"
                  : "Chọn phán quyết"}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4 text-body-sm">
        {/* Dual-Column Case View */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Cột trái: Hồ sơ & Bằng chứng hệ thống */}
          <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low/70 border border-surface-container-high/60">
            <div className="flex items-center gap-2 font-semibold text-label-md text-on-surface border-b border-surface-container-high/50 pb-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">
                policy
              </span>
              <span>Bằng chứng & Hồ sơ hệ thống</span>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-body-sm">
              <dt className="text-outline font-medium">Tài khoản</dt>
              <dd className="min-w-0 break-all font-semibold">
                {appeal.userId != null ? (
                  <Link
                    to={`/admin/users/${appeal.userId}`}
                    className="text-primary hover:underline inline-flex items-center gap-1"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <span>{appeal.email}</span>
                    <span aria-hidden="true" className="material-symbols-outlined text-[14px]">
                      open_in_new
                    </span>
                  </Link>
                ) : (
                  <span>
                    {appeal.email} <span className="text-outline font-normal">(không còn tài khoản)</span>
                  </span>
                )}
              </dd>

              <dt className="text-outline font-medium">Vai trò</dt>
              <dd>
                <span className="font-medium text-on-surface">{roleLabel ?? "Học viên"}</span>
              </dd>

              <dt className="text-outline font-medium">Trạng thái</dt>
              <dd>
                <AdminStatusBadge
                  label={appealLockLabel(current)}
                  tone={current.userLocked ? "error" : appeal.userId == null ? "neutral" : "success"}
                  icon={current.userLocked ? "lock" : appeal.userId == null ? "person_off" : "lock_open"}
                />
              </dd>

              <dt className="text-outline font-medium">Lý do khoá</dt>
              <dd className="break-words font-medium text-error">
                <AppealReason appeal={current} />
              </dd>

              <dt className="text-outline font-medium">Gửi lúc</dt>
              <dd className="text-on-surface-variant font-mono text-label-sm">
                {formatShort(appeal.createdAt)}
              </dd>
            </dl>

            {/* Thông tin vi phạm bổ sung nếu có */}
            {target.data && (
              <div className="mt-2 pt-2 border-t border-surface-container-high/50 flex flex-col gap-1.5 text-label-sm">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>Vi phạm bình luận (30 ngày):</span>
                  <span
                    className={`font-semibold ${
                      (target.data.moderationBlocked30d ?? 0) > 0 ? "text-error" : "text-secondary"
                    }`}
                  >
                    {target.data.moderationBlocked30d ?? 0} lần
                  </span>
                </div>
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>Thiết bị đăng nhập:</span>
                  <span className="font-semibold text-on-surface">{target.data.activeSessions} online</span>
                </div>
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span>Số bộ thẻ / flashcard:</span>
                  <span className="font-semibold text-on-surface">
                    {target.data.deckCount} bộ ({target.data.cardCount} thẻ)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Cột phải: Lời giải trình của học viên & Kết quả */}
          <div className="flex flex-col gap-3 p-4 rounded-xl bg-surface-container-low/70 border border-surface-container-high/60">
            <div className="flex items-center gap-2 font-semibold text-label-md text-on-surface border-b border-surface-container-high/50 pb-2">
              <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-amber-500">
                record_voice_over
              </span>
              <span>Lời giải trình của học viên</span>
            </div>

            <div className="relative p-3.5 rounded-lg bg-surface-container-lowest border border-surface-container-high text-body-sm leading-relaxed overflow-y-auto max-h-56">
              <span
                aria-hidden="true"
                className="material-symbols-outlined absolute top-2 right-2 text-3xl text-outline/20 select-none pointer-events-none"
              >
                format_quote
              </span>
              <blockquote className="whitespace-pre-line break-words italic text-on-surface">
                “{appeal.message}”
              </blockquote>
            </div>

            {isViewOnly ? (
              <div className="mt-auto p-3 rounded-lg bg-surface-container-lowest border border-surface-container-high flex flex-col gap-1.5">
                <div className="text-label-sm font-semibold text-outline">Kết quả đã phán quyết</div>
                <div className="flex items-center gap-2">
                  {appeal.status === "RESOLVED" && appeal.action && (
                    <AdminStatusBadge
                      label={appeal.action === "UNLOCK" ? "Đã mở khoá" : "Giữ khoá"}
                      tone={appeal.action === "UNLOCK" ? "success" : "warn"}
                      icon={appeal.action === "UNLOCK" ? "lock_open" : "lock"}
                    />
                  )}
                  {appeal.status === "DISMISSED" && (
                    <AdminStatusBadge label="Đã từ chối / Bỏ qua" tone="neutral" icon="cancel" />
                  )}
                </div>
                {appeal.resolutionNote && (
                  <p className="text-body-sm italic break-words text-on-surface mt-1">
                    “{appeal.resolutionNote}”
                  </p>
                )}
                <div className="text-label-sm text-outline font-mono mt-1">
                  Xử lý bởi: {appeal.resolvedByEmail ?? "—"} ({formatShort(appeal.resolvedAt)})
                </div>
              </div>
            ) : (
              <div className="text-label-sm text-outline mt-auto flex items-center gap-1.5">
                <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-primary">
                  info
                </span>
                <span>Đối chiếu lời giải trình với lý do khoá hệ thống trước khi quyết định.</span>
              </div>
            )}
          </div>
        </div>

        {/* Phán quyết & Mẫu Decision Templates (chỉ khi OPEN và !isViewOnly) */}
        {!isViewOnly && (
          <div className="flex flex-col gap-3 pt-2 border-t border-surface-container-high/60">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-body-sm text-on-surface">
                Mẫu phán quyết nhanh (Decision Templates)
              </span>
              <span className="text-label-sm text-outline hidden sm:inline">
                Bấm để tự động điền quyết định & ghi chú
              </span>
            </div>

            {/* 4 Decision Template Chips */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DECISION_TEMPLATES.map((tmpl, idx) => {
                const isSelected = choice === tmpl.action && note === tmpl.note;
                const isDisabled = tmpl.action === "UNLOCK" && !state.canUnlock;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isDisabled || !!busy}
                    onClick={() => {
                      setChoice(tmpl.action);
                      setNote(tmpl.note);
                    }}
                    className={`p-2.5 rounded-xl border text-left text-body-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 flex items-start gap-2 cursor-pointer ${
                      isDisabled
                        ? "opacity-50 cursor-not-allowed border-outline-variant bg-surface-container-low"
                        : isSelected
                        ? "border-primary bg-primary/10 shadow-xs ring-1 ring-primary"
                        : "border-surface-container-high bg-surface-container-low/50 hover:bg-surface-container hover:border-outline"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${
                        tmpl.tone === "success"
                          ? "text-secondary"
                          : tmpl.tone === "error"
                          ? "text-error"
                          : tmpl.tone === "warn"
                          ? "text-amber-500"
                          : "text-outline"
                      }`}
                    >
                      {tmpl.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-label-md text-on-surface">{tmpl.label}</div>
                      <div className="text-label-sm text-on-surface-variant line-clamp-1 italic mt-0.5">
                        "{tmpl.note}"
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Hành động phán quyết Radio */}
            <fieldset className="flex flex-col gap-1.5 mt-1">
              <legend className="font-semibold text-body-sm mb-1 text-on-surface">Hành động phán quyết</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors ${
                    !state.canUnlock
                      ? "opacity-50 cursor-not-allowed border-outline-variant"
                      : effective === "UNLOCK"
                      ? "border-secondary bg-secondary/10 ring-1 ring-secondary cursor-pointer"
                      : "border-surface-container-high bg-surface-container-low/40 hover:bg-surface-container cursor-pointer"
                  }`}
                >
                  <input
                    type="radio"
                    name="appeal-action"
                    className="mt-1"
                    disabled={!state.canUnlock || !!busy}
                    checked={effective === "UNLOCK"}
                    onChange={() => setChoice("UNLOCK")}
                    aria-describedby={state.unlockHint ? hintId : undefined}
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-secondary">Mở khoá tài khoản</span>
                    <span className="block text-label-sm text-on-surface-variant">
                      Khôi phục quyền truy cập cho người dùng
                    </span>
                    {state.unlockHint && (
                      <span id={hintId} className="block text-label-sm text-error mt-0.5">
                        {state.unlockHint}
                      </span>
                    )}
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                    effective === "NONE"
                      ? "border-error bg-error/10 ring-1 ring-error"
                      : "border-surface-container-high bg-surface-container-low/40 hover:bg-surface-container"
                  }`}
                >
                  <input
                    type="radio"
                    name="appeal-action"
                    className="mt-1"
                    disabled={!!busy}
                    checked={effective === "NONE"}
                    onChange={() => setChoice("NONE")}
                  />
                  <div className="min-w-0">
                    <span className="font-semibold text-error">Giữ khoá tài khoản</span>
                    <span className="block text-label-sm text-on-surface-variant">
                      Đã xem xét và quyết định không mở khoá
                    </span>
                  </div>
                </label>
              </div>
            </fieldset>

            {/* Ghi chú */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <label htmlFor={noteId} className="font-semibold text-body-sm text-on-surface">
                  Ghi chú giải quyết (gửi cho học viên / lưu nhật ký)
                </label>
                <span className="text-label-sm text-outline font-mono">
                  {note.length} / {REVIEW_NOTE_MAX}
                </span>
              </div>
              <textarea
                id={noteId}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={REVIEW_NOTE_MAX}
                rows={3}
                disabled={!!busy}
                placeholder="Nhập ghi chú phản hồi hoặc chọn mẫu phía trên..."
                className={`${adminFieldClass} w-full`}
              />
            </div>

            {error && (
              <p role="alert" className="text-error font-medium text-body-sm">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
