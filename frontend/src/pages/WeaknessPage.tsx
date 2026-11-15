import { WeaknessCard } from "@/features/insights/components/WeaknessCard";

export const WeaknessPage = () => <section className="flex flex-col gap-5 pb-12">
  <header><h1 className="text-2xl font-bold text-slate-900">Các từ cần củng cố</h1><p className="mt-1 text-sm text-slate-500">Lọc, chọn từ và tạo lộ trình bổ khuyết. Mỗi trang hiển thị tối đa 12 từ.</p></header>
  <WeaknessCard fullPage />
</section>;
