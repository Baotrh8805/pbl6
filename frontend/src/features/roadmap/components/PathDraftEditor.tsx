import React, { useEffect, useRef, useState } from "react";
import type { LearningPath, LearningPathPatch } from "@/types/api.types";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { canViewExtractionDiagnostics, geminiReasonText } from "@/features/extraction/extractionUtils";
import { useAuth } from "@/context/useAuth";
import {
  ALL_WEEK,
  DEFAULT_DAILY_CAP,
  ENRICH_LOCK_HINT,
  MAX_DAILY_CAP,
  MAX_DAYS,
  MIN_DAILY_CAP,
  MIN_DAYS,
  activateBlockReason,
  canMergeIntoPrevious,
  canReEnrichPath,
  capFieldError,
  chapterLayoutKey,
  daysFieldError,
  enrichCooldownLeft,
  enrichNoticeReason,
  formatCountdown,
  isValidDailyCap,
  isValidDays,
  isValidStudyDays,
  studyDaysLabel,
  suggestDaysLabel,
} from "@/features/roadmap/roadmapUtils";
import { ChapterDraftCard } from "./ChapterDraftCard";
import { PathSourceTextPanel } from "./PathSourceTextPanel";
import { RecheckPathConflictsButton } from "./RecheckPathConflictsButton";
import { StudyDaysToggles } from "./StudyDaysToggles";
import { MovePathCardsModal } from "./MovePathCardsModal";

/** Giá trị đang gõ gửi kèm khi kích hoạt (blur-commit có thể chưa xong). */
export interface ActivateValues {
  title: string;
  startDate: string;
  totalDays: number;
  dailyCap: number;
  studyDays: string;
}

interface PathDraftEditorProps {
  path: LearningPath;
  /** Chỉ bật khi đang kích hoạt; lưu khi blur không khoá ô nhập (server là nguồn đúng, tải lại sau mỗi lần lưu). */
  activating: boolean;
  error: string | null;
  onPatchPath: (patch: LearningPathPatch) => void;
  onRenameChapter: (cid: string, title: string) => void;
  onMergeUp: (cid: string) => Promise<void>;
  onItemsPatched: () => void;
  onActivate: (values: ActivateValues) => void;
  /** "Dịch lại nghĩa" (POST /enrich) khi Gemini hết hạn mức / lỗi ở bước dịch. */
  onEnrich: () => void;
  enriching: boolean;
  /** Spec 21/10: sửa văn bản gốc (OCR hạ cấp vì Gemini quá tải) rồi phân tích lại (PUT /text); nơi gọi hỏi xác nhận + poll. */
  onReanalyzeText: (text: string) => Promise<void>;
}

const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (e.key === "Enter") e.currentTarget.blur();
};

/**
 * Ô lưu-khi-blur tách riêng từng trường (LP-12): mỗi ô nhớ giá trị server lần nó thấy (`src`), chỉ reset ô đó khi server
 * trả giá trị khác — lưu ô này không xoá chữ đang gõ ở ô kia.
 */
function useField(server: string) {
  const [f, setF] = useState({ src: server, value: server });
  if (f.src !== server) setF({ src: server, value: server });
  const set = (value: string) => setF({ src: server, value });
  const reset = () => setF({ src: server, value: server });
  return { value: f.value, set, reset };
}

export const PathDraftEditor: React.FC<PathDraftEditorProps> = ({
  path,
  activating,
  error,
  onPatchPath,
  onRenameChapter,
  onMergeUp,
  onItemsPatched,
  onActivate,
  onEnrich,
  enriching,
  onReanalyzeText,
}) => {
  const { userProfile } = useAuth();
  const showDiagnostics = canViewExtractionDiagnostics(userProfile?.role);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [allocationOpen, setAllocationOpen] = useState(false);
  const serverCap = path.dailyCap ?? DEFAULT_DAILY_CAP;
  const serverMask = path.studyDays ?? ALL_WEEK;
  const title = useField(path.title);
  const days = useField(String(path.totalDays));
  const start = useField(path.startDate);
  const cap = useField(String(serverCap));
  const mask = useField(serverMask);
  // Số ngày / trần sai: giữ nguyên chữ đang gõ + báo lỗi ngay dưới ô (không lặng lẽ trả về giá trị server). Lỗi hiện
  // sau khi rời ô (blur / Enter) và tự mất khi sửa đúng; gửi PATCH chỉ khi hợp lệ.
  const [daysTouched, setDaysTouched] = useState(false);
  const [capTouched, setCapTouched] = useState(false);
  const daysError = daysTouched ? daysFieldError(days.value) : null;
  const capError = capTouched ? capFieldError(cap.value) : null;

  const commitTitle = () => {
    const next = title.value.trim();
    if (!next) title.reset();
    else if (next !== path.title) onPatchPath({ title: next });
  };
  const commitDays = () => {
    setDaysTouched(true);
    const n = Number(days.value);
    if (daysFieldError(days.value) === null && n !== path.totalDays) onPatchPath({ totalDays: n });
  };
  const commitStart = () => {
    if (!start.value) start.reset();
    else if (start.value !== path.startDate) onPatchPath({ startDate: start.value });
  };
  const commitCap = () => {
    setCapTouched(true);
    const n = Number(cap.value);
    if (capFieldError(cap.value) === null && n !== serverCap) onPatchPath({ dailyCap: n });
  };
  // Bật/tắt ngày học lưu ngay (không có blur); giữ bản cục bộ để nút đổi màu tức thì trong lúc chờ server.
  const toggleMask = (next: string) => {
    mask.set(next);
    if (isValidStudyDays(next) && next !== serverMask) onPatchPath({ studyDays: next });
  };

  const chapters = path.chapters ?? [];
  const skipped = path.job?.stats?.skippedSections ?? [];
  const totalCards = chapters.reduce((s, c) => s + c.cardCount, 0);
  const perDay = Math.ceil(totalCards / Math.max(path.totalDays, 1));
  const daysNum = Number(days.value);
  const capNum = Number(cap.value);
  const suggested = path.suggestedDays != null && path.suggestedDays > 0 ? path.suggestedDays : null;
  const showSuggest = suggested !== null && suggested !== path.totalDays;

  // Dịch lại nghĩa: server chặn 5 phút kể từ `job.stats.enrichedAt` (429) và chỉ khi có mốc đó, nên đếm ngược duy nhất
  // theo mốc server (worker ghi mốc ngay khi nhận việc; trang tải lại sau mỗi lỗi). Chỉ tick khi còn phải chờ để không
  // render lại cả trang mỗi giây vô ích.
  const canEnrich = canReEnrichPath(path.job);
  const enrichedAt = path.job?.stats?.enrichedAt;
  const [cooldownLeft, setCooldownLeft] = useState(0);
  useEffect(() => {
    if (!canEnrich) return;
    const update = () => {
      const ms = enrichCooldownLeft(enrichedAt, Date.now());
      setCooldownLeft(ms);
      return ms;
    };
    if (update() <= 0) return;
    const timer = window.setInterval(() => {
      if (update() <= 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [canEnrich, enrichedAt]);
  // Đang dịch lại nghĩa: server trả 409 cho mọi thay đổi cấu trúc chương của bản nháp (số ngày, trần, chọn thẻ, gộp, tên chương,
  // kích hoạt) — cùng một quy tắc cho bản nhận ra chương lẫn không — nên khoá đúng các ô ấy thay vì để ô giữ số vừa gõ mà server
  // không lưu. Vòng poll của trang chạy tới khi job xong (isPathBusy) nên khoá tự mở.
  const jobRunning = path.job?.status === "QUEUED" || path.job?.status === "RUNNING";
  // F2: mỗi lần "Kiểm tra lại mâu thuẫn" đổi reloadKey để chương đang mở tải lại `conflicts` của từng mục.
  const [recheckCount, setRecheckCount] = useState(0);
  // Đổi số ngày / trần: server chia lại mục giữa các chương "Ngày N" mà giữ id (và có khi cả số thẻ) của chương đầu -> chương đang
  // mở phải tải lại, không thì vẫn hiện mục nay đã thuộc chương khác và bỏ tick ở đó là bỏ nhầm thẻ của chương kia.
  const chapterItemsKey = `${path.job?.status ?? ""}|${enrichedAt ?? ""}|${recheckCount}|${path.totalDays}|${serverCap}`;
  // Chọn / bỏ chọn thẻ ở MỘT chương cũng làm server chia lại các chương "Ngày N" khác (chương là xô ngày của thẻ đang chọn):
  // mọi chương đang mở tải lại ngầm khi bố cục bất kỳ chương nào đổi, không chỉ khi số thẻ của chính nó đổi.
  const layoutKey = chapterLayoutKey(chapters);

  const blockReason = activateBlockReason({ totalCards, daysError, capError, jobRunning });
  const activate = () => {
    // Ô số đang sai (kể cả chưa rời ô): hiện lỗi thay vì kích hoạt bằng giá trị cũ của server.
    if (daysFieldError(days.value) || capFieldError(cap.value)) {
      setDaysTouched(true);
      setCapTouched(true);
      return;
    }
    onActivate({
      title: title.value.trim() || path.title,
      startDate: start.value || path.startDate,
      totalDays: isValidDays(daysNum) ? daysNum : path.totalDays,
      dailyCap: isValidDailyCap(capNum) ? capNum : serverCap,
      studyDays: isValidStudyDays(mask.value) ? mask.value : serverMask,
    });
  };

  // Lỗi thao tác (gộp chương, lưu...) hiện ở đầu khối: cuộn tới để thấy được cả khi đang ở chương cuối.
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  // Chưa cấu hình khoá Gemini (dịch lại vô ích): chỉ báo vì sao thẻ dùng nghĩa tiếng Anh, như trang bóc tách.
  const enrichNotice = jobRunning ? null : enrichNoticeReason(path.job);

  return (
    <div className="flex flex-col gap-space-md">
      {error && (
        <p
          ref={errorRef}
          role="alert"
          className="scroll-mt-20 p-3 rounded-lg bg-error/10 border border-error/20 text-error text-body-sm break-words"
        >
          {error}
        </p>
      )}

      {enrichNotice && showDiagnostics && (
        <p
          role="status"
          className="p-3 rounded-lg bg-surface-container-low border border-surface-container-high text-on-surface-variant text-body-sm flex items-start gap-1.5"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0 text-primary">translate</span>
          <span>
            {geminiReasonText(enrichNotice)} nên chưa có nghĩa tiếng Việt; thẻ đang dùng nghĩa tiếng Anh. Bạn vẫn sửa được
            nghĩa từng thẻ khi mở chương bên dưới.
          </span>
        </p>
      )}

      {path.job?.ocrDegraded && !jobRunning && (
        <div className="p-3 rounded-lg bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-body-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="flex items-start gap-1.5 min-w-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">warning</span>
            <span>Một số trang OCR chưa được AI soát lại (dịch vụ AI quá tải hoặc tài liệu dài); thẻ có thể sai chữ.</span>
          </span>
          {showDiagnostics && !sourceOpen && (
            <Button variant="outline" size="sm" onClick={() => setSourceOpen(true)} disabled={activating} className="shrink-0">
              Xem/sửa văn bản gốc
            </Button>
          )}
        </div>
      )}

      {showDiagnostics && sourceOpen && (
        <PathSourceTextPanel
          pathId={path.id}
          onReanalyze={onReanalyzeText}
          onClose={() => setSourceOpen(false)}
          disabled={activating || jobRunning}
        />
      )}

      {jobRunning && (
        <p role="status" className="p-3 rounded-lg bg-primary-fixed text-on-primary-fixed text-body-sm flex items-center gap-2">
          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-current animate-pulse shrink-0" />
          Đang dịch lại nghĩa tiếng Việt cho các thẻ còn thiếu… Danh sách thẻ sẽ tự cập nhật khi xong.
        </p>
      )}

      {canEnrich && !jobRunning && showDiagnostics && (
        <div className="p-3 rounded-lg bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-body-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="flex items-start gap-1.5 min-w-0">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">translate</span>
            <span>
              {geminiReasonText(path.job?.stats?.enrichReason ?? "error")} nên chưa dịch được nghĩa tiếng Việt; thẻ đang dùng nghĩa
              tiếng Anh. Bạn có thể dịch lại bây giờ hoặc sau khi kích hoạt.
            </span>
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={onEnrich}
            isLoading={enriching}
            disabled={enriching || cooldownLeft > 0 || activating}
            className="shrink-0"
          >
            {cooldownLeft > 0 ? `Thử lại sau ${formatCountdown(cooldownLeft)}` : "Dịch lại nghĩa"}
          </Button>
        </div>
      )}

      <div className="p-space-md rounded-2xl bg-surface-container-lowest border border-surface-container-high flex flex-col gap-space-sm">
        <Input
          label="Tên lộ trình"
          name="path-title"
          value={title.value}
          maxLength={100}
          onChange={(e) => title.set(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={blurOnEnter}
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-space-sm">
          <Input
            label="Số ngày học"
            name="path-days"
            type="number"
            inputMode="numeric"
            min={MIN_DAYS}
            max={MAX_DAYS}
            value={days.value}
            disabled={jobRunning}
            onChange={(e) => days.set(e.target.value)}
            onBlur={commitDays}
            onKeyDown={blurOnEnter}
            aria-invalid={!!daysError}
            aria-describedby={jobRunning ? "path-enrich-lock" : undefined}
            error={daysError ?? undefined}
            helperText={`Từ ${MIN_DAYS} đến ${MAX_DAYS} ngày`}
          />
          <Input
            label="Ngày bắt đầu"
            name="path-start"
            type="date"
            value={start.value}
            onChange={(e) => start.set(e.target.value)}
            onBlur={commitStart}
            onKeyDown={blurOnEnter}
          />
          <Input
            label="Trần thẻ mỗi ngày"
            name="path-cap"
            type="number"
            inputMode="numeric"
            min={MIN_DAILY_CAP}
            max={MAX_DAILY_CAP}
            value={cap.value}
            disabled={jobRunning}
            onChange={(e) => cap.set(e.target.value)}
            onBlur={commitCap}
            onKeyDown={blurOnEnter}
            aria-invalid={!!capError}
            aria-describedby={jobRunning ? "path-enrich-lock" : undefined}
            error={capError ?? undefined}
            helperText={`Mới + ôn dự báo, ${MIN_DAILY_CAP}–${MAX_DAILY_CAP}`}
          />
        </div>
        {jobRunning && (
          <p id="path-enrich-lock" className="text-body-sm text-on-surface-variant flex items-start gap-1.5">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">lock</span>
            <span>{ENRICH_LOCK_HINT}</span>
          </p>
        )}

        <StudyDaysToggles mask={mask.value} onChange={toggleMask} disabled={activating} />

        {showSuggest && (
          <p className="text-body-sm text-on-surface flex flex-wrap items-center gap-x-2 gap-y-1">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">lightbulb</span>
            <span>{suggestDaysLabel(suggested, totalCards)} với trần {serverCap} thẻ.</span>
            <button
              type="button"
              disabled={activating || jobRunning}
              onClick={() => {
                days.set(String(suggested));
                onPatchPath({ totalDays: suggested });
              }}
              className="px-2.5 py-1 rounded-lg text-label-md font-semibold text-primary hover:bg-primary/10 transition-colors disabled:opacity-60"
            >
              Áp dụng
            </button>
          </p>
        )}
        {path.overCap && (
          <p role="alert" className="text-body-sm text-error flex items-start gap-1.5">
            <span aria-hidden="true" className="material-symbols-outlined text-[18px] shrink-0">warning</span>
            <span>
              Với {path.totalDays} ngày và trần {serverCap} thẻ/ngày, lịch sẽ vượt trần ở một số ngày. Hãy tăng số ngày
              {suggested ? ` (gợi ý ${suggested})` : ""} hoặc nâng trần.
            </span>
          </p>
        )}

        <p className="text-body-sm text-on-surface-variant flex items-start gap-1.5">
          <span aria-hidden="true" className="material-symbols-outlined text-[18px] text-primary">info</span>
          <span>
            {path.chaptersDetected
              ? `Đã nhận dạng ${chapters.length} chương theo cấu trúc tài liệu.`
              : "Không nhận ra chương trong tài liệu, đã chia theo ngày: các chương «Ngày N» tự chia lại theo số ngày, trần thẻ và thẻ đang chọn. Đặt tên riêng cho một chương để giữ nguyên thẻ của nó và gộp được chương sau vào."}
            {skipped.length > 0 && ` Đã bỏ qua: ${skipped.join(", ")}.`}
          </span>
        </p>
      </div>

      {chapters.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-body-sm text-on-surface-variant">
            Đối chiếu lại các mục với nguồn tri thức chuẩn mới nhất (mục mâu thuẫn được đánh dấu trong từng chương).
          </p>
          {/* Lộ trình server trả về bỏ qua: tải lại qua onItemsPatched như mọi thao tác sửa mục để trang giữ một nguồn đúng */}
          <RecheckPathConflictsButton
            pathId={path.id}
            disabled={activating || jobRunning}
            onUpdated={() => {
              setRecheckCount((c) => c + 1);
              onItemsPatched();
            }}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-4">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="material-symbols-outlined rounded-xl bg-blue-600 p-2 text-white">auto_stories</span>
          <div><p className="text-sm font-bold text-slate-900">Phân bổ thẻ theo chương và ngày học</p><p className="text-xs text-slate-500">Xem, sửa từ và chuyển thẻ trước khi chốt lộ trình.</p></div>
        </div>
        <Button type="button" size="sm" disabled={activating || jobRunning} onClick={() => setAllocationOpen(true)}>Mở bảng phân bổ thẻ</Button>
      </div>
      {allocationOpen && <MovePathCardsModal path={path} onClose={() => setAllocationOpen(false)} onMoved={() => onItemsPatched()} />}

      {chapters.length === 0 ? (
        <p className="text-body-sm text-on-surface-variant">Bản nháp chưa có chương nào.</p>
      ) : (
        <ol className="flex flex-col gap-space-sm">
          {chapters.map((ch, i) => (
            <ChapterDraftCard
              key={ch.id}
              path={path}
              pathId={path.id}
              chapter={ch}
              index={i}
              canMergeUp={canMergeIntoPrevious(path.chaptersDetected, chapters[i - 1]?.title)}
              activating={activating}
              locked={jobRunning}
              onRename={onRenameChapter}
              onMergeUp={onMergeUp}
              onItemsPatched={onItemsPatched}
              reloadKey={chapterItemsKey}
              layoutKey={layoutKey}
            />
          ))}
        </ol>
      )}

      {/* Dính đáy khung nhìn khi cuộn; nằm cuối luồng nên không che chương cuối. */}
      <div className="sticky bottom-3 z-20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-surface-container-lowest/95 backdrop-blur-md border border-surface-container-high shadow-lg">
        <div className="min-w-0 flex flex-col gap-0.5">
          <p className="text-label-md text-on-surface">
            {chapters.length} chương · {totalCards} thẻ · ~{perDay} thẻ mới/ngày · {studyDaysLabel(serverMask)}
          </p>
          {blockReason && (
            <p id="path-activate-hint" className="text-label-sm text-error flex items-start gap-1">
              <span aria-hidden="true" className="material-symbols-outlined text-[16px] shrink-0">info</span>
              {blockReason}
            </p>
          )}
        </div>
        <Button
          size="md"
          onClick={activate}
          isLoading={activating}
          disabled={activating || blockReason !== null}
          aria-describedby={blockReason ? "path-activate-hint" : undefined}
          className="shrink-0"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">rocket_launch</span>
          Tạo lộ trình
        </Button>
      </div>
    </div>
  );
};
