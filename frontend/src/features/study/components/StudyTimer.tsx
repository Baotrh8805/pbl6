import { useEffect, useState } from "react";

export function StudyTimer({ startedAt }: { startedAt: number }) {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const interval = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(interval);
    }, []);

    const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
    const hours = Math.floor(seconds / 3600);
    const minutes = String(Math.floor(seconds / 60) % 60).padStart(2, "0");
    const remainder = String(seconds % 60).padStart(2, "0");

    return (
        <span
            role="timer"
            aria-label="Thời gian đã học"
            title="Thời gian đã học"
            className="shrink-0 whitespace-nowrap tabular-nums text-xs font-medium text-slate-500"
        >
            {hours > 0 ? `${hours}:` : ""}{minutes}:{remainder}
        </span>
    );
}
