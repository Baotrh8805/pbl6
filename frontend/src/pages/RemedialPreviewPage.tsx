import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { RemedialScheduleEditor } from "@/features/insights/components/RemedialScheduleEditor";
import { readRemedialDraft } from "@/features/insights/remedialDraft";
import { previewPlacements } from "@/features/insights/remedialPreview";
import { createRemedialPath } from "@/services/learningPathService";
import { extractErrorMessage } from "@/services/apiClient";

export const RemedialPreviewPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => readRemedialDraft(location.state?.remedialDraft));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  if (!draft) return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"><h1 className="text-xl font-bold">Chưa có bản xem trước</h1><p className="text-sm text-slate-500">Chọn các từ cần củng cố và mở bản xem trước từ trang lộ trình.</p><Link to="/roadmap" className="font-semibold text-blue-700 hover:underline">Về lộ trình</Link></section>;

  const confirm = async () => {
    if (inFlight.current) return;
    const placements = previewPlacements(draft.preview);
    if (!placements.length || placements.some(p => !p.chapterTitle || p.chapterTitle.length > 100)) { setError("Bài học không hợp lệ. Hãy quay lại cấu hình."); return; }
    inFlight.current = true; setSaving(true); setError("");
    try {
      const path = await createRemedialPath({ ...draft.request, cardIds: placements.map(p => p.cardId), placements }, draft.preview.startDate);
      navigate(`/roadmap/${encodeURIComponent(path.id)}`, { replace: true });
    } catch (err) { setError(extractErrorMessage(err)); }
    finally { inFlight.current = false; setSaving(false); }
  };
  return <section className="space-y-5 pb-6">
    <header><h1 className="text-2xl font-bold text-slate-900">Xem trước lộ trình bổ khuyết</h1><p className="mt-1 text-sm text-slate-500">Điều chỉnh lịch học trước khi tạo lộ trình và bộ thẻ mới.</p></header>
    {error && <p role="alert" className="rounded-xl border border-error/20 bg-error/10 p-3 text-sm text-error">{error}</p>}
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <RemedialScheduleEditor preview={draft.preview} disabled={saving} title={draft.request.title} groupBy={draft.request.groupBy} merging={!!draft.request.mergePathIds?.length} onChange={preview => {
        const next = { ...draft, preview };
        setDraft(next);
        navigate(location.pathname, { replace:true, state:{ remedialDraft:next } });
      }} />
    </div>
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 shadow-sm">
      <Button type="button" variant="ghost" disabled={saving} onClick={() => navigate(draft.returnTo, { state:draft.returnState })}>Hủy</Button>
      <Button type="button" variant="outline" disabled={saving} onClick={() => navigate(draft.returnTo, { state:{ ...draft.returnState, remedialConfig:draft.request, openRemedial:true } })}>Quay lại cấu hình</Button>
      <Button type="button" isLoading={saving} onClick={() => void confirm()}>Chốt và tạo lộ trình</Button>
    </div>
  </section>;
};
