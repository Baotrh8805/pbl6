import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cancelled, processFailure, waitForHttp, withProcesses } from "./local-process.mjs";

const NGROK_DOMAIN = process.env.NGROK_DOMAIN || "cape-gas-emotion.ngrok-free.dev";

await withProcesses(async (start, signal) => {
    if (!existsSync(".env")) {
        throw new Error("Thiếu file .env ở thư mục gốc. Hãy copy từ .env.prod.example.");
    }

    const workers = [];
    const python = resolve("ai-service", "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    if (existsSync(python)) {
        console.log("[public] Đang khởi động AI Service ở cổng 8000...");
        const ai = start("AI service", python, ["-X", "utf8", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"], {
            cwd: "ai-service",
            ownedTree: true,
        });
        await waitForHttp(ai.label, "http://127.0.0.1:8000/", (status) => status === 200, ai, signal, 240_000);
        workers.push(ai);
    } else {
        console.warn("[public] Không thấy ai-service/venv — bỏ qua khởi động AI Service local.");
    }

    const composeArgs = ["compose", "-f", "docker-compose.prod.yml", "up", "-d", "--build"];

    console.log("[public] Đang build và khởi động Docker (Backend + Frontend)...");
    const compose = start("Docker Compose", "docker", composeArgs);
    const composeRes = await Promise.race([compose.done, cancelled(signal)]);
    signal.throwIfAborted();
    if (composeRes.code !== 0) throw processFailure(compose);

    await waitForHttp("Frontend/Backend", "http://127.0.0.1:80/api/public/community-stats", (status) => status === 200, null, signal, 180_000);

    console.log(`[public] Đang mở Ngrok tại https://${NGROK_DOMAIN} ...`);
    const ngrok = start("Ngrok", "ngrok", ["http", `--url=${NGROK_DOMAIN}`, "80"], { ownedTree: true });
    workers.push(ngrok);

    console.log(`[public] Hệ thống đã sẵn sàng! Link Vercel: https://hiyoko-zeta.vercel.app (Ngrok: https://${NGROK_DOMAIN})`);
    const exited = await Promise.race([
        ...workers.map((proc) => proc.done.then(() => proc)),
        cancelled(signal),
    ]);
    if (exited) throw processFailure(exited);
});
