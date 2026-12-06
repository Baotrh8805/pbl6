"""Gộp bản dịch đã kiểm (check.py OK) thành tệp dữ liệu của dự án:
  ai-service/app/extract/data/example_vi.csv                         tatoeba_id,vi
  backend-core/src/main/resources/dict/jmdict_example_words_meaning_vi.csv   cùng cột với jlpt_meaning_vi.csv
Dòng sau thắng dòng trước cùng id (tệp fix). Chạy: ai-service/venv/Scripts/python.exe -X utf8 .claude/vi-translate/merge.py
"""
import csv
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MODEL = "claude-fable-5-1"
DATE = "2026-10-26"


def load(kind):
    src, out = {}, {}
    for f in sorted((HERE / kind).glob("in_*.jsonl")):
        for line in open(f, encoding="utf-8"):
            o = json.loads(line)
            src[o["id"]] = o
    for f in sorted((HERE / kind).glob("out_*.jsonl")):
        for line in open(f, encoding="utf-8"):
            line = line.strip()
            if line:
                o = json.loads(line)
                out[str(o["id"])] = " ".join(str(o["vi"]).split())
    missing = [k for k in src if k not in out]
    assert not missing, f"{kind}: thiếu {len(missing)} bản dịch, chạy check.py"
    return src, out


def main():
    src, out = load("ex")
    path = ROOT / "ai-service/app/extract/data/example_vi.csv"
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["tatoeba_id", "vi"])
        for tid in sorted(src, key=int):
            w.writerow([tid, out[tid]])
    print("example_vi.csv", len(src))

    src, out = load("words")
    path = ROOT / "backend-core/src/main/resources/dict/jmdict_example_words_meaning_vi.csv"
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["entry_key", "expression", "reading", "level", "meaning_vi", "meaning_en", "source", "generated_at"])
        for wid in sorted(src, key=int):
            o = src[wid]
            en = o["gloss"].split(" | ")[0][:120]
            w.writerow([f"w:{wid}", o["head"], o["kana"], "", out[wid], en, MODEL, DATE])
    print("jmdict_example_words_meaning_vi.csv", len(src))


if __name__ == "__main__":
    main()
