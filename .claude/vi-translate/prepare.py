"""Chuẩn bị lô dịch tiếng Việt cho từ điển (cải tiến 26/10): câu ví dụ Tatoeba + nghĩa của từ có câu ví dụ mà chưa có nghĩa Việt.

Ghi vào thư mục này:
  ex/in_XX.jsonl     {"id": tatoeba_id, "jpn": ..., "eng": ...}            (câu ví dụ, mỗi câu một lần)
  words/in_XX.jsonl  {"id": word_id, "head": ..., "kana": ..., "gloss": ..., "pos": ...}   (nghĩa từ)
Chạy: ai-service/venv/Scripts/python.exe -X utf8 .claude/vi-translate/prepare.py
"""
import csv
import json
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
DB = ROOT / "ai-service/app/extract/data/jmdict.sqlite"
DICT = ROOT / "backend-core/src/main/resources/dict"
EX_CHUNKS = 9
WORD_CHUNKS = 5


def split(items, n):
    size = -(-len(items) // n)
    return [items[i:i + size] for i in range(0, len(items), size)]


def main():
    c = sqlite3.connect(DB)
    have = set()
    for f in ("jlpt_meaning_vi.csv", "jmdict_common_meaning_vi.csv"):
        for row in csv.DictReader(open(DICT / f, encoding="utf-8")):
            k = row.get("entry_key") or ""
            if k.startswith("w:") and not k.startswith("w:jlpt:"):
                have.add(k[2:])

    seen = set()
    ex = []
    for tid, jpn, eng in c.execute("SELECT tatoeba_id, jpn, eng FROM examples ORDER BY CAST(tatoeba_id AS INTEGER)"):
        if tid in seen:
            continue
        seen.add(tid)
        ex.append({"id": tid, "jpn": jpn, "eng": eng})

    words = []
    for (wid,) in c.execute("SELECT DISTINCT word_id FROM examples ORDER BY CAST(word_id AS INTEGER)"):
        if wid in have:
            continue
        head_kanji, head_kana, senses = c.execute("SELECT head_kanji, head_kana, senses FROM words WHERE id = ?", (wid,)).fetchone()
        ss = json.loads(senses or "[]")[:4]
        gloss = " | ".join("; ".join(s.get("gloss", [])[:4]) for s in ss if s.get("gloss"))
        pos = sorted({p for s in ss for p in (s.get("pos") or [])})
        words.append({"id": wid, "head": head_kanji or head_kana, "kana": head_kana, "gloss": gloss[:300], "pos": ",".join(pos)})

    for sub, items, n in (("ex", ex, EX_CHUNKS), ("words", words, WORD_CHUNKS)):
        d = HERE / sub
        d.mkdir(parents=True, exist_ok=True)
        for i, chunk in enumerate(split(items, n), 1):
            with open(d / f"in_{i:02d}.jsonl", "w", encoding="utf-8") as f:
                for it in chunk:
                    f.write(json.dumps(it, ensure_ascii=False) + "\n")
        print(sub, len(items), "->", n, "chunks")


if __name__ == "__main__":
    main()
