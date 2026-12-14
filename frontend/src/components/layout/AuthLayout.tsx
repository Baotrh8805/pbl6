import React from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import studyIllustration from "@/assets/auth-study.webp";

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
}

// Giá trị cốt lõi thay cho số liệu cộng đồng: số nhỏ lúc mới ra mắt làm app trông vắng.
const VALUE_PROPS = [
  "Ôn tập ngắt quãng thông minh, nhớ lâu hơn",
  "Tạo thẻ từ tài liệu, hình ảnh trong vài giây",
  "Lộ trình học theo từng cấp JLPT",
];

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  children,
  title,
  subtitle,
}) => {
  return (
    <div className="min-h-screen bg-surface font-body text-on-surface flex flex-col justify-between selection:bg-secondary-container selection:text-on-secondary-container relative overflow-x-hidden">
      {/* Background Ambient Glow */}
      <div className="fixed inset-0 pointer-events-none -z-10 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(183,198,238,0.35),transparent_70%)]"></div>

      {/* Header */}
      <header className="w-full z-40 bg-surface/80 backdrop-blur-xl border-b border-outline-variant/30">
        <div className="h-16 max-w-7xl mx-auto px-4 md:px-8 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 group focus:outline-none">
            <img src="/hiyoko-logo.png" alt="" width="52" height="52" className="size-12 shrink-0 transition-transform group-hover:scale-105 sm:size-[52px]" />
            <span className="font-headline font-bold text-xl text-primary tracking-tight">
              Hiyoko
            </span>
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex items-center justify-center w-full px-4 md:px-8 py-8 md:py-12 relative z-10">
        <div className="w-full max-w-6xl mx-auto my-auto rounded-2xl overflow-hidden shadow-xl bg-surface-container-lowest grid grid-cols-1 lg:grid-cols-2 lg:min-h-[640px] border border-outline-variant/30">
          <div className="p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
            <div className="w-full max-w-md mx-auto flex flex-col gap-6">
              <div className="flex flex-col gap-1 text-left">
                <h1 className="font-headline text-2xl sm:text-3xl font-bold text-primary tracking-tight">
                  {title}
                </h1>
                {subtitle && (
                  <p className="font-body text-sm text-on-surface-variant">
                    {subtitle}
                  </p>
                )}
              </div>

              {children}
            </div>
          </div>

          {/* Mobile: ẩn minh hoạ để form hiện trọn màn hình đầu */}
          <aside className="relative isolate hidden lg:flex min-h-[24rem] flex-col items-center justify-between gap-6 overflow-hidden bg-[#e8efef] px-5 py-7 sm:min-h-[30rem] sm:px-8 lg:py-10">
            <img
              src={studyIllustration}
              alt=""
              className="absolute inset-0 -z-10 h-full w-full object-cover object-center"
            />
            <h2 className="max-w-full text-center font-headline text-2xl font-bold leading-tight tracking-tight text-primary sm:text-3xl">
              Học nhanh, nhớ chắc
            </h2>
            <ul className="flex w-full max-w-md flex-col gap-2.5 rounded-xl border border-primary/10 bg-white/85 px-5 py-4">
              {VALUE_PROPS.map((text) => (
                <li key={text} className="flex items-start gap-2.5 text-sm text-on-surface">
                  <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                  {text}
                </li>
              ))}
            </ul>
          </aside>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full py-4 text-center text-xs text-on-surface-variant border-t border-outline-variant/30">
        <p>© 2026 Hiyoko • Đồ án tốt nghiệp PBL6 • Đại học Bách Khoa - Đại học Đà Nẵng</p>
      </footer>
    </div>
  );
};
