"""Xuất bundle HLR (best-halflife-portable.pt, cần torch) sang app/hlr/data/hlr_portable.json cho app/hlr/model.py (NumPy).

    python scripts/export_hlr.py [--pt models/best-halflife-portable.pt]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pt", default=str(ROOT / "models" / "best-halflife-portable.pt"))
    args = ap.parse_args()
    import numpy as np  # noqa: PLC0415
    import torch  # noqa: PLC0415

    b = torch.load(args.pt, map_location="cpu", weights_only=False)
    sd = b["state_dict"]
    if b["exp"]["curve"] != "logistic" or b["exp"]["arch"] != "mlp" or b["exp"].get("use_ids"):
        raise SystemExit("chỉ hỗ trợ bản portable logistic (arch mlp, không id)")
    cols = b["portable_cols"]
    r7 = lambda t: np.asarray(t).round(7).tolist()  # noqa: E731
    out = {
        "name": b["name"], "key": b["key"], "curve": "logistic", "cols": cols,
        "mu": [float(b["mu"][c]) for c in cols], "sd": [float(b["sd"][c]) for c in cols],
        "layers": [
            {"type": "linear", "w": r7(sd["mlp.0.weight"]), "b": r7(sd["mlp.0.bias"])},
            {"type": "layernorm", "w": r7(sd["mlp.1.weight"]), "b": r7(sd["mlp.1.bias"]), "eps": 1e-5},
            {"type": "gelu"},
            {"type": "linear", "w": r7(sd["mlp.4.weight"]), "b": r7(sd["mlp.4.bias"])},
            {"type": "layernorm", "w": r7(sd["mlp.5.weight"]), "b": r7(sd["mlp.5.bias"]), "eps": 1e-5},
            {"type": "gelu"},
            {"type": "linear", "w": r7(sd["head.weight"]), "b": r7(sd["head.bias"])},
        ],
        "calibrated": bool(b["calibrated"]), "calib_x": r7(b["calib_x"]), "calib_y": r7(b["calib_y"]),
        "threshold": float(b["threshold"]), "target_p": float(b["target_p"]),
        "h_min": float(b["model_cfg"]["h_min"]), "h_max": float(b["model_cfg"]["h_max"]),
        "p_min": float(b["model_cfg"]["p_min"]), "p_max": float(b["model_cfg"]["p_max"]),
        "test_metrics": {k: float(v) for k, v in b["test_metrics"].items()}, "baseline_logloss": float(b["baseline_logloss"]),
    }
    path = ROOT / "app" / "hlr" / "data" / "hlr_portable.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    json.dump(out, path.open("w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"✓ {path} ({os.path.getsize(path) / 1024:.0f} KB)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
