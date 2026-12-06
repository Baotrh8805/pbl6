// Smoke HTTP trên PostgreSQL nhúng, tách khỏi cơ sở dữ liệu của ứng dụng.
import { cancelled, portFrom, processFailure, requireFreePorts, waitForHttp, withProcesses } from "./scripts/local-process.mjs";

await withProcesses(async (start, signal) => {
    const [mode = "--core", ...extra] = process.argv.slice(2);
    if (extra.length || !["--core", "--ai"].includes(mode)) throw new Error("Dùng npm run e2e hoặc npm run e2e:ai.");
    const withAi = mode === "--ai";
    const port = portFrom("E2E_PORT", 8082);
    await requireFreePorts([port]);
    const base = `http://localhost:${port}/api`;
    const aiUrl = withAi ? (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000") : "http://127.0.0.1:0";
    if (withAi) {
        await waitForHttp("AI service", new URL("/", aiUrl), (status) => status === 200, null, signal, 10_000);
    }
    const env = {
        ...process.env,
        SPRING_CONFIG_IMPORT: "optional:classpath:pbl6-e2e-only.properties",
        SWAGGER_ENABLED: "true",
        SPRING_DATASOURCE_URL: "jdbc:postgresql://127.0.0.1:1/pbl6_e2e_guard",
        APP_AI_SERVICE_URL: aiUrl,
        APP_MIGRATION_URL: "",
        BASE_URL: base,
        PBL6_SMOKE_WITH_AI: withAi ? "1" : "0",
    };
    delete env.SPRING_FLYWAY_URL;
    delete env.SPRING_MAIL_HOST;
    const backend = start("Backend E2E", "mvn", ["-q", "spring-boot:test-run",
        "-Dspring-boot.run.profiles=e2e", `-Dspring-boot.run.arguments=--server.port=${port}`], { cwd: "backend-core", env, ownedTree: true });
    await waitForHttp(backend.label, `${base}/auth/me`, (status) => status === 401, backend, signal);

    const apiDocs = await fetch(`http://localhost:${port}/v3/api-docs`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    });
    if (!apiDocs.ok) throw new Error(`Không đọc được OpenAPI của backend E2E (HTTP ${apiDocs.status}).`);
    const { paths } = await apiDocs.json();
    for (const route of ["/api/reviews", "/api/quiz-attempts", "/api/extractions", "/api/learning-paths"]) {
        if (!paths?.[route]?.post) throw new Error(`OpenAPI thiếu POST ${route}`);
    }
    const scripts = withAi
        ? ["smoke-extraction.mjs", "smoke-learning-path.mjs", "smoke-admin.mjs"]
        : ["smoke-auth.mjs", "smoke-crud.mjs", "smoke-admin.mjs"];
    for (const script of scripts) {
        const smoke = start(script, process.execPath, [script], { env });
        const finished = await Promise.race([
            smoke.done.then(() => true),
            backend.done.then(() => { throw processFailure(backend); }),
            cancelled(signal),
        ]);
        if (!finished) break;
        if (smoke.result.code !== 0) process.exitCode = 1;
    }
});
