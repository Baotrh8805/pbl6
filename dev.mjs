import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { cancelled, portFrom, processFailure, requireFreePorts, waitForHttp, withProcesses } from "./scripts/local-process.mjs";

await withProcesses(async (start, signal) => {
    const [mode = "--auto", ...extra] = process.argv.slice(2);
    if (extra.length || !["--auto", "--local", "--full"].includes(mode)) {
        throw new Error("Dùng npm run dev, npm run dev:local hoặc npm run dev:full.");
    }
    const backendPort = portFrom("BE_PORT", 8080);
    const frontendPort = portFrom("FE_PORT", 5173);
    const aiPort = portFrom("AI_PORT", 8000);
    const python = resolve("ai-service", "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const local = mode !== "--auto";
    const useAi = mode === "--full" || (!local && existsSync(python));
    if (useAi && !existsSync(python)) throw new Error("Thiếu ai-service/venv. Cài theo README trước khi chạy dev:full.");
    if (!existsSync("frontend/node_modules/vite")) throw new Error("Thiếu dependency frontend. Chạy npm ci --prefix frontend.");
    if (!local && !existsSync("backend-core/src/main/resources/application-local.properties")
            && !process.env.SPRING_CONFIG_IMPORT && !process.env.SPRING_APPLICATION_JSON) {
        if (!process.env.JWT_SECRET) throw new Error("Thiếu JWT_SECRET. Cấu hình backend hoặc dùng npm run dev:local.");
        if (!process.env.DB_URL && !process.env.SPRING_DATASOURCE_URL) {
            throw new Error("Thiếu DB_URL. Cấu hình backend hoặc dùng npm run dev:local.");
        }
    }
    await requireFreePorts(useAi ? [backendPort, frontendPort, aiPort] : [backendPort, frontendPort]);

    const env = {
        ...process.env,
        BE_PORT: String(backendPort),
        FE_PORT: String(frontendPort),
        CORS_ALLOWED_ORIGINS: process.env.CORS_ALLOWED_ORIGINS
            ?? ["localhost", "127.0.0.1", "[::1]"].map((host) => `http://${host}:${frontendPort}`).join(","),
    };
    if (local) {
        delete env.SPRING_FLYWAY_URL;
        const db = start("PostgreSQL", "docker", ["compose", "up", "-d", "--wait", "--wait-timeout", "45", "postgres"]);
        const result = await Promise.race([db.done, cancelled(signal)]);
        signal.throwIfAborted();
        if (result.code !== 0) throw processFailure(db);
        Object.assign(env, {
            SPRING_CONFIG_IMPORT: "optional:classpath:pbl6-local-runner.properties",
            SPRING_DATASOURCE_URL: "jdbc:postgresql://127.0.0.1:5432/pbl6_db",
            SPRING_DATASOURCE_USERNAME: "postgres",
            SPRING_DATASOURCE_PASSWORD: "password123",
            APP_MIGRATION_URL: "",
            APP_AI_SERVICE_URL: "http://127.0.0.1:0",
            JWT_SECRET: env.JWT_SECRET || randomBytes(64).toString("hex"),
            APP_AUTH_EMAIL_VERIFICATION_FORCED_OFF: "true",
            FRONTEND_URL: `http://localhost:${frontendPort}`,
        });
        if (!process.env.JWT_SECRET) console.log("[dev] Dùng JWT_SECRET tạm thời cho lần chạy local này.");
    }

    const workers = [];
    if (useAi) {
        if (local || (process.env.AI_PORT && !env.AI_SERVICE_URL && !env.APP_AI_SERVICE_URL)) {
            env.APP_AI_SERVICE_URL = `http://127.0.0.1:${aiPort}`;
        }
        const ai = start("AI service", python, ["-X", "utf8", "-m", "uvicorn", "app.main:app", "--port", String(aiPort)], {
            cwd: "ai-service", env, ownedTree: true,
        });
        if (mode === "--full") {
            await waitForHttp(ai.label, `http://127.0.0.1:${aiPort}/`, (status) => status === 200, ai, signal, 240_000);
            workers.push(ai);
        } else {
            ai.done.then(() => {
                if (!signal.aborted) console.warn(`[dev] ${processFailure(ai).message}`);
            });
        }
    } else {
        console.log("[dev] Chạy chế độ không khởi động AI service.");
    }

    const backend = start("Backend", "mvn", ["spring-boot:run", `-Dspring-boot.run.arguments=--server.port=${backendPort}`], {
        cwd: "backend-core", env, ownedTree: true,
    });
    await waitForHttp(backend.label, `http://localhost:${backendPort}/api/auth/me`, (status) => status === 401, backend, signal);
    const frontend = start("Frontend", "npm", ["run", "dev", "--", "--strictPort"], { cwd: "frontend", env, ownedTree: true });
    await waitForHttp(frontend.label, `http://localhost:${frontendPort}/`, (status) => status === 200, frontend, signal);
    console.log(`[dev] Sẵn sàng tại http://localhost:${frontendPort}`);
    const active = [backend, frontend, ...workers];
    const exited = await Promise.race([
        ...active.map((proc) => proc.done.then(() => proc)),
        cancelled(signal),
    ]);
    if (exited) throw processFailure(exited);
});
