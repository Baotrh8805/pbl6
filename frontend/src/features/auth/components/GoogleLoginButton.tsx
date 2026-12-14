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

export const GoogleLoginButton = () => {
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
      id.renderButton(ref.current, { theme: "outline", size: "large", text: "signin_with", locale: "vi", width: 320 });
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
  }, [login, navigate, location.state]);

  if (!CLIENT_ID) return null; // chưa cấu hình -> ẩn nút, không làm vỡ trang
  return (
    <div className="flex flex-col items-center gap-2">
      <div ref={ref} />
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
};
