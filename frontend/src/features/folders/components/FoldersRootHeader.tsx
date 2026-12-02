import { Link } from "react-router-dom";

export function FoldersRootHeader({ onCreateFolder }: { onCreateFolder: () => void }) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
          Thư mục học
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
        <button
          type="button"
          onClick={onCreateFolder}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            create_new_folder
          </span>
          <span>Tạo Thư Mục Mới</span>
        </button>
        <Link
          to="/library"
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors shadow-2xs"
        >
          <span aria-hidden="true" className="material-symbols-outlined text-[18px]">
            auto_stories
          </span>
          <span>Thư viện bộ thẻ</span>
        </Link>
      </div>
    </div>
  );
}
