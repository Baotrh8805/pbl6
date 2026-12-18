import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { authService } from "../services/authService";
import { useAuth } from "@/context/useAuth";
import { extractErrorMessage } from "@/services/apiClient";
import { isStaff, setupPending } from "@/lib/roles";
import { loginErrorKind, postLoginPath } from "../authUtils";
import { AppealModal } from "./AppealModal";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const GSI_SRC = "https://accounts.google.com/gsi/client";

type GoogleId = {
  initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
};
declare global {
  interface Window { google?: { accounts: { id: GoogleId } } }
}

/** Đọc email trong ID token (UTF-8 an toàn, chỉ để chọn trang quay lại và điền sẵn khiếu nại; backend kiểm chữ ký). */
const emailOf = (credential: string): string => {
  try {
    const base64 = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    return String(JSON.parse(json).email ?? "");
  } catch {
    return "";
  }
};

/** Dải phân cách "hoặc" + nút Google Identity Services; đặt bên dưới nút Đăng nhập / Đăng ký. */
export const GoogleLoginButton = ({ text = "signin_with" }: { text?: "signin_with" | "signup_with" }) => {
  const ref = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockedEmail, setLockedEmail] = useState("");
  const [appealOpen, setAppealOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!CLIENT_ID) {
      if (import.meta.env.DEV) {
        console.info("[GoogleLogin] Chưa cấu hình VITE_GOOGLE_CLIENT_ID, tạm ẩn nút đăng nhập Google.");
      }
      return;
    }

    const render = () => {
      const id = window.google?.accounts.id;
      if (!id || !ref.current) return;
      id.initialize({
        client_id: CLIENT_ID,
        callback: async ({ credential }) => {
          if (busyRef.current) return;
          busyRef.current = true;
          setError(null);
          setIsLocked(false);
          setIsLoading(true);
          const email = emailOf(credential);
          try {
            const res = await authService.loginWithGoogle(credential);
            login(res.accessToken, res.refreshToken, email || undefined, true);
            const from = postLoginPath(location.state, email);
            navigate(setupPending(res) ? "/setup" : isStaff(res.role) ? "/admin" : from ?? "/", {
              replace: true,
            });
          } catch (err) {
            setError(extractErrorMessage(err));
            setIsLocked(loginErrorKind(err) === "locked");
            setLockedEmail(email);
          } finally {
            busyRef.current = false;
            setIsLoading(false);
          }
        },
      });
      // Google giới hạn nút tối đa 400px: rộng theo khung chứa trong giới hạn đó.
      const width = Math.min(400, ref.current.offsetWidth || 360);
      ref.current.innerHTML = "";
      id.renderButton(ref.current, { theme: "outline", size: "large", text, locale: "vi", width });
    };

    if (window.google?.accounts) {
      render();
      return;
    }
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

  if (!CLIENT_ID) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-xs text-on-surface-variant">
        <span className="h-px flex-1 bg-outline-variant/50" />
        hoặc
        <span className="h-px flex-1 bg-outline-variant/50" />
      </div>

      <div className="flex flex-col gap-2">
        <div className={`relative flex justify-center min-h-[44px] ${isLoading ? "opacity-60 pointer-events-none" : ""}`}>
          <div ref={ref} className="w-full flex justify-center" />
        </div>
        {isLoading && (
          <p className="text-xs text-center text-on-surface-variant">Đang xác thực với Google...</p>
        )}
        {error && (
          <div className="text-xs text-error text-center space-y-1" role="alert">
            <p>{error}</p>
            {isLocked && (
              <button
                type="button"
                onClick={() => setAppealOpen(true)}
                className="font-semibold underline hover:opacity-80 cursor-pointer"
              >
                Gửi khiếu nại mở khoá
              </button>
            )}
          </div>
        )}
      </div>

      <AppealModal isOpen={appealOpen} onClose={() => setAppealOpen(false)} defaultEmail={lockedEmail} />
    </div>
  );
};
