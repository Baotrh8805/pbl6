"""Build a resumable, durable Vietnamese seed for ALL local JMdict/Kanji glosses.

Run from ai-service: python scripts/backfill_vietnamese_glosses.py
Only the existing public English reference glosses leave the machine. Original
Vietnamese CSV rows win. No user cards, account data or credentials are transmitted.
Results are machine translations, kept separate from administrator corrections.
"""
from __future__ import annotations
import argparse
import csv
import json
from pathlib import Path
import re
import sqlite3
import sys
import time

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "ai-service"))
from app.extract import kanji_meanings, vietnamese_gloss

DEST = ROOT / "backend-core/src/main/resources/dict/reference_meaning_vi.csv"
FIELDS = ["entry_key", "expression", "reading", "level", "meaning_vi", "meaning_en", "source", "generated_at"]


def corpus():
    known = set()
    for p in DEST.parent.glob("*meaning_vi.csv"):
        with p.open(encoding="utf-8-sig", newline="") as f:
            known.update(r["entry_key"] for r in csv.DictReader(f) if r.get("meaning_vi", "").strip())
    # Kanji first: these were absent from the vocabulary-only CSV files.
    for ch, gloss in kanji_meanings._load().items():
        if "k:"+ch not in known:
            yield ["k:"+ch, ch, "", "", gloss]
    conn = sqlite3.connect(ROOT / "ai-service/app/extract/data/jmdict.sqlite")
    for wid, term, reading, level, gloss in conn.execute("SELECT id,COALESCE(head_kanji,head_kana),head_kana,jlpt,gloss_short FROM words ORDER BY common DESC,id"):
        if "w:"+wid not in known and gloss and gloss.strip():
            yield ["w:"+wid, term, reading or "", level or "", gloss]
    conn.close()


def batches(rows):
    batch, size = [], 0
    for r in rows:
        n=len(r[4])+12
        if batch and (size+n>4200 or len(batch)>=100):
            yield batch
            batch, size=[],0
        batch.append(r);size+=n
    if batch:yield batch


def translate(batch):
    for attempt in range(2):
        try:
            values=vietnamese_gloss.translate_batch([r[4] for r in batch])
            return [dict(zip(FIELDS,[*r[:4],vi,r[4],vietnamese_gloss.MODEL,time.strftime("%Y-%m-%d")])) for r,vi in zip(batch,values)]
        except Exception:
            if attempt==1: raise
            time.sleep(5)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--max-batches',type=int,default=0,help='0: continue all missing definitions')
    options=parser.parse_args()
    pending=list(batches(corpus()))
    if options.max_batches>0:pending=pending[:options.max_batches]
    print(f"Missing: {sum(map(len,pending))} definitions in {len(pending)} batches",flush=True)
    existed=DEST.exists()
    done=0;failed=0
    with DEST.open("a",encoding="utf-8",newline="") as output:
        writer=csv.DictWriter(output,fieldnames=FIELDS)
        if not existed:writer.writeheader();output.flush()
        consecutive_failures=0
        for index,batch in enumerate(pending):
            try:
                rows=translate(batch);writer.writerows(rows);output.flush();done+=len(rows)
                consecutive_failures=0
            except Exception as error:
                failed+=1;consecutive_failures+=1
                print(f"Batch failed: {type(error).__name__}; HTTP status {getattr(error,'code','n/a')}",flush=True)
            print(f"Saved {done} definitions; failed batches {failed}; processed {index+1}/{len(pending)}",flush=True)
            if consecutive_failures>=3:
                print('Provider unavailable; stopped after 3 consecutive failures. Saved rows remain available; rerun to resume.',flush=True)
                break
            time.sleep(1)
    return 1 if failed else 0

if __name__=="__main__":sys.exit(main())
