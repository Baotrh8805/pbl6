"""Kiểm tra bản dịch một chunk: python -X utf8 .claude/vi-translate/check.py ex 03   (hoặc: words 02)

Đọc <kind>/in_XX.jsonl và mọi <kind>/out_XX_*.jsonl ({"id", "vi"} mỗi dòng). Báo: id còn thiếu, id lạ, dòng JSON hỏng, bản dịch
rỗng / quá dài / còn kana hoặc chữ Hán / còn nguyên tiếng Anh. In "OK" khi đủ và sạch. Không sửa gì.
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
JA = re.compile(r"[぀-ヿ㐀-鿿ｦ-ﾟ]")
VI_MARK = re.compile(r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]", re.I)
MAX = {"ex": 400, "words": 150}


def main(kind: str, num: str) -> int:
    src = {}
    for line in open(HERE / kind / f"in_{num}.jsonl", encoding="utf-8"):
        it = json.loads(line)
        src[it["id"]] = it
    got = {}
    problems = []
    for f in sorted((HERE / kind).glob(f"out_{num}_*.jsonl")):
        for n, line in enumerate(open(f, encoding="utf-8"), 1):
            line = line.strip()
            if not line:
                continue
            try:
                o = json.loads(line)
                tid, vi = str(o["id"]), str(o["vi"]).strip()
            except Exception as e:  # noqa: BLE001
                problems.append(f"{f.name}:{n} JSON hỏng: {e}")
                continue
            if tid not in src:
                problems.append(f"{f.name}:{n} id lạ {tid}")
                continue
            if not vi:
                problems.append(f"{tid} rỗng")
            elif len(vi) > MAX[kind]:
                problems.append(f"{tid} dài {len(vi)} > {MAX[kind]}")
            elif JA.search(vi):
                problems.append(f"{tid} còn chữ Nhật: {vi}")
            elif kind == "ex" and not VI_MARK.search(vi) and len(vi) > 12:
                problems.append(f"{tid} có vẻ chưa dịch (không dấu tiếng Việt): {vi}")
            got[tid] = vi
    missing = [k for k in src if k not in got]
    print(f"{kind} {num}: {len(got)}/{len(src)} đã có, thiếu {len(missing)}, lỗi {len(problems)}")
    for p in problems[:40]:
        print("  -", p)
    if missing:
        print("  thiếu (20 đầu):", ", ".join(missing[:20]))
    if not missing and not problems:
        print("OK")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
