import React from "react";

// Ba nhóm thẻ của lộ trình giữ cùng màu + icon ở mọi nơi (danh sách, khối hôm nay, lịch từng buổi) để nhìn màu là biết nhóm.
const KINDS = {
  due: { label: "Ôn", icon: "history", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  new: { label: "Mới", icon: "fiber_new", className: "bg-blue-50 text-blue-700 border-blue-200" },
  behind: { label: "Nợ", icon: "pending_actions", className: "bg-rose-50 text-rose-700 border-rose-200" },
} as const;

export type CountKind = keyof typeof KINDS;

export const CountChip: React.FC<{ kind: CountKind; count: number }> = ({ kind, count }) => {
  const k = KINDS[kind];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold tabular-nums ${k.className}`}>
      <span aria-hidden="true" className="material-symbols-outlined text-[14px]">{k.icon}</span>
      {k.label} {count}
    </span>
  );
};
