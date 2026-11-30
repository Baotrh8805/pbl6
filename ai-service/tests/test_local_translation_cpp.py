import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.translation import local_translation as mt, local_translation_cpp as cpp


@pytest.fixture
def source(tmp_path, monkeypatch):
    directory = tmp_path / "translation"
    directory.mkdir()
    (directory / "model.safetensors").write_bytes(b"source")
    (directory / "tokenizer.json").write_text("{}")
    (directory / "config.json").write_text(json.dumps({"model_type": "hunyuan_v1_dense",
                                                       "eos_token_id": 120020, "pad_token_id": 120002}))
    (directory / "tokenizer_config.json").write_text(json.dumps({"added_tokens_decoder": {
        "120026": {"content": "<｜hy_place▁holder▁no▁8｜>"}}}))
    gguf = directory / "translation-f16.gguf"
    gguf.write_bytes(b"GGUF")
    for path in directory.iterdir():
        os.utime(path, ns=(1_000_000_000, 1_000_000_000))
    os.utime(gguf, ns=(2_000_000_000, 2_000_000_000))
    binary = tmp_path / "llama-server.exe"
    binary.write_bytes(b"test")
    monkeypatch.setenv("TRANSLATION_LLAMA_SERVER", str(binary))
    monkeypatch.delenv("TRANSLATION_GGUF_PATH", raising=False)
    monkeypatch.setattr(cpp, "ROOT", tmp_path)
    yield directory
    cpp.shutdown()


def test_prepared_model_is_invalidated_when_source_changes(source):
    assert cpp.available(source)
    os.utime(source / "model.safetensors", ns=(3_000_000_000, 3_000_000_000))
    assert not cpp.available(source)


def test_all_notebook_stop_ids_are_declared_for_native_runtime(source):
    overrides = cpp._terminal_overrides(source)
    assert "eos_token_id=int:120020" in overrides
    assert "eot_token_id=int:120026" in overrides
    assert "eom_token_id=int:120002" in overrides


def test_native_request_uses_token_ids_and_never_reuses_previous_prompt(source, monkeypatch):
    seen = []
    monkeypatch.setattr(cpp, "start", lambda *a: None)
    def call(path, deadline, body):
        seen.append((path, body))
        if path == "/apply-template":
            assert "into Japanese" in body["messages"][0]["content"]
            return {"prompt": "formatted"}
        if path == "/tokenize":
            assert body["parse_special"] and not body["add_special"]
            return {"tokens": [1, 2, 3]}
        return {"stop_type": "eos", "content": "私は学生です。", "timings": {}}
    monkeypatch.setattr(cpp, "_call", call)
    for _ in range(2):
        assert cpp.translate_segment("Tôi là sinh viên.", "vi-ja", source, deadline=100,
                                     max_input_tokens=128, max_new_tokens=128) == "私は学生です。"
    requests = [body for path, body in seen if path == "/completion"]
    assert len(requests) == 2
    assert requests[0]["prompt"] == [1, 2, 3]
    assert requests[0]["cache_prompt"] is False
    assert requests[0]["temperature"] == 0 and requests[0]["repeat_last_n"] == 512


@pytest.mark.parametrize("stop_type,truncated,error", [("limit", False, "output_truncated"),
                                                        ("eos", True, "input_too_long")])
def test_incomplete_native_output_is_not_accepted(source, monkeypatch, stop_type, truncated, error):
    monkeypatch.setattr(cpp, "start", lambda *a: None)
    def call(path, *args):
        if path == "/apply-template":
            return {"prompt": "formatted"}
        if path == "/tokenize":
            return {"tokens": [1]}
        return {"stop_type": stop_type, "truncated": truncated, "content": "partial"}
    monkeypatch.setattr(cpp, "_call", call)
    with pytest.raises(mt.TranslationError, match=error):
        cpp.translate_segment("source", "vi-ja", source, deadline=100, max_input_tokens=128, max_new_tokens=128)


def test_long_source_never_enters_generation(source, monkeypatch):
    monkeypatch.setattr(cpp, "start", lambda *a: None)
    def call(path, *args):
        if path == "/apply-template":
            return {"prompt": "formatted"}
        if path == "/tokenize":
            return {"tokens": [1] * 129}
        pytest.fail("Must not generate truncated input")
    monkeypatch.setattr(cpp, "_call", call)
    with pytest.raises(mt.TranslationError, match="input_too_long"):
        cpp.translate_segment("source", "vi-ja", source, deadline=100, max_input_tokens=128, max_new_tokens=128)


def test_batch_restores_input_order(source, monkeypatch):
    monkeypatch.setattr(cpp, "start", lambda *a: None)
    def call(path, deadline, body):
        if path == "/apply-template":
            return {"prompt": body["messages"][0]["content"]}
        if path == "/tokenize":
            return {"tokens": [1] if body["content"].endswith("first") else [2]}
        assert body["prompt"] == [[1], [2]]
        return [{"index": 1, "stop_type": "eos", "content": "二。"},
                {"index": 0, "stop_type": "eos", "content": "一。"}]
    monkeypatch.setattr(cpp, "_call", call)
    assert cpp.translate_batch(["first", "second"], "vi-ja", source, deadline=100,
                               max_input_tokens=128, max_new_tokens=128) == ["一。", "二。"]


def test_batch_is_atomic_if_one_output_is_incomplete(source, monkeypatch):
    monkeypatch.setattr(cpp, "start", lambda *a: None)
    def call(path, *args):
        if path == "/apply-template":
            return {"prompt": "formatted"}
        if path == "/tokenize":
            return {"tokens": [1]}
        return [{"index": 0, "stop_type": "eos", "content": "一。"},
                {"index": 1, "stop_type": "limit", "content": "partial"}]
    monkeypatch.setattr(cpp, "_call", call)
    with pytest.raises(mt.TranslationError, match="output_truncated"):
        cpp.translate_batch(["first", "second"], "vi-ja", source, deadline=100,
                            max_input_tokens=128, max_new_tokens=128)


def test_native_paragraph_preserves_lines_across_batch_boundaries(monkeypatch):
    import time
    monkeypatch.setattr(mt, "backend", lambda: "llama_cpp")
    monkeypatch.setenv("TRANSLATION_BATCH_SIZE", "2")
    calls = []
    def batch(texts, *a, **k):
        assert mt._lock.locked()
        calls.append(texts)
        return ["訳" + s.upper() for s in texts]
    monkeypatch.setattr(cpp, "translate_batch", batch)
    result = mt.translate("first. Second.\n\nThird.", "vi-ja", deadline=time.monotonic() + 1)
    assert result == "訳FIRST.訳SECOND.\n\n訳THIRD."
    assert calls == [["first.", "Second."], ["Third."]]


def test_worker_stays_alive_between_requests_and_closes_on_shutdown(source, monkeypatch):
    started = []
    events = []
    worker = SimpleNamespace(poll=lambda: None, terminate=lambda: events.append("terminate"),
                             wait=lambda timeout: events.append("wait"))
    def spawn(args, **kwargs):
        started.append(args)
        assert kwargs.get("shell") is None
        return worker
    monkeypatch.setattr(cpp.subprocess, "Popen", spawn)
    monkeypatch.setattr(cpp, "_call", lambda *a: {"status": "ok"})
    monkeypatch.setattr(cpp, "_process", None)
    import time
    cpp.start(source, time.monotonic() + 1)
    cpp.start(source, time.monotonic() + 1)
    assert len(started) == 1
    assert started[0][started[0].index("--host") + 1] == "127.0.0.1"
    assert "--api-key" in started[0] and "--no-webui" in started[0]
    cpp.shutdown()
    assert events == ["terminate", "wait"] and cpp._process is None
