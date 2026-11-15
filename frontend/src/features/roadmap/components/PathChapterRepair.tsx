import { useState } from "react";
import type { LearningPath } from "@/types/api.types";
import { useAsync } from "@/lib/useAsync";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { extractErrorMessage } from "@/services/apiClient";
import { fetchChapterRepair, repairPathChapters } from "@/services/learningPathService";

/** Never rewrite an activated learner's schedule on GET. */
export function PathChapterRepair({ path, onRepaired }: { path: LearningPath; onRepaired: (path: LearningPath) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useAsync(() => fetchChapterRepair(path.id), [path.id, path.chapters?.length]);
  const proposal = result.data;
  if (!proposal?.needed) return null;
  const repair = async () => {
    setBusy(true); setError(null);
    try { const next = await repairPathChapters(path.id); onRepaired(next); setOpen(false); }
    catch (e) { setError(extractErrorMessage(e)); }
    finally { setBusy(false); }
  };
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm text-amber-900">Các chương cũ được nhận từ mục lục. Có thể sửa lại và giữ lịch học hiện tại.</p>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>Xem phương án sửa chương</Button>
    </div>
    <Modal isOpen={open} onClose={() => { if (!busy) setOpen(false); }} title="Xem trước cách chia lại chương" size="2xl"
      footer={<><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Hủy</Button><Button isLoading={busy} onClick={() => void repair()}>Chốt cách chia mới</Button></>}>
      <div className="space-y-4 text-sm">
        <p>Phần tài liệu đã đọc chỉ có mục lục UNIT, chưa có tiêu đề chương trong nội dung. Gộp {proposal.chapterCount} chương nhận sai thành một chương <strong>{proposal.title}</strong>, bên trong chia theo ngày học.</p>
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-4"><strong>{proposal.cardCount} thẻ · {path.totalDays} ngày</strong><p className="mt-1">Giữ ngày học và lịch sử ôn của từng thẻ. Không tạo bản sao thẻ.</p></div>
        {error && <p role="alert" className="text-error">{error}</p>}
      </div>
    </Modal>
  </>;
}
