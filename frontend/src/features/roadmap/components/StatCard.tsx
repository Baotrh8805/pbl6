import React from "react";
import { Link } from "react-router-dom";

interface StatCardProps {
  icon: string;
  /** Màu nền + chữ của ô icon. */
  tone: string;
  value: number;
  label: string;
  /** Có thì cả ô là link (kèm mũi tên); "#..." cuộn tới khối trong trang. */
  href?: string;
}

export const StatCard: React.FC<StatCardProps> = ({ icon, tone, value, label, href }) => {
  const body = (
    <>
      <span aria-hidden="true" className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center ${tone}`}>
        <span className="material-symbols-outlined text-[24px]">{icon}</span>
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-2xl font-bold text-on-surface tabular-nums leading-tight">{value}</span>
        <span className="block text-sm text-on-surface-variant">{label}</span>
      </span>
      {href && <span aria-hidden="true" className="material-symbols-outlined text-on-surface-variant">chevron_right</span>}
    </>
  );
  const box = "flex items-center gap-4 p-4 rounded-2xl bg-surface-container-lowest border border-surface-container-high shadow-xs";
  if (!href) return <div className={box}>{body}</div>;
  const linkBox = `${box} hover:border-primary/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40`;
  return href.startsWith("#") ? <a href={href} className={linkBox}>{body}</a> : <Link to={href} className={linkBox}>{body}</Link>;
};
