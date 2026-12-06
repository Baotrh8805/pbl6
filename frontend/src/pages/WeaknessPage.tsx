import { WeaknessCard } from "@/features/insights/components/WeaknessCard";

export const WeaknessPage = () => <section className="flex flex-col gap-5 pb-12">
  <header><h1 className="text-2xl font-bold text-slate-900">Các từ cần củng cố</h1><p className="mt-1 text-sm text-slate-500">Chọn các từ hay quên hoặc sai nhiều để tạo lộ trình ôn tập.</p></header>
  <WeaknessCard fullPage />
</section>;
