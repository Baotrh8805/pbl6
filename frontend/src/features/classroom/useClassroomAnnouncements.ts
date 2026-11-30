import { useEffect, useState, type FormEvent } from "react";
import { useDialog } from "@/components/ui/dialogContext";
import { useAuth } from "@/context/useAuth";
import { getCommentLockStatus } from "@/lib/moderation";
import {
    fetchAnnouncements, createAnnouncement, deleteAnnouncement, addAnnouncementComment, deleteAnnouncementComment,
} from "@/services/classroomService";
import type { Announcement } from "@/types/classroom.types";

export function useClassroomAnnouncements(
    classroomId: number,
    enabled: boolean,
    setActionMsg: (message: string | null) => void,
) {
    const dialog = useDialog();
    const { userProfile, refreshProfile } = useAuth();
    const lockStatus = getCommentLockStatus(userProfile?.commentLockedUntil);
    const [loadedAnnouncementsFor, setLoadedAnnouncementsFor] = useState<string | null>(null);
    const annKey = enabled && classroomId ? String(classroomId) : null;

    // Tab Bảng tin
    const [announcements, setAnnouncements] = useState<Announcement[]>([]);
    const [newPostTitle, setNewPostTitle] = useState("");
    const [newPostContent, setNewPostContent] = useState("");
    const [newPostPinned, setNewPostPinned] = useState(false);
    const [posting, setPosting] = useState(false);
    const [commentTexts, setCommentTexts] = useState<Record<number, string>>({});
    const [sendingComment, setSendingComment] = useState<Record<number, boolean>>({});

    // Nạp Bảng tin khi mở Tab Bảng tin
    useEffect(() => {
        if (!annKey) return;
        let active = true;
        void fetchAnnouncements(Number(annKey))
            .then((data) => {
                if (active) setAnnouncements(data || []);
            })
            .catch((e) => console.warn("Lỗi nạp bảng tin:", e))
            .finally(() => {
                if (active) setLoadedAnnouncementsFor(annKey);
            });
        return () => {
            active = false;
        };
    }, [annKey]);

    const handleCreateAnnouncement = async (e: FormEvent) => {
        e.preventDefault();
        if (!newPostContent.trim()) return;
        setPosting(true);
        try {
            const post = await createAnnouncement(classroomId, {
                title: newPostTitle.trim() || undefined,
                content: newPostContent.trim(),
                isPinned: newPostPinned,
            });
            setAnnouncements((prev) => [post, ...prev]);
            setNewPostTitle("");
            setNewPostContent("");
            setNewPostPinned(false);
            setActionMsg("Đã đăng thông báo lên bảng tin!");
            setTimeout(() => setActionMsg(null), 3000);
        } catch (err) {
            alert((err instanceof Error && err.message) || "Không thể đăng thông báo");
        } finally {
            setPosting(false);
        }
    };

    const handleDeleteAnnouncement = async (announcementId: number) => {
        if (!window.confirm("Bạn có chắc muốn xóa bài đăng này?")) return;
        try {
            await deleteAnnouncement(classroomId, announcementId);
            setAnnouncements((prev) => prev.filter((a) => a.id !== announcementId));
        } catch (err) {
            alert((err instanceof Error && err.message) || "Không thể xóa bài");
        }
    };

    const handleSendComment = async (announcementId: number) => {
        if (lockStatus.isLocked) {
            void dialog.alert({
                title: "Bị khoá tính năng bình luận",
                message: lockStatus.message,
                tone: "warning",
            });
            return;
        }
        const text = commentTexts[announcementId]?.trim();
        if (!text) {
            void dialog.alert({
                title: "Thông báo",
                message: "Vui lòng nhập nội dung bình luận.",
                tone: "info",
            });
            return;
        }
        setSendingComment((prev) => ({ ...prev, [announcementId]: true }));
        try {
            const cm = await addAnnouncementComment(classroomId, announcementId, text);
            setAnnouncements((prev) =>
                prev.map((a) => {
                    if (a.id === announcementId) {
                        return { ...a, comments: [...(a.comments || []), cm] };
                    }
                    return a;
                })
            );
            setCommentTexts((prev) => ({ ...prev, [announcementId]: "" }));
        } catch (err) {
            const msg = (err instanceof Error && err.message) || "Không thể gửi bình luận";
            void dialog.alert({
                title: "Không thể gửi bình luận",
                message: msg,
                tone: "error",
            });
            if (/khoá bình luận|cấm bình luận|COMMENT_LOCKED/i.test(msg)) {
                void refreshProfile?.();
            }
        } finally {
            setSendingComment((prev) => ({ ...prev, [announcementId]: false }));
        }
    };

    const handleDeleteComment = async (announcementId: number, commentId: number) => {
        try {
            await deleteAnnouncementComment(classroomId, announcementId, commentId);
            setAnnouncements((prev) =>
                prev.map((a) => {
                    if (a.id === announcementId) {
                        return { ...a, comments: (a.comments || []).filter((c) => c.id !== commentId) };
                    }
                    return a;
                })
            );
        } catch (err) {
            alert((err instanceof Error && err.message) || "Lỗi xóa bình luận");
        }
    };

    return {
        announcements, loadingAnnouncements: annKey !== null && loadedAnnouncementsFor !== annKey,
        newPostTitle, setNewPostTitle, newPostContent, setNewPostContent, newPostPinned, setNewPostPinned,
        posting, commentTexts, setCommentTexts, sendingComment,
        handleCreateAnnouncement, handleDeleteAnnouncement, handleSendComment, handleDeleteComment,
    };
}
