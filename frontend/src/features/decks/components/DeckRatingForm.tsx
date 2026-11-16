import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/ui/formStyles";
import { extractErrorMessage } from "@/services/apiClient";
import { deleteMyRating, rateLibraryDeck } from "@/services/libraryService";
import type { LibraryRating } from "@/types/api.types";
import { RATING_COMMENT_MAX, commentCharsLeft, normalizeComment } from "@/lib/ratingUtils";
import { RatingStars } from "./RatingStars";
import { useDialog } from "@/components/ui/dialogContext";
import { useAuth } from "@/context/useAuth";
import { getCommentLockStatus } from "@/lib/moderation";

interface DeckRatingFormProps {
    deckId: string;
    initial: { stars: number; comment: string | null } | null;
    onChanged: (rating: LibraryRating) => void;
}

// Form đánh giá: 1-5 sao bắt buộc, bình luận tuỳ chọn (tối đa 500 ký tự). Mỗi người một đánh giá mỗi bộ thẻ: gửi lại = sửa.
export const DeckRatingForm: React.FC<DeckRatingFormProps> = ({ deckId, initial, onChanged }) => {
    const dialog = useDialog();
    const { userProfile, refreshProfile } = useAuth();
    const lockStatus = getCommentLockStatus(userProfile?.commentLockedUntil);
    const [stars, setStars] = useState(initial?.stars ?? 0);
    const [comment, setComment] = useState(initial?.comment ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const left = commentCharsLeft(comment);

    const run = async (action: () => Promise<LibraryRating>, after?: () => void) => {
        setBusy(true);
        setError(null);
        try {
            const result = await action();
            after?.();
            // V38: AI gắn cờ / chặn bình luận -> nói rõ cho người gửi (sao vẫn được lưu)
            const m = result.moderation;
            setNotice(m && (m.status === "BLOCKED" || m.status === "FLAGGED" || m.status === "PENDING") ? m.message : null);
            onChanged(result);
        } catch (err) {
            const msg = extractErrorMessage(err);
            setError(msg);
            if (/khoá bình luận|cấm bình luận|COMMENT_LOCKED/i.test(msg)) {
                void dialog.alert({
                    title: "Bị khoá tính năng bình luận",
                    message: msg,
                    tone: "warning",
                });
                void refreshProfile?.();
            }
        } finally {
            setBusy(false);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (busy) return;
        if (stars < 1) {
            setError("Vui lòng chọn số sao đánh giá (từ 1 đến 5 sao).");
            return;
        }
        if (left < 0) {
            setError(`Bình luận quá dài (${comment.length}/${RATING_COMMENT_MAX} ký tự).`);
            return;
        }
        const normalized = normalizeComment(comment);
        if (normalized && lockStatus.isLocked) {
            void dialog.alert({
                title: "Bị khoá tính năng bình luận",
                message: `${lockStatus.message}\n\nBạn vẫn có thể gửi đánh giá số sao nếu để trống phần bình luận.`,
                tone: "warning",
            });
            return;
        }
        run(() => rateLibraryDeck(deckId, stars, normalized));
    };

    return (
        <form
            className="flex flex-col gap-2 p-space-md rounded-2xl bg-surface-container-lowest border border-surface-container-high"
            onSubmit={handleSubmit}
        >
            <p className="font-label-md text-label-md font-semibold text-on-surface">
                {initial ? "Đánh giá của bạn" : "Đánh giá bộ thẻ này"}
            </p>
            <RatingStars value={stars} onChange={setStars} disabled={busy} />
            {lockStatus.isLocked && (
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-error/10 border border-error/20 text-error text-xs font-medium">
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">lock_clock</span>
                    <span>{lockStatus.message} (Chỉ có thể chấm số sao, không thể gửi kèm bình luận).</span>
                </div>
            )}
            <textarea
                aria-label="Bình luận (không bắt buộc)"
                className={`${fieldClass} min-h-20 resize-y`}
                placeholder="Chia sẻ cảm nhận của bạn (không bắt buộc)"
                value={comment}
                disabled={busy}
                onChange={(e) => setComment(e.target.value)}
            />
            <div className="flex items-center justify-between gap-2">
                <span className={`text-label-sm ${left < 0 ? "text-error" : "text-outline"}`}>
                    {comment.length}/{RATING_COMMENT_MAX}
                </span>
                <div className="flex items-center gap-2">
                    {initial && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            className="text-error hover:bg-error/10 hover:text-error cursor-pointer"
                            onClick={() =>
                                run(() => deleteMyRating(deckId), () => {
                                    setStars(0);
                                    setComment("");
                                })
                            }
                        >
                            Xoá đánh giá
                        </Button>
                    )}
                    <Button type="submit" size="sm" isLoading={busy} className="cursor-pointer">
                        {initial ? "Cập nhật" : "Gửi đánh giá"}
                    </Button>
                </div>
            </div>
            {error && (
                <p role="alert" className="text-xs text-error">
                    {error}
                </p>
            )}
            {notice && (
                <p role="status" className="text-xs text-[#B45309]">
                    {notice}
                </p>
            )}
        </form>
    );
};
