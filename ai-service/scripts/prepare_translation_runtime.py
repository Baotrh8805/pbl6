"""Prepare fast CPU inference from this project's own fine-tuned safetensors.

    python scripts/prepare_translation_runtime.py

Downloads pinned official llama.cpp Windows CPU tools and source, converts a
copy to F16 GGUF, and leaves original model files unchanged. The service selects
the prepared worker automatically on CPU. No quantization is applied.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = "b11960"
GITHUB = "https://github.com/ggml-org/llama.cpp"


def extract(archive: Path, target: Path) -> None:
    target = target.resolve()
    with zipfile.ZipFile(archive) as bundle:
        for entry in bundle.infolist():
            if not (target / entry.filename).resolve().is_relative_to(target):
                raise ValueError("Unsafe archive member")
        bundle.extractall(target)


def fetch(url: str, destination: Path) -> None:
    if destination.is_file():
        return
    part = destination.with_suffix(destination.suffix + ".part")
    print("Downloading", url, flush=True)
    with urllib.request.urlopen(url, timeout=120) as response, part.open("wb") as output:
        shutil.copyfileobj(response, output)
    part.replace(destination)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model-dir", type=Path, default=ROOT / "models/translation")
    parser.add_argument("--force", action="store_true", help="Rebuild the derived GGUF")
    args = parser.parse_args()
    directory = args.model_dir.resolve()
    if os.name != "nt":
        parser.error("Automatic tool download currently supports Windows x64. On Linux, use the official "
                     "llama.cpp converter/server and set TRANSLATION_LLAMA_SERVER and TRANSLATION_GGUF_PATH.")
    for name in ("model.safetensors", "config.json", "tokenizer.json", "tokenizer_config.json"):
        if not (directory / name).is_file():
            parser.error(f"Missing {directory / name}")
    if json.loads((directory / "config.json").read_text(encoding="utf-8")).get("model_type") != "hunyuan_v1_dense":
        parser.error("Expected the project's fine-tuned HY-MT model")
    runtime = ROOT / "models/runtime"
    runtime.mkdir(parents=True, exist_ok=True)
    binary_zip = runtime / f"llama-{VERSION}-win-cpu-x64.zip"
    binary_dir = runtime / f"llama-{VERSION}"
    if not (binary_dir / "llama-server.exe").is_file():
        fetch(f"{GITHUB}/releases/download/{VERSION}/llama-{VERSION}-bin-win-cpu-x64.zip", binary_zip)
        extract(binary_zip, binary_dir)
    converter = runtime / "source" / f"llama.cpp-{VERSION}" / "convert_hf_to_gguf.py"
    if not converter.is_file():
        archive = runtime / f"llama-{VERSION}-source.zip"
        fetch(f"{GITHUB}/archive/refs/tags/{VERSION}.zip", archive)
        extract(archive, runtime / "source")
    output = directory / "translation-f16.gguf"
    if not output.is_file() or args.force:
        if shutil.disk_usage(directory).free < 4 * 1024**3:
            parser.error("At least 4 GiB free space is needed for the derived F16 model")
        part = directory / "translation-f16.part.gguf"
        subprocess.run([sys.executable, "-X", "utf8", str(converter), str(directory),
                        "--outfile", str(part), "--outtype", "f16"], check=True)
        part.replace(output)
    if any((directory / name).stat().st_mtime_ns > output.stat().st_mtime_ns
           for name in ("model.safetensors", "config.json", "tokenizer_config.json", "tokenizer.json",
                        "generation_config.json", "special_tokens_map.json", "chat_template.jinja")
           if (directory / name).is_file()):
        parser.error("The source model changed; rerun with --force to rebuild GGUF")
    manifest = {"llama_cpp_version": VERSION, "precision": "F16", "source": "model.safetensors",
                "source_sha256": sha256(directory / "model.safetensors"), "gguf_sha256": sha256(output)}
    (directory / "translation-runtime.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("Ready:", output)
    print("Restart ai-service. The original model.safetensors was not modified.")


if __name__ == "__main__":
    main()
