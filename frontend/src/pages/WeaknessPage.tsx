import { WeaknessCard } from "@/features/insights/components/WeaknessCard";

export const WeaknessPage = () => <section className="flex flex-col gap-5 pb-12">
  <header><h1 className="text-2xl font-bold text-slate-900">Các từ cần củng cố</h1></header>
  <WeaknessCard fullPage />
</section>;
