import React, { useEffect, useId, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { extractErrorMessage } from "@/services/apiClient";
import { errorCodeOf } from "@/lib/apiErrorInfo";
import { acceptCustomQuizShareLink } from "@/services/customQuizService";

const PASSWORD_CODES = new Set(["SHARE_PASSWORD_REQUIRED", "SHARE_PASSWORD_WRONG"]);

/**
 * /q/:token: Người học mở liên kết chia sẻ bài kiểm tra riêng -> nhận quyền truy cập đề -> chuyển sang trang làm bài /quiz/custom/:quizId.
 * Hỗ trợ liên kết bảo vệ bằng mật khẩu (403 SHARE_PASSWORD_REQUIRED / SHARE_PASSWORD_WRONG).
 */
export const SharedQuizLinkPage: React.FC = () => {
    const { token = "" } = useParams();
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);
    const [needPassword, setNeedPassword] = useState(false);
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const pwId = useId();

    useEffect(() => {
        let alive = true;
        acceptCustomQuizShareLink(token)
            .then((r) => alive && navigate(`/quiz/custom/${encodeURIComponent(r.quizId)}`, { replace: true }))
            .catch((e) => {
                if (!alive) return;
                if (errorCodeOf(e) === "SHARE_PASSWORD_REQUIRED") setNeedPassword(true);
                else setError(extractErrorMessage(e));
            });
        return () => {
            alive = false;
        };
    }, [token, navigate]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !password.trim()) return;
        setBusy(true);
        setError(null);
        try {
            const r = await acceptCustomQuizShareLink(token, password.trim());
            navigate(`/quiz/custom/${encodeURIComponent(r.quizId)}`, { replace: true });
        } catch (err) {
            const code = errorCodeOf(err);
            setError(code && PASSWORD_CODES.has(code) ? "Mật khẩu liên kết không đúng." : extractErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="max-w-lg mx-auto py-16 px-4 text-center flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100">
                <span aria-hidden="true" className="material-symbols-outlined text-[32px]">
                    {error && !needPassword ? "link_off" : needPassword ? "lock" : "quiz"}
                </span>
            </div>
            {needPassword ? (
                <form onSubmit={submit} className="w-full max-w-sm flex flex-col items-stretch gap-3 text-left bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs">
                    <h1 className="text-lg font-bold text-slate-900 text-center">Bài kiểm tra có mật khẩu</h1>
                    <p className="text-xs text-slate-500 text-center leading-relaxed">
                        Người chia sẻ đã đặt mật khẩu cho bài kiểm tra này. Nhập mật khẩu để lưu đề và vào làm bài.
                    </p>
                    <label htmlFor={pwId} className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Mật khẩu liên kết
                    </label>
                    <input
                        id={pwId}
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="off"
                        autoFocus
                        placeholder="Nhập mật khẩu..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                    {error && <p role="alert" className="text-xs text-rose-600 font-medium">{error}</p>}
                    <Button type="submit" isLoading={busy} disabled={busy || !password.trim()}>
                        Mở bài kiểm tra
                    </Button>
                    <Link to="/quiz" className="text-blue-600 text-xs font-semibold hover:underline text-center pt-1">
                        Về Phòng thi Quiz
                    </Link>
                </form>
            ) : error ? (
                <div className="bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs max-w-md space-y-3">
                    <h1 className="text-lg font-bold text-slate-900">Không mở được liên kết bài kiểm tra</h1>
                    <p role="alert" className="text-xs text-slate-600">{error}</p>
                    <Link to="/quiz" className="inline-block text-blue-600 text-xs font-semibold hover:underline">
                        Về Phòng thi Quiz
                    </Link>
                </div>
            ) : (
                <p role="status" className="text-sm text-slate-600 font-medium">
                    Đang mở bài kiểm tra được chia sẻ…
                </p>
            )}
        </section>
    );
};

export default SharedQuizLinkPage;
