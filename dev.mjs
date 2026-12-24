import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseEnv, promisify } from "node:util";
import { cancelled, portFrom, processFailure, requireFreePorts, waitForHttp, withProcesses } from "./scripts/local-process.mjs";

const runFile = promisify(execFile);
const restoredContainer = "pbl6-postgres-mynihongo";

async function startLocalDatabase(start, signal) {
    const dockerOutput = async (args) => {
        try {
            return (await runFile("docker", args, { signal })).stdout.trim();
        } catch (error) {
            signal.throwIfAborted();
            throw new Error(error.stderr?.trim() || "Không chạy được Docker. Hãy mở Docker Desktop.");
        }
    };
    const restored = await dockerOutput([
        "container", "ls", "-a", "--filter", `name=^/${restoredContainer}$`, "--format", "{{.Names}}",
    ]);
    if (restored === restoredContainer) {
        const info = JSON.parse(await dockerOutput(["container", "inspect", "--format", "{{json .}}", restoredContainer]));
        const port = info.HostConfig.PortBindings?.["5432/tcp"]?.[0]?.HostPort;
        const settings = Object.fromEntries(info.Config.Env.map((item) => {
            const equals = item.indexOf("=");
            return [item.slice(0, equals), item.slice(equals + 1)];
        }));
        const { POSTGRES_DB: database, POSTGRES_USER: username, POSTGRES_PASSWORD: password } = settings;
        if (!port || !database || !username || password === undefined) {
            throw new Error(`Thiếu cấu hình kết nối PostgreSQL trong container ${restoredContainer}.`);
        }
        await dockerOutput(["start", restoredContainer]);
        for (let attempt = 0; attempt < 45; attempt++) {
            try {
                await runFile("docker", [
                    "exec", restoredContainer, "pg_isready", "-h", "127.0.0.1", "-U", username, "-d", database,
                ], { signal, timeout: 2000 });
                console.log(`[dev] PostgreSQL local: ${database} tại 127.0.0.1:${port}`);
                return { port, database, username, password };
            } catch {
                signal.throwIfAborted();
                await delay(1000, undefined, { signal });
            }
        }
        throw new Error(`PostgreSQL trong ${restoredContainer} chưa sẵn sàng.`);
    }

    const db = start("PostgreSQL", "docker", ["compose", "up", "-d", "--wait", "--wait-timeout", "45", "postgres"]);
    const result = await Promise.race([db.done, cancelled(signal)]);
    signal.throwIfAborted();
    if (result.code !== 0) throw processFailure(db);
    console.log("[dev] PostgreSQL local: pbl6_db tại 127.0.0.1:5432");
    return { port: 5432, database: "pbl6_db", username: "postgres", password: "password123" };
}

await withProcesses(async (start, signal) => {
    const [mode = "--auto", ...extra] = process.argv.slice(2);
    if (extra.length || !["--auto", "--local", "--full"].includes(mode)) {
        throw new Error("Dùng npm run dev, npm run dev:local hoặc npm run dev:full.");
    }
    const local = mode === "--local";
    const full = mode === "--full";
    const rootEnv = existsSync(".env") ? parseEnv(readFileSync(".env", "utf8")) : {};
    const config = full ? { ...rootEnv, ...process.env } : {
        ...(rootEnv.GOOGLE_CLIENT_ID ? { GOOGLE_CLIENT_ID: rootEnv.GOOGLE_CLIENT_ID } : {}),
        ...(rootEnv.VITE_GOOGLE_CLIENT_ID ? { VITE_GOOGLE_CLIENT_ID: rootEnv.VITE_GOOGLE_CLIENT_ID } : {}),
        ...process.env,
    };
    if (full) {
        // DB_* values must override literal datasource settings in application-local.properties.
        for (const [alias, key] of Object.entries({
            DB_URL: "SPRING_DATASOURCE_URL",
            DB_USERNAME: "SPRING_DATASOURCE_USERNAME",
            DB_PASSWORD: "SPRING_DATASOURCE_PASSWORD",
            MIGRATION_DB_URL: "APP_MIGRATION_URL",
        })) {
            const value = process.env[key] ?? process.env[alias] ?? rootEnv[key] ?? rootEnv[alias];
            if (value !== undefined) config[key] = value;
        }
        config.SPRING_FLYWAY_ENABLED ??= "false";
    }
    const backendPort = portFrom("BE_PORT", 8080, config);
    const frontendPort = portFrom("FE_PORT", 5173, config);
    const aiPort = portFrom("AI_PORT", 8000, config);
    const python = resolve("ai-service", "venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
    const useAi = full || (!local && existsSync(python));
    if (useAi && !existsSync(python)) throw new Error("Thiếu ai-service/venv. Cài theo README trước khi chạy dev:full.");
    if (!existsSync("frontend/node_modules/vite")) throw new Error("Thiếu dependency frontend. Chạy npm ci --prefix frontend.");
    if (!local && !existsSync("backend-core/src/main/resources/application-local.properties")
            && !config.SPRING_CONFIG_IMPORT && !config.SPRING_APPLICATION_JSON) {
        if (!config.JWT_SECRET) throw new Error("Thiếu JWT_SECRET. Cấu hình backend hoặc dùng npm run dev:local.");
        if (!config.DB_URL && !config.SPRING_DATASOURCE_URL) {
            throw new Error("Thiếu DB_URL. Cấu hình backend hoặc dùng npm run dev:local.");
        }
    }
    await requireFreePorts(useAi ? [backendPort, frontendPort, aiPort] : [backendPort, frontendPort]);

    const env = {
        ...config,
        BE_PORT: String(backendPort),
        FE_PORT: String(frontendPort),
        CORS_ALLOWED_ORIGINS: config.CORS_ALLOWED_ORIGINS
            ?? ["localhost", "127.0.0.1", "[::1]"].map((host) => `http://${host}:${frontendPort}`).join(","),
    };
    if (local) {
        delete env.SPRING_FLYWAY_URL;
        const { port, database, username, password } = await startLocalDatabase(start, signal);
        Object.assign(env, {
            SPRING_CONFIG_IMPORT: "optional:classpath:pbl6-local-runner.properties",
            SPRING_DATASOURCE_URL: `jdbc:postgresql://127.0.0.1:${port}/${encodeURIComponent(database)}`,
            SPRING_DATASOURCE_USERNAME: username,
            SPRING_DATASOURCE_PASSWORD: password,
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
        if ((full || config.AI_PORT) && !env.AI_SERVICE_URL && !env.APP_AI_SERVICE_URL) {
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
