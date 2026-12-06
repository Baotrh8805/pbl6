import { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { submitReview, submitReviewBatch, undoReview, type BatchReviewItem } from "@/services/studyService";
import type { Grade } from "@/lib/srs";
import type { ReviewOutcome } from "@/types/moderation.types";
import { extractErrorMessage } from "@/services/apiClient";

export interface ReviewTask {
    type: "review";
    cardId: string;
    grade: Grade;
    cramThis: boolean;
    reactionMs?: number;
    pathId?: string;
    term: string;
}

export interface UndoTask {
    type: "undo";
    cardId: string;
    term: string;
}

export type QueueTask = ReviewTask | UndoTask;

interface QueueItem {
    id: number;
    task: QueueTask;
    retries: number;
}

// Cấu hình Micro-batching:
// - BATCH_WINDOW_MS: Cửa sổ gom thẻ (1.5s) - đủ ngắn để lưu kịp thời, đủ dài để gom 2-5 thẻ khi học đều tay
// - MAX_BATCH_SIZE: Tối đa 10 thẻ / batch để giữ payload nhỏ gọn và phản hồi nhanh
const BATCH_WINDOW_MS = 1500;
const MAX_BATCH_SIZE = 10;

let nextItemId = 1;
const taskQueue: QueueItem[] = [];
let isWorkerRunning = false;
let batchTimer: ReturnType<typeof setTimeout> | null = null;
let globalLastError = "";
let globalLastOutcome: ReviewOutcome | null = null;

const listeners = new Set<() => void>();

function notifyListeners() {
    for (const listener of listeners) {
        listener();
    }
}

/** Kiểm tra xem lỗi có phải do mạng tạm thời hoặc server quá tải để retry */
function isTransientError(err: unknown): boolean {
    if (axios.isAxiosError(err)) {
        if (!err.response) return true; // offline, rớt mạng, CORS, timeout
        if (err.response.status >= 500 && err.response.status <= 504) return true;
        if (err.response.status === 429) return true;
    }
    return false;
}

/**
 * Worker xử lý hàng đợi ngầm với cơ chế Micro-batching.
 * Gom các tác vụ review liên tiếp thành 1 batch duy nhất gửi lên /reviews/batch.
 */
async function processQueue() {
    if (isWorkerRunning) return;
    if (batchTimer) {
        clearTimeout(batchTimer);
        batchTimer = null;
    }
    isWorkerRunning = true;

    try {
        while (taskQueue.length > 0) {
            const firstItem = taskQueue[0];

            // 1. Nếu tác vụ đầu là Hoàn tác (Undo): xử lý đơn lẻ ngay lập tức
            if (firstItem.task.type === "undo") {
                const undoTask = firstItem.task;
                try {
                    await undoReview(undoTask.cardId);
                    taskQueue.shift();
                    notifyListeners();
                } catch (err) {
                    if (isTransientError(err) && firstItem.retries < 3) {
                        firstItem.retries++;
                        notifyListeners();
                        const delayMs = 1000 * Math.pow(2, firstItem.retries - 1);
                        await new Promise((resolve) => setTimeout(resolve, delayMs));
                        continue;
                    }
                    taskQueue.shift();
                    if (axios.isAxiosError(err) && err.response?.status === 409) {
                        globalLastError = "Không thể hoàn tác thêm trên máy chủ (quá hạn hoặc không còn lịch sử).";
                    } else {
                        globalLastError = `Chưa hoàn tác được thẻ «${undoTask.term}»: ${extractErrorMessage(err)}`;
                    }
                    notifyListeners();
                }
                continue;
            }

            // 2. Nếu là các tác vụ chấm điểm (Review): gom các thẻ review liên tiếp tối đa MAX_BATCH_SIZE
            const batchQueueItems: QueueItem[] = [];
            for (let i = 0; i < taskQueue.length && batchQueueItems.length < MAX_BATCH_SIZE; i++) {
                if (taskQueue[i].task.type === "review") {
                    batchQueueItems.push(taskQueue[i]);
                } else {
                    // Gặp một tác vụ Undo ở giữa -> dừng gom batch để đảm bảo thứ tự hoàn tác đúng
                    break;
                }
            }

            if (batchQueueItems.length === 0) break;

            const reviewTasks = batchQueueItems.map((item) => item.task as ReviewTask);
            const batchPayload: BatchReviewItem[] = reviewTasks.map((t) => ({
                cardId: t.cardId,
                grade: t.grade,
                cramThis: t.cramThis,
                reactionMs: t.reactionMs,
                pathId: t.pathId,
            }));

            try {
                // Thử gửi theo lô (Micro-batching)
                let outcomes: (ReviewOutcome | null)[] = [];
                try {
                    outcomes = await submitReviewBatch(batchPayload);
                } catch (batchErr) {
                    // Nếu backend chưa có hoặc lỗi 404/405 -> Fallback gửi tuần tự từng thẻ
                    if (axios.isAxiosError(batchErr) && (batchErr.response?.status === 404 || batchErr.response?.status === 405)) {
                        for (const task of reviewTasks) {
                            const singleOutcome = await submitReview(task.cardId, task.grade, {
                                cram: task.cramThis,
                                reactionMs: task.reactionMs,
                                pathId: task.pathId,
                            });
                            outcomes.push(singleOutcome);
                        }
                    } else {
                        throw batchErr;
                    }
                }

                if (outcomes.length > 0) {
                    const lastValidOutcome = outcomes.filter(Boolean).pop();
                    if (lastValidOutcome) {
                        globalLastOutcome = lastValidOutcome;
                    }
                }

                // Backend có thể bỏ qua thẻ đã bị xóa hoặc mất quyền xem trong lúc học.
                if (outcomes.length !== batchQueueItems.length) {
                    globalLastError = `Máy chủ chỉ xác nhận ${outcomes.length}/${batchQueueItems.length} lượt chấm trong nhóm vừa gửi.`;
                }
                taskQueue.splice(0, batchQueueItems.length);
                notifyListeners();
            } catch (err) {
                // Nếu lỗi tạm thời và chưa vượt quá 3 lần retry -> tăng retries và thử lại
                const maxCurrentRetries = Math.max(...batchQueueItems.map((it) => it.retries));
                if (isTransientError(err) && maxCurrentRetries < 3) {
                    for (const item of batchQueueItems) {
                        item.retries++;
                    }
                    notifyListeners();
                    const delayMs = 1000 * Math.pow(2, maxCurrentRetries);
                    await new Promise((resolve) => setTimeout(resolve, delayMs));
                    continue;
                }

                // Nếu lỗi vĩnh viễn hoặc đã hết số lần retry -> loại bỏ batch khỏi hàng đợi và báo lỗi
                taskQueue.splice(0, batchQueueItems.length);
                const failedTerms = reviewTasks.map((t) => `«${t.term}»`).slice(0, 3).join(", ");
                globalLastError = `Chưa đồng bộ được thẻ ${failedTerms}: ${extractErrorMessage(err)}`;
                notifyListeners();
            }
        }
    } finally {
        isWorkerRunning = false;
        notifyListeners();
    }
}

/**
 * Xả hàng đợi ngay lập tức (không chờ hết thời gian đệm).
 * Gọi khi chuyển tab, người dùng rời khỏi trang học, hoặc hàng đợi đầy.
 */
export function flushQueue() {
    if (batchTimer) {
        clearTimeout(batchTimer);
        batchTimer = null;
    }
    void processQueue();
}

/**
 * Đẩy một tác vụ vào hàng đợi ngầm với cơ chế Micro-batching.
 */
export function enqueueReviewTask(task: QueueTask) {
    // 1. Tối ưu triệt tiêu tại chỗ (Zero-network cancellation):
    // Nếu là lệnh Undo và thẻ đó vẫn còn đang nằm trong bộ đệm chờ gửi (chưa gửi đi),
    // ta triệt tiêu cả 2 mà không tốn bất kỳ request mạng nào!
    if (task.type === "undo") {
        const pendingReviewIndex = isWorkerRunning ? -1 : taskQueue.findLastIndex(
            (item) => item.task.type === "review" && item.task.cardId === task.cardId
        );
        if (pendingReviewIndex !== -1) {
            taskQueue.splice(pendingReviewIndex, 1);
            notifyListeners();
            return;
        }

        // Nếu thẻ đã gửi lên server rồi thì lệnh Undo phải được xả ngay
        taskQueue.push({
            id: nextItemId++,
            task,
            retries: 0,
        });
        notifyListeners();
        flushQueue();
        return;
    }

    // 2. Thêm thẻ vào hàng đợi
    taskQueue.push({
        id: nextItemId++,
        task,
        retries: 0,
    });
    notifyListeners();

    // 3. Điều phối Micro-batching:
    // Nếu hàng đợi đã tích đủ MAX_BATCH_SIZE (10 thẻ) -> gửi ngay lập tức
    // Nếu chưa đủ -> đặt timer 1.5s để gom tiếp các thẻ sắp học tới
    const pendingReviews = taskQueue.filter((it) => it.task.type === "review").length;
    if (pendingReviews >= MAX_BATCH_SIZE) {
        flushQueue();
    } else if (!batchTimer && !isWorkerRunning) {
        batchTimer = setTimeout(() => {
            batchTimer = null;
            void processQueue();
        }, BATCH_WINDOW_MS);
    }
}

/** Hook dùng trong component React để theo dõi trạng thái hàng đợi */
export function useReviewQueue() {
    const [, setTick] = useState(0);

    useEffect(() => {
        const onUpdate = () => setTick((t) => t + 1);
        listeners.add(onUpdate);
        return () => {
            listeners.delete(onUpdate);
        };
    }, []);

    // Tự động xả batch khi người dùng chuyển tab hoặc ẩn trình duyệt (visibilitychange)
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === "hidden") {
                flushQueue();
            }
        };

        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            flushQueue();
            if (taskQueue.length > 0) {
                e.preventDefault();
                e.returnValue = "Đang lưu tiến độ học tập lên máy chủ...";
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("beforeunload", handleBeforeUnload);

        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("beforeunload", handleBeforeUnload);
            // Khi component unmount (thoát màn hình học) -> xả ngay phần còn lại
            flushQueue();
        };
    }, []);

    const clearError = useCallback(() => {
        globalLastError = "";
        notifyListeners();
    }, []);

    return {
        enqueue: enqueueReviewTask,
        flush: flushQueue,
        pendingCount: taskQueue.length,
        isSyncing: taskQueue.length > 0 || isWorkerRunning,
        lastOutcome: globalLastOutcome,
        lastError: globalLastError,
        clearError,
    };
}
