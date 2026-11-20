export const CreatedDeckNotice = ({ count }: { count: number }) => count > 0 ? (
  <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
    <span aria-hidden="true" className="material-symbols-outlined text-[20px]">check_circle</span>
    Đã tạo thành công {count} bộ thẻ. Các bộ vừa tạo được đánh dấu “Mới tạo” bên dưới.
  </p>
) : null;
