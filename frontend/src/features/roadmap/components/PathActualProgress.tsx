import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAsync } from "@/lib/useAsync";
import { fetchPathProgressHistory } from "@/services/learningPathService";
import type { LearningPath } from "@/types/api.types";
import { formatShortDate, sessionUrl } from "../roadmapUtils";

export const PathActualProgress: React.FC<{ path: LearningPath; reloadKey: number }> = ({ path, reloadKey }) => {
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const update = () => setRefresh(n => n + 1);
    window.addEventListener("focus", update);
    return () => window.removeEventListener("focus", update);
  }, []);
  const data = useAsync(() => fetchPathProgressHistory(path.id), [path.id], `${reloadKey}|${refresh}|${JSON.stringify(path.days)}`);
  const h = data.data;
  const today = h?.days.find((d) => d.date === h.asOf);
  const history = h?.days.filter((d) => d.date <= h.asOf) ?? [];
  const recent = history.slice(-14);
  const max = Math.max(1, ...recent.flatMap((d) => [d.plannedNew, d.learnedNew]));
  return <section aria-labelledby="actual-progress-title" className="p-space-md rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs flex flex-col gap-4">
    <div className="flex flex-wrap justify-between gap-2"><h2 id="actual-progress-title" className="text-title-md font-semibold">Kế hoạch và kết quả học thực tế</h2><button type="button" onClick={() => setRefresh((n) => n+1)} className="text-sm text-primary hover:underline">Cập nhật kết quả</button></div>
    {data.error ? <p role="alert" className="text-sm text-error">{data.error}</p> : !h ? <p className="text-sm text-outline">Đang tải lịch sử học của bạn…</p> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Theo lịch đến hôm nay', `${h.plannedByToday} thẻ`], ['Bạn đã học', `${h.learned} / ${h.total} thẻ`], ['Thẻ mới chậm tiến độ', `${h.behind} thẻ`], ['Cần ôn đến hạn', `${h.due} thẻ`]].map(([label,value]) => <div key={label} className="rounded-xl bg-surface-container-low p-3"><p className="text-xs text-on-surface-variant">{label}</p><p className="text-lg font-bold">{value}</p></div>)}
      </div>
      <div className={`rounded-xl border p-3 text-sm ${h.behind > 0 ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-emerald-50 border-emerald-200 text-emerald-950'}`}>
        <p className="font-semibold">{h.behind > 0 ? `Bạn còn ${h.behind} thẻ mới của các ngày trước chưa học.` : "Bạn không còn thẻ mới bị trễ lịch."}</p>
        {h.due > 0 && <p>Ưu tiên ôn {h.due} thẻ đến hạn để củng cố những từ đã học.</p>}
        {h.remainingStudyDays > 0 ? <p>Còn {h.remainingStudyDays} ngày học tính cả hôm nay: cần học khoảng <strong>{h.newPerDayNeeded} thẻ mới/ngày</strong> để hoàn thành phần chưa học{h.behind > 0 ? `, trong đó khoảng ${h.catchupPerDay} thẻ học bù/ngày` : ''}. Lượt ôn đến hạn được tính riêng.</p> : h.learned >= h.total ? <p>Bạn đã học hết thẻ mới; tiếp tục ôn theo lịch để nhớ lâu.</p> : null}
        <div className="flex flex-wrap gap-3 mt-2">{h.due > 0 && <Link to={sessionUrl(path.id, 'due')} className="font-semibold underline">Ôn {h.due} thẻ đến hạn</Link>}{h.behind > 0 && <Link to={sessionUrl(path.id, 'catchup')} className="font-semibold underline">Học bù {h.behind} thẻ</Link>}</div>
      </div>
      <p className="text-sm">Hôm nay bạn đã học mới <strong>{today?.learnedNew ?? 0} từ</strong>, thực hiện <strong>{today?.reviews ?? 0} lượt học/ôn</strong> trên {today?.reviewedCards ?? 0} thẻ khác nhau{(today?.again ?? 0) > 0 ? `; bấm “Lại” ${today?.again} lượt` : ''}.</p>
      {recent.some((d) => d.plannedNew + d.learnedNew > 0) && <>
        <div className="overflow-x-auto"><div className="flex items-end gap-3 min-w-max h-32" role="img" aria-label="So sánh kế hoạch và số thẻ học mới thực tế theo ngày">
          {recent.map((d) => <div key={d.date} className="w-9 flex flex-col items-center gap-1" title={`${formatShortDate(d.date)}: kế hoạch ${d.plannedNew}, thực tế ${d.learnedNew}`}><div className="h-24 w-full flex items-end gap-1"><div className="w-1/2 bg-blue-400 rounded-t" style={{ height: `${100*d.plannedNew/max}%` }} /><div className="w-1/2 bg-emerald-500 rounded-t" style={{ height: `${100*d.learnedNew/max}%` }} /></div><span className="text-[10px] text-outline">{formatShortDate(d.date)}</span></div>)}
        </div></div>
      </>}
      <details className="text-sm"><summary className="cursor-pointer font-semibold text-primary">Xem lịch sử học từng ngày</summary><div className="overflow-x-auto max-h-72 mt-2"><table className="w-full text-left whitespace-nowrap"><thead><tr className="border-b"><th className="p-2">Ngày</th><th className="p-2">Dự kiến mới</th><th className="p-2">Học mới thực tế</th><th className="p-2">Lượt học/ôn</th><th className="p-2">Thẻ khác nhau</th><th className="p-2">Lại</th></tr></thead><tbody>{[...history].reverse().map((d) => <tr key={d.date} className="border-b border-surface-container-high"><th className="p-2 font-normal">{formatShortDate(d.date)}</th><td className="p-2">{d.plannedNew}</td><td className="p-2">{d.learnedNew}</td><td className="p-2">{d.reviews}</td><td className="p-2">{d.reviewedCards}</td><td className="p-2">{d.again}</td></tr>)}</tbody></table>{!history.length && <p>Chưa có ngày học nào trong khoảng này.</p>}</div></details>
    </>}
  </section>;
};
