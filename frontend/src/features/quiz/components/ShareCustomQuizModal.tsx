import React, { useId, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { useCopyToClipboard } from "@/lib/clipboard";
import { extractErrorMessage } from "@/services/apiClient";
import {
    fetchCustomQuizShareLink,
    fetchCustomQuizShares,
    revokeCustomQuizShareLink,
    rotateCustomQuizShareLink,
    shareCustomQuizByEmail,
    unshareCustomQuizUser,
} from "@/services/customQuizService";
import type { DeckMember } from "@/types/api.types";
import type { CustomQuizItem, CustomQuizShareLink } from "@/types/quiz.types";

interface ShareCustomQuizModalProps {
    quiz: CustomQuizItem | null;
    onClose: () => void;
    onChanged?: () => void;
}

const buildQuizShareUrl = (token: string): string => `${window.location.origin}/q/${encodeURIComponent(token)}`;

export const ShareCustomQuizModal: React.FC<ShareCustomQuizModalProps> = ({ quiz, onClose, onChanged }) => {
    if (!quiz) return null;
    return (
        <Modal
            isOpen
            onClose={onClose}
            title="Chia sẻ bài kiểm tra"
            subtitle={quiz.title}
            icon="share"
            size="xl"
        >
            <div className="space-y-6">
                <ShareLinkBlock quizId={quiz.id} onChanged={onChanged} />
                <div className="border-t border-slate-200/80 pt-5">
                    <EmailShareBlock quizId={quiz.id} onChanged={onChanged} />
                </div>
            </div>
        </Modal>
    );
};

const ShareLinkBlock: React.FC<{ quizId: string; onChanged?: () => void }> = ({ quizId, onChanged }) => {
    const loaded = useAsync(() => fetchCustomQuizShareLink(quizId), [quizId]);
    const [overrideLink, setOverrideLink] = useState<CustomQuizShareLink | null>(null);
    const link = overrideLink ?? loaded.data ?? { token: null, hasPassword: false };

    const [usePassword, setUsePassword] = useState(false);
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { copied, copy } = useCopyToClipboard();
    const pwCheckId = useId();
    const pwInputId = useId();

    const fullUrl = link.token ? buildQuizShareUrl(link.token) : "";

    const handleCreateOrRotate = async () => {
        if (usePassword && (password.trim().length < 4 || password.trim().length > 72)) {
            setError("Mật khẩu liên kết cần từ 4 đến 72 ký tự.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const res = await rotateCustomQuizShareLink(quizId, usePassword ? password.trim() : undefined);
            setOverrideLink(res);
            setPassword("");
            setUsePassword(false);
            onChanged?.();
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const handleRevoke = async () => {
        setBusy(true);
        setError(null);
        try {
            await revokeCustomQuizShareLink(quizId);
            setOverrideLink({ token: null, hasPassword: false });
            onChanged?.();
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="space-y-3">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="text-sm font-bold text-slate-900">Liên kết làm bài (/q/...)</h3>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        Người mở liên kết sẽ tự động lưu bài kiểm tra vào mục <strong>Được chia sẻ</strong> và vào thi được ngay cả khi bộ thẻ nguồn của bạn đang để Riêng tư.
                    </p>
                </div>
            </div>

            {loaded.loading && !overrideLink ? (
                <p className="text-xs text-slate-500">Đang kiểm tra liên kết chia sẻ...</p>
            ) : link.token ? (
                <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            <span className="material-symbols-outlined text-[14px]">link</span>
                            Đang bật liên kết
                        </span>
                        {link.hasPassword && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                                <span className="material-symbols-outlined text-[14px]">lock</span>
                                Có mật khẩu bảo vệ
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <input
                            type="text"
                            readOnly
                            value={fullUrl}
                            onFocus={(e) => e.currentTarget.select()}
                            aria-label="Liên kết chia sẻ bài kiểm tra"
                            className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-mono text-slate-700 focus:outline-none"
                        />
                        <Button type="button" variant="primary" size="sm" onClick={() => void copy(fullUrl)}>
                            <span className="material-symbols-outlined text-[16px]">
                                {copied ? "check" : "content_copy"}
                            </span>
                            <span>{copied ? "Đã chép" : "Sao chép"}</span>
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label htmlFor={pwCheckId} className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                            <input
                                id={pwCheckId}
                                type="checkbox"
                                checked={usePassword}
                                onChange={(e) => setUsePassword(e.target.checked)}
                                className="accent-blue-600 rounded"
                            />
                            <span>Đặt mật khẩu mới khi đổi liên kết</span>
                        </label>
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                isLoading={busy}
                                onClick={() => void handleCreateOrRotate()}
                            >
                                Đổi liên kết mới
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                onClick={() => void handleRevoke()}
                                className="text-rose-600 hover:bg-rose-50"
                            >
                                Thu hồi
                            </Button>
                        </div>
                    </div>

                    {usePassword && (
                        <div>
                            <label htmlFor={pwInputId} className="block text-xs font-semibold text-slate-600 mb-1">
                                Mật khẩu mới (4–72 ký tự)
                            </label>
                            <input
                                id={pwInputId}
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Nhập mật khẩu cho liên kết mới..."
                                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-dashed border-slate-200">
                    <label htmlFor={pwCheckId} className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                            id={pwCheckId}
                            type="checkbox"
                            checked={usePassword}
                            onChange={(e) => setUsePassword(e.target.checked)}
                            className="accent-blue-600 rounded"
                        />
                        <span>Đặt mật khẩu bảo vệ liên kết (tuỳ chọn)</span>
                    </label>
                    {usePassword && (
                        <div>
                            <label htmlFor={pwInputId} className="block text-xs font-semibold text-slate-600 mb-1">
                                Mật khẩu mở đề (4–72 ký tự)
                            </label>
                            <input
                                id={pwInputId}
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Ví dụ: jlpt2026"
                                className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                        </div>
                    )}
                    <div>
                        <Button type="button" variant="primary" size="sm" isLoading={busy} onClick={() => void handleCreateOrRotate()}>
                            <span className="material-symbols-outlined text-[16px]">add_link</span>
                            <span>Tạo liên kết chia sẻ</span>
                        </Button>
                    </div>
                </div>
            )}

            {error && (
                <p role="alert" className="text-xs text-rose-600 font-medium">
                    {error}
                </p>
            )}
        </section>
    );
};

const EmailShareBlock: React.FC<{ quizId: string; onChanged?: () => void }> = ({ quizId, onChanged }) => {
    const loaded = useAsync(() => fetchCustomQuizShares(quizId), [quizId]);
    const [membersOverride, setMembersOverride] = useState<DeckMember[] | null>(null);
    const members = membersOverride ?? loaded.data ?? [];

    const [email, setEmail] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const emailInputId = useId();

    const handleInvite = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim() || busy) return;
        setBusy(true);
        setError(null);
        try {
            const next = await shareCustomQuizByEmail(quizId, email.trim());
            setMembersOverride(next);
            setEmail("");
            onChanged?.();
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async (userId: number) => {
        setBusy(true);
        setError(null);
        try {
            await unshareCustomQuizUser(quizId, userId);
            setMembersOverride(members.filter((m) => m.userId !== userId));
            onChanged?.();
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="space-y-3">
            <div>
                <h3 className="text-sm font-bold text-slate-900">Mời trực tiếp qua Email</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                    Đề thi sẽ xuất hiện ngay trong tab <strong>Bài kiểm tra riêng → Được chia sẻ</strong> của người nhận.
                </p>
            </div>

            <form onSubmit={handleInvite} className="flex items-center gap-2">
                <label htmlFor={emailInputId} className="sr-only">
                    Email người nhận
                </label>
                <input
                    id={emailInputId}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Nhập email tài khoản người học..."
                    className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
                <Button type="submit" variant="primary" size="sm" isLoading={busy} disabled={!email.trim() || busy}>
                    Chia sẻ
                </Button>
            </form>

            {error && (
                <p role="alert" className="text-xs text-rose-600 font-medium">
                    {error}
                </p>
            )}

            {members.length === 0 ? (
                <p className="text-xs text-slate-400 italic">Chưa có người học nào được chia sẻ trực tiếp.</p>
            ) : (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden max-h-48 overflow-y-auto">
                    {members.map((m) => (
                        <li key={m.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                                <p className="font-semibold text-slate-800 truncate">{m.fullName || m.email}</p>
                                {m.fullName && <p className="text-[11px] text-slate-500 truncate">{m.email}</p>}
                            </div>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRemove(m.userId)}
                                className="px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold transition-colors cursor-pointer shrink-0"
                            >
                                Gỡ quyền
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
};
