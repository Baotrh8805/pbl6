import React, { useEffect, useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useAsync } from "@/lib/useAsync";
import { GROUP_TABS, REASON_HINTS, REASON_LABELS, REASON_ORDER, REMEDIAL_MIN_CARDS, TYPE_LABELS, WEAKNESS_DAYS,
  emptyWeaknessFilters, filterWeakCards, groupLabel, weaknessFilterGroups, normalizeWeaknessFilters, mergeWeaknessPool, type WeaknessFilters } from "@/lib/insightUtils";
import { fetchWeaknesses } from "@/services/insightService";
import type { WeakCard, WeaknessGroupBy, WeaknessReason, WeaknessResponse } from "@/types/api.types";
import { CreateRemedialModal } from "./CreateRemedialModal";
import { WeaknessFilterDropdown } from "./WeaknessFilterDropdown";
import { WeaknessWordCard } from "./WeaknessWordCard";
import { WeaknessWordDetails } from "./WeaknessWordDetails";
import { readWeaknessViewState, weaknessPage } from "../weaknessViewState";

const filterTag = "inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-400";
interface Props { autoOpenRemedial?: boolean; onAutoOpenHandled?: () => void; fullPage?: boolean }

export const WeaknessCard: React.FC<Props> = ({ autoOpenRemedial = false, onAutoOpenHandled, fullPage = false }) => {
  const base = useId();
  const location = useLocation();
  const navigate = useNavigate();
  const [initial] = useState(() => readWeaknessViewState(location.state?.weakness));
  const [reload, setReload] = useState(0);
  const result = useAsync(() => fetchWeaknesses(WEAKNESS_DAYS), [reload]);
  const data = result.data;
  const [filterState, setFilters] = useState<WeaknessFilters>(initial.filters);
  const filters = normalizeWeaknessFilters(filterState);
  const [page, setPage] = useState(initial.page);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial.selected));
  const [scope, setScope] = useState<"filtered" | "selected">(initial.scope);
  const [mergePaths, setMergePaths] = useState<Set<string>>(() => new Set(initial.mergePaths));
  const [modalOpen, setModalOpen] = useState(false);
  const [detailCard, setDetailCard] = useState<WeakCard | null>(null);
  const [autoOpenSeen, setAutoOpenSeen] = useState(false);
  const hasAutoRequest = (autoOpenRemedial || location.state?.openRemedial === true) && !!data;
  if (hasAutoRequest !== autoOpenSeen) {
    setAutoOpenSeen(hasAutoRequest);
    if (hasAutoRequest && (data?.canRemedial || initial.mergePaths.length > 0)) setModalOpen(true);
  }
  useEffect(() => {
    if (autoOpenRemedial && data) onAutoOpenHandled?.();
  }, [autoOpenRemedial, data, onAutoOpenHandled]);
  useEffect(() => {
    const refresh = () => {
      if (!modalOpen) setReload((v) => v + 1);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [modalOpen]);

  const { cards: pool, mergedIds } = mergeWeaknessPool(data?.cards ?? [], data?.pendingCards ?? [], mergePaths);
  const filtered = filterWeakCards(pool, filters);
  const pagination = weaknessPage(filtered.length, page);
  const visibleCards = filtered.slice(pagination.from, pagination.to);
  const picked = scope === "selected" ? pool.filter((c) => selected.has(c.cardId)) : filtered;
  const needsMerge = picked.some((c) => c.remedialPathId && !mergePaths.has(c.remedialPathId));
  const canCreate = picked.length >= REMEDIAL_MIN_CARDS && !needsMerge;
  const preview: WeaknessResponse | null = data ? { ...data, total: picked.length, cards: picked,
    groups: Object.fromEntries(GROUP_TABS.map((t) => [t.key, weaknessFilterGroups(picked, t.key)])) as WeaknessResponse["groups"], canRemedial: canCreate } : null;
  const update = (patch: Partial<WeaknessFilters>) => { setFilters((f) => ({ ...normalizeWeaknessFilters(f), ...patch })); setPage(1); };
  const reset = () => { setFilters(emptyWeaknessFilters()); setPage(1); };
  const toggleReason = (r: WeaknessReason) => update({ reasons: filters.reasons.includes(r) ? filters.reasons.filter((v) => v !== r) : [...filters.reasons, r] });
  const toggleFacet = (by: WeaknessGroupBy, value: string) => update({ [by]: filters[by].includes(value) ? filters[by].filter(v => v !== value) : [...filters[by], value] });
  const hasFilters = filters.reasons.length > 0 || GROUP_TABS.some(t => filters[t.key].length > 0) || !!filters.query;
  const viewState = { filters, selected: [...selected], mergePaths: [...mergePaths], scope, page: pagination.page };
  const openFullList = () => {
    navigate(location.pathname + location.search, { replace: true, state: { ...location.state, weakness: viewState } });
    navigate("/roadmap/weaknesses", { state: { weakness: viewState } });
  };

  return <section aria-labelledby={`${base}-title`} className="p-space-md rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs flex flex-col gap-4 min-w-0">
    {fullPage && <Link to="/roadmap" state={{ weakness: viewState }} className="self-start text-sm font-medium text-blue-700 hover:underline">← Về lộ trình</Link>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={`${base}-title`} className="text-title-md font-semibold flex items-center gap-2"><span aria-hidden="true" className="material-symbols-outlined text-primary">troubleshoot</span>Điểm yếu</h2>
      <span className="text-xs text-outline">{WEAKNESS_DAYS} ngày gần đây · <button type="button" onClick={() => setReload((v) => v+1)} className="text-primary hover:underline">Cập nhật</button></span>
    </div>
    {result.loading ? <p aria-live="polite" className="text-sm text-outline">Đang phân tích điểm yếu…</p> : result.error || !data ? <p role="alert" className="text-sm text-error">Không tải được điểm yếu: {result.error ?? "Dữ liệu trống"}</p> : <>
      <p className="text-sm" aria-live="polite"><strong className="text-2xl text-tertiary">{pool.length}</strong> từ cần củng cố{mergedIds.size > 0 && ` · ${pool.length-mergedIds.size} từ hiện tại + ${mergedIds.size} từ còn tồn đã gộp`}</p>
      {!!data.pendingPaths?.length && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex flex-col gap-2 text-sm text-amber-950">
        <p className="font-semibold">Bạn còn {data.pendingPaths.length} lộ trình củng cố chưa hoàn thành · {data.pendingPaths.reduce((n,p) => n+p.remaining,0)} từ cần củng cố.</p>
        {data.pendingPaths.map((p) => <div key={p.pathId} className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-2">
          <div><Link className="font-semibold underline" to={`/roadmap/${encodeURIComponent(p.pathId)}`}>{p.title}</Link><span> · {p.remaining} từ{p.overdue ? " · Quá hạn chưa hoàn thành" : ""}</span>{p.transferred > 0 && <span> · Đã chuyển {p.transferred} từ</span>}</div>
          <div className="flex flex-wrap items-center gap-3"><Link className="underline" to={`/roadmap/${encodeURIComponent(p.pathId)}`}>{p.overdue ? "Học bù / cân lại / kéo dài" : "Tiếp tục học"}</Link>
            <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={mergePaths.has(p.pathId)} onChange={(e) => { setMergePaths((prev) => { const next = new Set(prev); if(e.target.checked) next.add(p.pathId); else next.delete(p.pathId); return next; }); setPage(1); }} />Gộp phần còn tồn</label></div>
        </div>)}
      </div>}
      {fullPage ? <>
      <input type="search" value={filters.query} onChange={(e) => update({ query: e.target.value })} aria-label="Tìm trong các từ yếu" placeholder="Tìm từ, cách đọc hoặc nghĩa tiếng Việt…" className="w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm" />
      <div className="relative grid grid-cols-5 gap-1.5 sm:gap-2">
        <WeaknessFilterDropdown label="Lý do" allLabel="Tất cả lý do" selected={filters.reasons} onClear={() => update({ reasons: [] })} onToggle={value => toggleReason(value as WeaknessReason)}
          options={REASON_ORDER.map(r => {
            const eligible = filterWeakCards(pool, { ...filters, reasons: [] });
            const n = eligible.filter(c => c.reasons.includes(r)).length;
            const pending = eligible.filter(c => mergedIds.has(c.cardId) && c.reasons.includes(r)).length;
            return { value: r, label: REASON_LABELS[r], count: n, hint: `${REASON_HINTS[r]}${pending ? ` · Gồm ${pending} từ còn tồn đã gộp` : ""}` };
          })} />
        {GROUP_TABS.map(t => <WeaknessFilterDropdown key={t.key} label={t.label} selected={filters[t.key]} onClear={() => update({ [t.key]: [] })} onToggle={value => toggleFacet(t.key, value)}
          options={weaknessFilterGroups(filterWeakCards(pool, { ...filters, [t.key]: [] }), t.key).map(g => ({ value: g.key, label: groupLabel(t.key, g), count: g.count }))} />)}
      </div>
      {hasFilters && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Đang lọc:</span>{filters.reasons.map(r=><button type="button" key={r} className={filterTag} onClick={()=>toggleReason(r)}>{REASON_LABELS[r]} ×</button>)}{GROUP_TABS.flatMap(t=>filters[t.key].map(value=><button type="button" key={`${t.key}:${value}`} className={filterTag} onClick={()=>toggleFacet(t.key,value)}>{t.label}: {t.key==="kind"?(TYPE_LABELS[value]??value):t.key==="deck"?(pool.find(c=>c.deckId===value)?.deckTitle??"Bộ thẻ"):value} ×</button>))}{filters.query && <button type="button" className={filterTag} onClick={()=>update({query:""})}>Từ khóa: {filters.query} ×</button>}<button type="button" onClick={reset} className="text-primary underline">Xóa tất cả bộ lọc</button></div>}
      <div className="flex flex-wrap justify-between gap-2 text-sm"><strong>{filtered.length} từ phù hợp{mergedIds.size > 0 && <span className="ml-1 font-normal text-on-surface-variant">({filtered.filter(c=>mergedIds.has(c.cardId)).length} từ còn tồn)</span>}</strong><div className="flex gap-3"><button type="button" className="text-primary hover:underline" onClick={()=>{setSelected(new Set(filtered.map((c)=>c.cardId)));setScope("selected");}}>Chọn tất cả kết quả</button><button type="button" className="text-primary hover:underline" onClick={()=>setSelected(new Set())}>Bỏ chọn</button></div></div>
      {!filtered.length ? <p className="text-sm text-outline">{hasFilters?"Không có từ phù hợp. Hãy bỏ bớt bộ lọc.":data.pendingPaths?.length?"Các từ đang chờ củng cố đã được xếp vào những lộ trình ở trên.":"Chưa có từ cần củng cố. Tiếp tục giữ nhịp ôn của bạn."}</p> : <ul className={`grid gap-3 sm:grid-cols-2 ${fullPage ? "xl:grid-cols-4" : ""}`}>
        {visibleCards.map(card => <WeaknessWordCard key={card.cardId} card={card} selected={selected.has(card.cardId)} onSelect={checked => {
          setSelected(previous => { const next = new Set(previous); if (checked) next.add(card.cardId); else next.delete(card.cardId); return next; });
          setScope("selected");
        }} onReason={toggleReason} onDetails={() => setDetailCard(card)} />)}
      </ul>}
      {fullPage && filtered.length > 0 && <nav aria-label="Trang danh sách từ cần củng cố" className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <span className="text-sm text-slate-500">{pagination.from + 1}–{pagination.to} / {filtered.length} từ</span>
        <div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={pagination.page === 1} onClick={() => setPage(pagination.page - 1)}>Trước</Button>
          <span className="text-sm">Trang {pagination.page} / {pagination.pages}</span><Button variant="outline" size="sm" disabled={pagination.page === pagination.pages} onClick={() => setPage(pagination.page + 1)}>Sau</Button></div>
      </nav>}
      <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="font-semibold mb-2">Từ đưa vào lộ trình mới</legend><label className="flex items-center gap-1.5"><input type="radio" name={`${base}-scope`} checked={scope==="filtered"} onChange={()=>setScope("filtered")}/>Toàn bộ kết quả đã lọc ({filtered.length})</label><label className="flex items-center gap-1.5"><input type="radio" name={`${base}-scope`} checked={scope==="selected"} onChange={()=>setScope("selected")}/>Các từ đã đánh dấu ({pool.filter((c)=>selected.has(c.cardId)).length})</label></fieldset>
      {needsMerge && <p role="status" className="text-xs text-amber-800">Có từ đã được xếp lịch. Chọn “Gộp phần còn tồn” ở lộ trình tương ứng để chuyển sang kế hoạch mới, tránh học trùng.</p>}
      <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" disabled={!canCreate} onClick={()=>setModalOpen(true)}>Tạo lộ trình từ {picked.length} từ</Button><span className="text-xs text-outline">{picked.length<REMEDIAL_MIN_CARDS?"Chọn ít nhất 1 từ để tạo lộ trình.":picked.length>150?"Bạn có thể chọn số từ muốn học ở bước tiếp theo (tối đa 150 từ mỗi lộ trình).":"Bạn sẽ xem lại số từ và lộ trình nguồn trước khi tạo."}</span></div>
      </> : pool.length > 0 && <div className="flex flex-wrap items-center gap-2">
        {/* Trang Lộ trình chỉ hiện tóm tắt + hành động; tìm/lọc/chọn từ nằm ở /roadmap/weaknesses. Modal tạo vẫn ở đây cho ?remedial=1. */}
        <Button type="button" size="sm" disabled={!canCreate} onClick={() => setModalOpen(true)}>Tạo lộ trình bổ khuyết ({picked.length} từ)</Button>
        <Button type="button" variant="outline" size="sm" onClick={openFullList}>Xem và chọn từ</Button>
      </div>}
    </>}
    <CreateRemedialModal isOpen={modalOpen} onClose={()=>setModalOpen(false)} weakness={preview} cardIds={picked.map((c)=>c.cardId)} mergePathIds={[...mergePaths]} initialRequest={location.state?.remedialConfig} returnState={{ ...location.state, weakness: viewState }} />
    {detailCard && <WeaknessWordDetails card={detailCard} onClose={() => setDetailCard(null)} />}
  </section>;
};
