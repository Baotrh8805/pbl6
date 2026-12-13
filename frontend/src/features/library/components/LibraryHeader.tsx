import React from "react";
import { Link } from "react-router-dom";

// Tiêu đề trang Thư viện + lối tắt đóng góp bộ thẻ ("Bộ thẻ của tôi" đã có ở sidebar).
export const LibraryHeader: React.FC = () => (
  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <h1 className="font-headline-lg text-headline-lg font-bold text-primary tracking-tight">
        Thư viện cộng đồng
      </h1>
    </div>

    <div className="flex items-center gap-3 self-start lg:self-auto shrink-0">
      <Link
        to="/decks/new"
        className="flex items-center gap-2 px-space-md py-2.5 rounded-xl bg-surface-container-lowest text-primary font-label-md text-label-md shadow-xs hover:bg-surface-container-low border border-surface-container-high transition-all"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">publish</span>
        <span>Đóng Góp Bộ Thẻ Mới</span>
      </Link>
    </div>
  </div>
);

interface SaveSuccessToastProps {
  message: string;
  onOpenDecks: () => void;
}

// Toast báo lưu bộ thẻ thành công (trang cha lo hẹn giờ ẩn).
export const SaveSuccessToast: React.FC<SaveSuccessToastProps> = ({ message, onOpenDecks }) => (
  <div
    role="status"
    className="fixed top-20 right-6 z-50 flex items-center gap-3 p-4 rounded-xl bg-primary text-on-primary shadow-2xl border border-secondary/40 animate-in fade-in slide-in-from-top-4"
  >
    <span aria-hidden="true" className="material-symbols-outlined text-secondary-fixed text-[24px]">
      check_circle
    </span>
    <div className="text-sm">
      <p className="font-semibold">{message}</p>
    </div>
    <button
      type="button"
      onClick={onOpenDecks}
      className="px-3 py-1 rounded-lg bg-surface-container-lowest text-primary font-semibold text-xs hover:bg-surface-container-low transition-colors ml-2"
    >
      Mở bộ thẻ
    </button>
  </div>
);
