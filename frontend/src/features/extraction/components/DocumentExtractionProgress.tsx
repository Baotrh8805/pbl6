import type { ExtractionStage } from "@/types/api.types";

const steps = [
  { stage: "TEXT", label: "Đọc & OCR văn bản", icon: "document_scanner" },
  { stage: "ANALYZE", label: "Nhận diện bài học", icon: "manage_search" },
  { stage: "ENRICH", label: "Dịch & sắp xếp buổi", icon: "translate" },
] as const;

export function DocumentExtractionProgress({ stage, filename, startPage, endPage }: {
  stage: ExtractionStage | "READ";
  filename?: string;
  startPage?: number;
  endPage?: number;
}) {
  const current = stage === "DONE" ? steps.length : Math.max(0, steps.findIndex((step) => step.stage === stage));
  return (
    <div role="status" aria-live="polite" className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 via-white to-indigo-50 px-5 py-10 sm:px-8 text-center space-y-5">
      <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
        <span className="absolute inset-0 rounded-2xl border-2 border-blue-200 border-t-blue-600 animate-spin motion-reduce:animate-none" />
        <span aria-hidden="true" className="material-symbols-outlined text-[30px]">document_scanner</span>
      </div>
      <div>
        <h4 className="text-lg font-bold text-slate-900">Hệ thống đang đọc và bóc tách tài liệu</h4>
        {filename && <p className="mx-auto mt-2 max-w-lg break-words text-sm font-medium text-blue-800">{filename}</p>}
        {startPage && endPage && <p className="mt-1 text-sm text-blue-700">Trang {startPage} – {endPage}</p>}
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-600">
          Đang OCR, nhận diện cấu trúc bài học và trích xuất từ vựng từ nội dung tài liệu. Tài liệu nhiều trang có thể cần thêm thời gian.
        </p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3 text-left">
        {steps.map((step, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={step.stage} aria-current={active ? "step" : undefined}
              className={`rounded-xl border px-3 py-3 ${done ? "border-emerald-200 bg-emerald-50 text-emerald-800" : active ? "border-blue-300 bg-blue-100/60 text-blue-800" : "border-slate-200 bg-white/70 text-slate-400"}`}>
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={`material-symbols-outlined text-[21px] ${active ? "animate-spin motion-reduce:animate-none" : ""}`}>{done ? "check_circle" : active ? "autorenew" : step.icon}</span>
                <span className="text-sm font-semibold">{step.label}</span>
              </div>
              <p className="mt-1 pl-7 text-xs">{done ? "Hoàn tất" : active ? "Đang xử lý" : "Chờ đến bước này"}</p>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-slate-500">Vui lòng giữ cửa sổ này mở. Xử lý xong sẽ tự chuyển sang thiết kế lộ trình.</p>
    </div>
  );
}
