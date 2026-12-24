import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDialog } from "@/components/ui/dialogContext";
import { useAuth } from "@/context/useAuth";
import {
  describeNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationFeed,
} from "@/services/notificationService";

const timeAgo = (iso: string): string => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "vừa xong";
  if (m < 60) return `${m} phút trước`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.round(h / 24)} ngày trước`;
};

/** Chuông ở header người học: badge chưa đọc, dropdown 20 mục mới nhất. Tải khi mount và mỗi lần mở. */
export const NotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const dialog = useDialog();
  const { refreshProfile } = useAuth();
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<NotificationFeed>({ items: [], unread: 0 });
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const isInitialRef = useRef(true);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const pendingReadIdsRef = useRef<Set<number>>(new Set());
  const pendingReadAllRef = useRef(false);
  // Interval, focus và mở chuông có thể trùng lúc: đang có request thì bỏ qua, không chồng request khi mạng chậm
  const inFlightRef = useRef(false);

  const load = useCallback(() => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    fetchNotifications()
      .then((f) => {
        const mergedItems = f.items.map((it) => {
          if (!it.readAt && (pendingReadAllRef.current || pendingReadIdsRef.current.has(it.id))) {
            return { ...it, readAt: new Date().toISOString() };
          }
          return it;
        });
        const pendingUnreadDelta = f.items.filter(
          (it) => !it.readAt && (pendingReadAllRef.current || pendingReadIdsRef.current.has(it.id))
        ).length;
        setFeed({
          items: mergedItems,
          unread: Math.max(0, f.unread - pendingUnreadDelta),
        });
        setError(null);

        // Báo ngay lập tức khi có thông báo kiểm duyệt / khoá bình luận mới đến
        if (isInitialRef.current) {
          isInitialRef.current = false;
          f.items.forEach((it) => seenIdsRef.current.add(it.id));
        } else {
          for (const it of f.items) {
            if (!seenIdsRef.current.has(it.id) && !it.readAt) {
              seenIdsRef.current.add(it.id);
              const d = describeNotification(it);
              if (it.type === "MOD_COMMENT_LOCKED") {
                void dialog.alert({
                  title: "Thông báo cấm bình luận",
                  message: d.text,
                  tone: "warning",
                });
                void refreshProfile?.();
              } else if (it.type === "MOD_COMMENT_UNLOCKED") {
                void dialog.alert({
                  title: "Mở khoá tính năng bình luận",
                  message: d.text,
                  tone: "success",
                });
                void refreshProfile?.();
              } else if (it.type === "MOD_COMMENT_BLOCKED" || it.type === "DICT_COMMENT_HIDDEN") {
                void dialog.alert({
                  title: "Thông báo kiểm duyệt",
                  message: d.text,
                  tone: "warning",
                });
              }
            }
          }
        }
      })
      .catch(() => setError("Không tải được thông báo."))
      .finally(() => {
        inFlightRef.current = false;
      });
  }, [dialog, refreshProfile]);

  // Tự động kiểm tra thông báo định kỳ (30 giây) và khi chuyển lại cửa sổ / mở chuông
  useEffect(() => {
    load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        load();
      }
    }, 30_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = async (id: number, to?: string, unread?: boolean) => {
    if (unread) {
      pendingReadIdsRef.current.add(id);
      const nowIso = new Date().toISOString();
      setFeed((f) => ({
        unread: Math.max(0, f.unread - 1),
        items: f.items.map((n) => (n.id === id ? { ...n, readAt: n.readAt ?? nowIso } : n)),
      }));
      try {
        await markNotificationRead(id);
      } catch {
        // Nếu lỗi mạng, bỏ khỏi pending để lần load sau đồng bộ lại từ server.
      } finally {
        pendingReadIdsRef.current.delete(id);
      }
    }
    if (to) {
      setOpen(false);
      navigate(to);
    }
  };

  const readAll = async () => {
    pendingReadAllRef.current = true;
    const nowIso = new Date().toISOString();
    setFeed((f) => ({
      unread: 0,
      items: f.items.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })),
    }));
    try {
      await markAllNotificationsRead();
    } catch {
      // Bỏ qua nếu lỗi mạng; lần load sau sẽ đồng bộ lại.
    } finally {
      pendingReadAllRef.current = false;
    }
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-10 items-center justify-center rounded-lg hover:bg-surface-container-low transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={feed.unread > 0 ? `Thông báo, ${feed.unread} chưa đọc` : "Thông báo"}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <span aria-hidden="true" className="material-symbols-outlined size-[22px] overflow-hidden text-[22px] text-on-surface-variant">
          notifications
        </span>
        {feed.unread > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-on-error text-[11px] font-bold flex items-center justify-center"
          >
            {feed.unread > 99 ? "99+" : feed.unread}
          </span>
        )}
      </button>

      {/*
        < 640 px: neo panel theo mép PHẢI màn hình (fixed, cách mép 16 px, ngay dưới header 64 px) chứ không theo chuông —
        chuông nằm ở x≈300, panel rộng 92vw neo right-0 thì tràn khỏi mép trái (~46 px ở 375 px), cắt mất đầu mỗi dòng.
        Rộng min(màn hình − 2·16 px, 360 px): màn hẹp thì cách đều hai mép, từ ~392 px giữ đúng 360 px như dropdown cũ (không
        thành tấm trải ngang 600 px ở tablet dọc / điện thoại xoay ngang) nên sang sm chỉ đổi chỗ neo, không nhảy bề rộng.
        Header có backdrop-blur nên nó là containing block của fixed; header phủ trọn chiều ngang từ top 0 nên toạ độ vẫn
        trùng viewport. Từ 640 px chuông đã cách mép trái > 360 px nên neo lại dưới chuông như cũ.
        Panel vẫn là con của `box` nên bấm-ra-ngoài / Esc không đổi.
      */}
      {open && (
        <div
          role="dialog"
          aria-label="Thông báo"
          className="fixed right-gutter-mobile top-[4.5rem] w-[calc(100%-2rem)] max-w-[360px] sm:absolute sm:right-0 sm:top-auto sm:mt-2 sm:w-[360px] max-h-[70vh] overflow-y-auto overflow-x-hidden rounded-2xl border border-surface-container-high bg-surface-container-lowest shadow-lg z-50"
        >
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-container-high">
            <span className="font-semibold text-on-surface">Thông báo</span>
            {feed.unread > 0 && (
              <button type="button" onClick={readAll} className="text-body-sm text-primary underline">
                Đánh dấu tất cả đã đọc
              </button>
            )}
          </div>
          {error && <p className="px-4 py-3 text-body-sm text-error">{error}</p>}
          {!error && feed.items.length === 0 && <p className="px-4 py-6 text-body-sm text-on-surface-variant text-center">Chưa có thông báo nào.</p>}
          <ul className="divide-y divide-surface-container-high">
            {feed.items.map((n) => {
              const d = describeNotification(n);
              const unread = !n.readAt;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => void openItem(n.id, d.to, unread)}
                    className={`w-full min-w-0 text-left px-4 py-3 hover:bg-surface-container-low transition-colors cursor-pointer flex items-start gap-2.5 ${unread ? "bg-primary-fixed/30" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${unread ? "bg-primary" : "bg-transparent"}`}
                    />
                    <div className="flex-1 min-w-0">
                      <p className={`text-body-sm break-words [overflow-wrap:anywhere] whitespace-normal ${unread ? "font-semibold text-on-surface" : "text-on-surface-variant"}`}>{d.text}</p>
                      <p className="text-label-sm text-outline mt-0.5">
                        {timeAgo(n.createdAt)}
                        {!unread && " · Đã xem"}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
