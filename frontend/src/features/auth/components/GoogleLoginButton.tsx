import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authService } from "../services/authService";
import { useAuth } from "@/context/useAuth";
import { extractErrorMessage } from "@/services/apiClient";
import { postLoginPath } from "../authUtils";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const GSI_SRC = "https://accounts.google.com/gsi/client";

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

/** Đọc email trong ID token (chỉ để chọn trang quay lại; backend mới là nơi kiểm token). */
const emailOf = (credential: string): string => {
  try {
    const payload = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return String(JSON.parse(atob(payload)).email ?? "");
  } catch {
    return "";
  }
};

/** Nút Google + dải "hoặc dùng email" bên dưới; chưa cấu hình Client ID thì ẩn cả hai. */
export const GoogleLoginButton = ({ text = "signin_with" }: { text?: "signin_with" | "signup_with" }) => {
  const ref = useRef<HTMLDivElement>(null);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!CLIENT_ID) return;
    const render = () => {
      const id = window.google?.accounts.id;
      if (!id || !ref.current) return;
      id.initialize({
        client_id: CLIENT_ID,
        callback: async ({ credential }) => {
          setError(null);
          try {
            const res = await authService.loginWithGoogle(credential);
            const email = emailOf(credential);
            login(res.accessToken, res.refreshToken, email || undefined, true);
            navigate(postLoginPath(location.state, email) ?? "/", { replace: true });
          } catch (err) {
            setError(extractErrorMessage(err));
          }
        },
      });
      // Google giới hạn nút tối đa 400px: rộng theo khung chứa trong giới hạn đó.
      const width = Math.min(400, ref.current.offsetWidth || 320);
      id.renderButton(ref.current, { theme: "outline", size: "large", text, locale: "vi", width });
    };

    if (window.google?.accounts) return render();
    let script = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", render);
    return () => script?.removeEventListener("load", render);
  }, [login, navigate, location.state, text]);

  if (!CLIENT_ID) return null; // chưa cấu hình -> ẩn nút, không làm vỡ trang
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        {/* Nút Google tối đa 400px, hẹp hơn ô nhập: căn giữa cho cân với form */}
        <div ref={ref} className="w-full min-h-[44px] flex justify-center" />
        {error && <p className="text-xs text-error" role="alert">{error}</p>}
      </div>
      <div className="flex items-center gap-3 text-xs text-on-surface-variant">
        <span className="h-px flex-1 bg-outline-variant/50" />
        hoặc dùng email
        <span className="h-px flex-1 bg-outline-variant/50" />
      </div>
    </div>
  );
};
