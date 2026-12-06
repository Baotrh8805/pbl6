"""Persistent llama.cpp worker for the locally converted fine-tuned HY-MT model.

The worker is private to this service, binds loopback, and exits with the parent.
No models or executables are downloaded at request time.
"""
from __future__ import annotations

import atexit
import json
import logging
import os
from pathlib import Path
import secrets
import socket
import subprocess
import time
import urllib.error
import urllib.request
import unicodedata

log = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parents[2]
_process: subprocess.Popen | None = None
_log_file = None
_url = ""
_key = ""
_http = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def model_path(directory: Path) -> Path:
    return Path(os.getenv("TRANSLATION_GGUF_PATH") or directory / "translation-f16.gguf")


def binary_path() -> Path:
    name = "llama-server.exe" if os.name == "nt" else "llama-server"
    return Path(os.getenv("TRANSLATION_LLAMA_SERVER") or ROOT / "models/runtime/llama-b11960" / name)


def available(directory: Path) -> bool:
    """A new safetensors/config file invalidates the converted model."""
    gguf = model_path(directory)
    if not gguf.is_file() or not binary_path().is_file():
        return False
    sources = [directory / name for name in ("model.safetensors", "config.json", "tokenizer_config.json", "tokenizer.json")]
    sources += [directory / name for name in ("chat_template.jinja", "generation_config.json", "special_tokens_map.json")
                if (directory / name).is_file()]
    return all(p.is_file() and p.stat().st_mtime_ns <= gguf.stat().st_mtime_ns for p in sources)


def _call(path: str, deadline: float, body=None):
    from app.translation.local_translation import TranslationError
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TranslationError("timeout")
    req = urllib.request.Request(
        _url + path, data=None if body is None else json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + _key})
    try:
        with _http.open(req, timeout=remaining) as response:
            return json.load(response)
    except (TimeoutError, socket.timeout) as exc:
        raise TranslationError("timeout") from exc
    except urllib.error.HTTPError as exc:
        # Never put the user's prompt or generated output in an exception log.
        raise TranslationError("model_error") from exc
    except urllib.error.URLError as exc:
        raise TranslationError("timeout" if isinstance(exc.reason, (TimeoutError, socket.timeout))
                               else "model_error") from exc


def _terminal_overrides(directory: Path) -> str:
    """Match all three notebook stop IDs, including PAD (not just the model EOS)."""
    cfg = json.loads((directory / "config.json").read_text(encoding="utf-8"))
    tokenizer = json.loads((directory / "tokenizer_config.json").read_text(encoding="utf-8"))
    if cfg.get("model_type") != "hunyuan_v1_dense":
        raise ValueError("Native translation requires a HY-MT model")
    extra = next(int(i) for i, item in tokenizer["added_tokens_decoder"].items()
                 if item["content"] == "<｜hy_place▁holder▁no▁8｜>")
    return (f"tokenizer.ggml.eos_token_id=int:{int(cfg['eos_token_id'])},"
            f"tokenizer.ggml.eot_token_id=int:{extra},"
            f"tokenizer.ggml.eom_token_id=int:{int(cfg['pad_token_id'])}")


def batch_size() -> int:
    return max(1, min(4, int(os.getenv("TRANSLATION_BATCH_SIZE", "2"))))


def start(directory: Path, deadline: float) -> None:
    """Caller holds the shared translation lock during startup and generation."""
    global _process, _log_file, _url, _key
    from app.translation.local_translation import TranslationError
    if _process is not None and _process.poll() is None:
        return
    shutdown()
    if not available(directory):
        raise TranslationError("native_model_missing")
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    _url = f"http://127.0.0.1:{port}"
    _key = secrets.token_urlsafe(32)
    log_dir = ROOT / "models/runtime"
    log_dir.mkdir(parents=True, exist_ok=True)
    threads = max(1, min(32, int(os.getenv("TRANSLATION_THREADS", "8")), os.cpu_count() or 1))
    args = [str(binary_path().resolve()), "-m", str(model_path(directory).resolve()),
            "--host", "127.0.0.1", "--port", str(port), "--api-key", _key,
            "--cors-origins", "localhost", "--no-webui", "-c", str(512 * batch_size()), "-np", str(batch_size()),
            "-t", str(threads), "-tb", str(threads), "--override-kv", _terminal_overrides(directory)]
    started = time.monotonic()
    _log_file = (log_dir / f"translation-worker-{os.getpid()}.log").open("wb")
    try:
        _process = subprocess.Popen(args, stdout=_log_file, stderr=_log_file,
                                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        while time.monotonic() < deadline:
            if _process.poll() is not None:
                raise TranslationError("model_error")
            try:
                if _call("/health", min(deadline, time.monotonic() + 1)).get("status") == "ok":
                    log.info("Native translation ready in %.2fs with %d threads", time.monotonic() - started, threads)
                    return
            except (TranslationError, urllib.error.URLError, OSError):
                pass
            time.sleep(0.05)
        raise TranslationError("timeout")
    except BaseException:
        shutdown()
        raise


def translate_segment(text: str, direction: str, directory: Path, *, deadline: float,
                      max_input_tokens: int, max_new_tokens: int) -> str:
    return translate_batch([text], direction, directory, deadline=deadline,
                           max_input_tokens=max_input_tokens, max_new_tokens=max_new_tokens)[0]


def translate_batch(texts: list[str], direction: str, directory: Path, *, deadline: float,
                    max_input_tokens: int, max_new_tokens: int) -> list[str]:
    from app.translation.local_translation import LANGUAGES, TranslationError
    if not texts:
        return []
    start(directory, deadline)
    prompts = []
    for text in texts:
        text = unicodedata.normalize("NFC", text)
        instruction = f"Translate the following segment into {LANGUAGES[direction]}, without additional explanation.\n\n{text}"
        prompt = _call("/apply-template", deadline, {"messages": [{"role": "user", "content": instruction}]})["prompt"]
        ids = _call("/tokenize", deadline, {"content": prompt, "add_special": False, "parse_special": True})["tokens"]
        if len(ids) > max_input_tokens:
            raise TranslationError("input_too_long")
        prompts.append(ids)
    # Token IDs avoid another BOS; all inputs are checked before any generation.
    response = _call("/completion", deadline, {
        "prompt": prompts[0] if len(prompts) == 1 else prompts,
        "temperature": 0, "top_k": 1, "top_p": 1, "min_p": 0,
        "n_predict": max_new_tokens, "repeat_penalty": 1.05, "repeat_last_n": 512,
        "cache_prompt": False, "return_tokens": True})
    rows = response if isinstance(response, list) else [response]
    if len(rows) != len(prompts):
        raise TranslationError("model_error")
    if len(rows) > 1:
        if sorted(row.get("index", -1) for row in rows) != list(range(len(prompts))):
            raise TranslationError("model_error")
        rows = sorted(rows, key=lambda row: row["index"])
    results = []
    for ids, row in zip(prompts, rows):
        if row.get("truncated"):
            raise TranslationError("input_too_long")
        if row.get("stop_type") not in ("eos", "word"):
            raise TranslationError("output_truncated")
        timings = row.get("timings", {})
        log.info("Translation native: input=%d output=%s prompt_ms=%s generation_ms=%s tokens_s=%s",
                 len(ids), timings.get("predicted_n"), timings.get("prompt_ms"),
                 timings.get("predicted_ms"), timings.get("predicted_per_second"))
        results.append(row.get("content", "").strip())
    return results


def shutdown() -> None:
    global _process, _log_file, _url, _key
    if _process is not None:
        try:
            if _process.poll() is None:
                _process.terminate()
                try:
                    _process.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    _process.kill()
                    _process.wait(timeout=3)
        except OSError:
            pass
    if _log_file is not None:
        _log_file.close()
    _process, _log_file, _url, _key = None, None, "", ""


atexit.register(shutdown)
