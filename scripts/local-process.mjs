import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

const windows = process.platform === "win32";

export function portFrom(name, fallback, env = process.env) {
    const value = env[name] ?? String(fallback);
    if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        throw new Error(`${name} phải là số cổng trong khoảng 1–65535`);
    }
    return Number(value);
}

export async function requireFreePorts(ports) {
    if (new Set(ports).size !== ports.length) throw new Error("Các dịch vụ phải dùng cổng khác nhau.");
    for (const port of ports) {
        await new Promise((resolve, reject) => {
            const server = createServer();
            server.once("error", (err) => reject(new Error(
                err.code === "EADDRINUSE" ? `Cổng ${port} đang bận. Hãy đổi cổng hoặc dừng dịch vụ đang dùng.`
                    : `Không kiểm tra được cổng ${port}: ${err.message}`
            )));
            server.listen(port, () => server.close(resolve));
        });
    }
}

function startProcess(label, command, args, options = {}) {
    const { ownedTree = false, ...spawnOptions } = options;
    const child = spawn(command, args, {
        stdio: "inherit",
        detached: !windows,
        shell: windows && (command === "npm" || command === "mvn"),
        ...spawnOptions,
    });
    const processInfo = { label, child, ownedTree, result: null };
    processInfo.done = new Promise((resolve) => {
        child.once("error", (err) => resolve({ error: err.message }));
        child.once("exit", (code, signal) => resolve({ code, signal }));
    }).then((result) => (processInfo.result = result));
    return processInfo;
}

export function processFailure(proc) {
    const { error, code, signal } = proc.result;
    return new Error(`${proc.label} đã thoát (${error ?? signal ?? `mã ${code}`}). Xem log phía trên.`);
}

async function stopProcesses(processes) {
    await Promise.all(processes.map(async ({ child, done, ownedTree, result }) => {
        if (!child.pid || (result && !ownedTree)) return;
        if (windows) {
            if (result) return;
            const taskkill = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
            await Promise.race([
                new Promise((resolve) => {
                    taskkill.once("error", resolve);
                    taskkill.once("exit", resolve);
                }),
                delay(2000, undefined, { ref: false }),
            ]);
            return;
        }
        const signalGroup = (signal) => {
            try {
                process.kill(-child.pid, signal);
                return true;
            } catch (err) {
                if (err.code !== "ESRCH") throw err;
                return false;
            }
        };
        if (signalGroup("SIGTERM")) {
            if (!result) await Promise.race([done, delay(3000, undefined, { ref: false })]);
            if (signalGroup("SIGKILL") && !result) await done;
        }
    }));
}

export async function waitForHttp(label, url, accepts, proc, signal, timeoutMs = 180_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        signal.throwIfAborted();
        if (proc?.result) throw processFailure(proc);
        try {
            const response = await fetch(url, {
                redirect: "error",
                signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
            });
            await response.body?.cancel();
            if (accepts(response.status)) return;
        } catch {
            signal.throwIfAborted();
        }
        await delay(500, undefined, { signal });
    }
    throw new Error(`${label} chưa sẵn sàng sau ${timeoutMs / 1000}s tại ${url}`);
}

export function cancelled(signal) {
    return signal.aborted
        ? Promise.resolve(null)
        : new Promise((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }));
}

export async function withProcesses(run) {
    const processes = [];
    const abort = new AbortController();
    const stop = (exitCode) => {
        if (abort.signal.aborted) return;
        process.exitCode = exitCode;
        abort.abort();
    };
    const onInt = () => stop(130);
    const onTerm = () => stop(143);
    // npm can forward a signal that the terminal already sent.
    process.on("SIGINT", onInt);
    process.on("SIGTERM", onTerm);
    try {
        await run((...args) => {
            abort.signal.throwIfAborted();
            const proc = startProcess(...args);
            processes.push(proc);
            return proc;
        }, abort.signal);
    } catch (error) {
        if (!abort.signal.aborted) {
            console.error(error.message);
            process.exitCode = 1;
        }
    } finally {
        await stopProcesses(processes);
        process.off("SIGINT", onInt);
        process.off("SIGTERM", onTerm);
    }
}
