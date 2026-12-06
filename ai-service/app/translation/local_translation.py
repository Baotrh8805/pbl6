"""Local HY-MT inference, using the formatting and decoding from the training notebook.

Loading and inference are serialized: the tokenizer and model are shared between requests.
No model files are downloaded and no training code is executed.
"""
from __future__ import annotations

import logging
from contextlib import contextmanager
import importlib.metadata
import json
import os
import re
import threading
import time
import unicodedata
from pathlib import Path

log = logging.getLogger(__name__)
MODEL_DIR = Path(os.getenv("TRANSLATION_MODEL_DIR") or
                 Path(__file__).resolve().parents[2] / "models" / "translation")
MODEL_NAME = "local:hy-mt1.5-1.8b-ja-vi"
LANGUAGES = {"ja-vi": "Vietnamese", "vi-ja": "Japanese"}
_lock = threading.Lock()
_state: tuple | None = None


class TranslationError(RuntimeError):
    """A failure suitable for mapping to a translation response."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


def backend() -> str:
    """Prefer CUDA; otherwise use a prepared native CPU worker without importing torch."""
    choice = os.getenv("TRANSLATION_BACKEND", "auto")
    if choice not in ("auto", "torch", "llama_cpp"):
        raise TranslationError("invalid_backend")
    if choice != "auto":
        return choice
    if os.getenv("TRANSLATION_DEVICE") == "cuda":
        return "torch"
    if os.getenv("TRANSLATION_DEVICE", "auto") == "auto":
        try:
            if "+cpu" not in importlib.metadata.version("torch"):
                import torch
                if torch.cuda.is_available():
                    return "torch"
        except ImportError:
            pass
    from app.translation import local_translation_cpp
    return "llama_cpp" if local_translation_cpp.available(MODEL_DIR) else "torch"


def _checked_result(result: str, direction: str) -> str:
    from app.extract.jachars import has_japanese
    if not result or (direction == "vi-ja" and not has_japanese(result)) or (
            direction == "ja-vi" and has_japanese(result)):
        raise TranslationError("invalid_output")
    return result


def preload() -> None:
    """Warm the selected model before the first user request, once per process."""
    try:
        with _lock:
            if backend() == "llama_cpp":
                from app.translation import local_translation_cpp
                local_translation_cpp.start(MODEL_DIR, time.monotonic() + 150)
                if os.getenv("TRANSLATION_WARMUP", "1") != "0":
                    local_translation_cpp.translate_segment("こんにちは。", "ja-vi", MODEL_DIR,
                                                            deadline=time.monotonic() + 30,
                                                            max_input_tokens=128, max_new_tokens=128)
            else:
                _load()
    except Exception:
        log.exception("Translation preload failed; a request can retry loading")


def shutdown() -> None:
    from app.translation import local_translation_cpp
    local_translation_cpp.shutdown()


def _compatible_config(raw: dict, transformers_major: int) -> dict:
    """Preserve 4.56 HunYuan's alpha-based RoPE after Transformers 5 migration.

    The training implementation used a constant scaled theta for our short
    sequences. Generic v5 dynamic NTK otherwise silently ignores `alpha`.
    """
    data = dict(raw)
    rope = data.get("rope_scaling") or data.get("rope_parameters") or {}
    if (transformers_major >= 5 and data.get("model_type") == "hunyuan_v1_dense"
            and rope.get("rope_type", rope.get("type")) == "dynamic" and rope.get("alpha")):
        dim = data.get("head_dim") or data["hidden_size"] // data["num_attention_heads"]
        theta = data.get("rope_theta", 10000.0) * float(rope["alpha"]) ** (dim / (dim - 2))
        data.pop("rope_scaling", None)
        data["rope_theta"] = theta
        data["rope_parameters"] = {"rope_type": "default", "rope_theta": theta}
    return data


class ChatFormat:
    """Reproduce the notebook's assistant prefix, target suffix and stop tokens."""

    def __init__(self, tokenizer):
        self.tokenizer = tokenizer
        placeholder, target = "@@SRC_PLACEHOLDER@@", "@@TGT_PLACEHOLDER@@"
        messages = [{"role": "user", "content": placeholder}]
        prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        full = tokenizer.apply_chat_template(messages + [{"role": "assistant", "content": target}],
                                             tokenize=False)
        if placeholder not in prompt or not full.startswith(prompt) or target not in full[len(prompt):]:
            raise TranslationError("invalid_template")
        self.prefix, self.suffix = full[len(prompt):].split(target, 1)
        if tokenizer.eos_token and tokenizer.eos_token not in self.suffix:
            self.suffix = self.suffix.rstrip() + tokenizer.eos_token
        special = set(tokenizer.all_special_ids)
        special.update(i for i, token in tokenizer.added_tokens_decoder.items() if token.special)
        self.special_strings = sorted(filter(None, (tokenizer.convert_ids_to_tokens(i) for i in special)),
                                      key=len, reverse=True)
        self.stop_ids = sorted({i for i in tokenizer(self.suffix, add_special_tokens=False).input_ids
                                if i in special} |
                               {i for i in (tokenizer.eos_token_id, tokenizer.pad_token_id) if i is not None})
        if not self.stop_ids:
            raise TranslationError("invalid_template")

    def prompt(self, text: str, direction: str) -> str:
        instruction = (f"Translate the following segment into {LANGUAGES[direction]}, "
                       f"without additional explanation.\n\n{text}")
        return self.tokenizer.apply_chat_template(
            [{"role": "user", "content": instruction}], tokenize=False,
            add_generation_prompt=True) + self.prefix

    def decode(self, ids: list[int]) -> str:
        end = next((i for i, token in enumerate(ids) if token in self.stop_ids), len(ids))
        text = self.tokenizer.decode(ids[:end], skip_special_tokens=True)
        for token in self.special_strings:
            text = text.replace(token, "")
        return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


def model_files_present() -> bool:
    return all((MODEL_DIR / name).is_file() for name in
               ("config.json", "model.safetensors", "tokenizer.json", "tokenizer_config.json"))


def _load():
    global _state
    if _state is not None:
        return _state
    if not model_files_present():
        raise TranslationError("model_missing")
    import torch
    from transformers import AutoConfig, AutoModelForCausalLM, AutoTokenizer, __version__

    device = os.getenv("TRANSLATION_DEVICE", "auto")
    if device == "auto":
        device = "cuda" if torch.cuda.is_available() else "cpu"
    if device not in ("cpu", "cuda"):
        raise TranslationError("invalid_device")
    if device == "cuda" and not torch.cuda.is_available():
        raise TranslationError("device_unavailable")
    # BF16 keeps FP32 exponent range while using half the weight memory.
    # CPU PyTorch supports these operations even without a CUDA device.
    dtype = torch.bfloat16 if device == "cpu" else (
        torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float32)
    if device == "cpu":
        torch.set_num_threads(max(1, min(32, int(os.getenv("TRANSLATION_THREADS", "8")), os.cpu_count() or 1)))
    started = time.monotonic()
    tokenizer = AutoTokenizer.from_pretrained(str(MODEL_DIR), local_files_only=True, trust_remote_code=False)
    if tokenizer.pad_token_id is None:
        tokenizer.pad_token = tokenizer.eos_token
    tokenizer.padding_side = "left"
    fmt = ChatFormat(tokenizer)
    config_data = _compatible_config(json.loads((MODEL_DIR / "config.json").read_text(encoding="utf-8")),
                                     int(__version__.split(".")[0]))
    model_type = config_data.pop("model_type")
    config = AutoConfig.for_model(model_type, **config_data)
    model = AutoModelForCausalLM.from_pretrained(
        str(MODEL_DIR), local_files_only=True, trust_remote_code=False,
        config=config, dtype=dtype, use_safetensors=True).to(device).eval()
    model.generation_config.do_sample = False
    model.generation_config.temperature = 1.0
    model.generation_config.top_p = 1.0
    model.generation_config.top_k = 50
    _state = (tokenizer, model, fmt)
    log.info("Loaded local translation model on %s in %.1fs", device, time.monotonic() - started)
    return _state


@contextmanager
def _inference_slot(deadline: float):
    queued = time.monotonic()
    remaining = deadline - queued
    if remaining <= 0:
        raise TranslationError("timeout")
    queue_wait = max(0, min(remaining, float(os.getenv("TRANSLATION_QUEUE_WAIT_S", "2"))))
    if not _lock.acquire(timeout=queue_wait):
        raise TranslationError("timeout" if time.monotonic() >= deadline else "busy")
    try:
        log.info("Translation queue wait: %.3fs", time.monotonic() - queued)
        yield
    finally:
        _lock.release()


def translate_segment(text: str, direction: str, *, deadline: float,
                      max_input_tokens: int, max_new_tokens: int = 128) -> str:
    """Translate one segment with bounded queueing and no truncation."""
    if direction not in LANGUAGES or not text.strip():
        raise TranslationError("invalid_input")
    if max_input_tokens < 1 or max_new_tokens < 1:
        raise ValueError("Token limits must be positive")
    with _inference_slot(deadline):
        return _run_segment(text, direction, deadline=deadline,
                            max_input_tokens=max_input_tokens, max_new_tokens=max_new_tokens)


def _run_segment(text: str, direction: str, *, deadline: float,
                 max_input_tokens: int, max_new_tokens: int = 128) -> str:
    """Caller owns the inference slot for the entire paragraph."""
    try:
        if backend() == "llama_cpp":
            from app.translation import local_translation_cpp
            result = local_translation_cpp.translate_segment(
                unicodedata.normalize("NFC", text), direction, MODEL_DIR, deadline=deadline,
                max_input_tokens=max_input_tokens, max_new_tokens=max_new_tokens)
            return _checked_result(result, direction)
        tokenizer, model, fmt = _load()
        import torch
        from transformers import StoppingCriteria, StoppingCriteriaList

        class Deadline(StoppingCriteria):
            def __call__(self, input_ids, scores, **kwargs):
                return time.monotonic() >= deadline

        enc = tokenizer(fmt.prompt(unicodedata.normalize("NFC", text), direction),
                        return_tensors="pt", add_special_tokens=False, return_token_type_ids=False)
        if enc["input_ids"].shape[1] > max_input_tokens:
            raise TranslationError("input_too_long")
        if time.monotonic() >= deadline:
            raise TranslationError("timeout")
        enc = enc.to(model.device)
        generated_at = time.monotonic()
        with torch.inference_mode():
            output = model.generate(
                **enc, do_sample=False, num_beams=1, repetition_penalty=1.05,
                max_new_tokens=max_new_tokens, eos_token_id=fmt.stop_ids,
                pad_token_id=tokenizer.pad_token_id, use_cache=True,
                stopping_criteria=StoppingCriteriaList([Deadline()]))
        ids = output[0, enc["input_ids"].shape[1]:].tolist()
        log.info("Translation torch: device=%s input=%d output=%d generation_s=%.3f",
                 model.device, enc["input_ids"].shape[1], len(ids), time.monotonic() - generated_at)
        if not any(token in fmt.stop_ids for token in ids):
            raise TranslationError("timeout" if time.monotonic() >= deadline else "output_truncated")
        result = fmt.decode(ids)
        return _checked_result(result, direction)
    except TranslationError:
        raise
    except Exception as exc:
        log.exception("Local translation failed")
        raise TranslationError("model_error") from exc


def split_lines(text: str, direction: str) -> list[list[str]]:
    """Keep paragraph breaks and sentence-ending punctuation, including Japanese quotes."""
    if direction == "ja-vi":
        sentence = r".+?(?:[。！？!?]+[」』）)】]*|$)"
        return [[s.strip() for s in re.findall(sentence, line) if s.strip()]
                for line in text.replace("\r\n", "\n").split("\n")]
    # Do not split decimal numbers or common abbreviations.
    abbreviations = {"ts.", "ths.", "pgs.", "gs.", "tp.", "mr.", "mrs.", "dr.", "vd."}
    lines = []
    for line in text.replace("\r\n", "\n").split("\n"):
        sentences = []
        parts = re.split(r'(?<=[.!?…])\s+(?=[A-ZÀ-Ỹ0-9“"(])', line.strip())
        for part in parts:
            if sentences and sentences[-1].split()[-1].lower() in abbreviations:
                sentences[-1] += " " + part
            elif part.strip():
                sentences.append(part.strip())
        lines.append(sentences)
    return lines


def translate(text: str, direction: str, *, deadline: float) -> str:
    """Translate all sentences atomically; never return a partially translated paragraph."""
    if direction not in LANGUAGES or not text.strip():
        raise TranslationError("invalid_input")
    lines = split_lines(text, direction)
    flat = [sentence for line in lines for sentence in line]
    with _inference_slot(deadline):
        if backend() == "llama_cpp":
            from app.translation import local_translation_cpp
            size = local_translation_cpp.batch_size()
            translated = []
            try:
                for i in range(0, len(flat), size):
                    chunk = local_translation_cpp.translate_batch(
                        flat[i:i + size], direction, MODEL_DIR, deadline=deadline,
                        max_input_tokens=128, max_new_tokens=128)
                    translated.extend(_checked_result(result, direction) for result in chunk)
            except TranslationError:
                raise
            except Exception as exc:
                log.exception("Native paragraph translation failed")
                raise TranslationError("model_error") from exc
        else:
            translated = [_run_segment(sentence, direction, deadline=deadline,
                                       max_input_tokens=128, max_new_tokens=128)
                          for sentence in flat]
    results = []
    offset = 0
    for line in lines:
        results.append((" " if direction == "ja-vi" else "").join(translated[offset:offset + len(line)]))
        offset += len(line)
    return "\n".join(results)
