"""Batch check runner for PackGuard.

Runs the real 3-layer checker pipeline over A01–A12 (and logs A02_v2) in `data/artworks/`.
When GEMINI_API_KEY is configured, calls live Gemini Vision extraction (unless
`--use-cached` is explicitly passed). When GEMINI_API_KEY is absent, uses the
pre-transcribed `backend/data/seed_extractions.json` for Layer 1 while ALWAYS
running live Layer 2 (OpenCV/Pillow pixel measurements) and live Layer 3 (fixed rules).

Outputs:
- `output/check_results.csv` (exact columns: artwork,error_type,detail) for A01–A12
- `backend/data/seed_checks.json` (full cached reports for instant startup seeding)
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from dotenv import load_dotenv

load_dotenv(BACKEND_DIR / ".env")

from checker.pipeline import run_artwork_check

ARTWORKS_DIR = REPO_ROOT / "data" / "artworks"
OUTPUT_CSV = REPO_ROOT / "output" / "check_results.csv"
SEED_EXTRACTIONS_JSON = BACKEND_DIR / "data" / "seed_extractions.json"
SEED_CHECKS_JSON = BACKEND_DIR / "data" / "seed_checks.json"


def _artwork_code_from_filename(filename: str) -> str:
    if re.match(r"^A02_v2_", filename):
        return "A02_v2"
    m = re.match(r"^(A\d{2})_", filename)
    return m.group(1) if m else Path(filename).stem


def main() -> None:
    parser = argparse.ArgumentParser(description="Run PackGuard batch check on A01–A12 + A02_v2")
    parser.add_argument(
        "--use-cached",
        action="store_true",
        help="Use backend/data/seed_extractions.json for Layer 1 instead of calling Gemini Vision",
    )
    args = parser.parse_args()

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    live_ai = bool(api_key and api_key != "your_gemini_api_key_here") and not args.use_cached

    cached_map = {}
    if not live_ai:
        if not SEED_EXTRACTIONS_JSON.exists():
            raise FileNotFoundError(
                f"Neither GEMINI_API_KEY nor {SEED_EXTRACTIONS_JSON} is available."
            )
        cached_map = json.loads(SEED_EXTRACTIONS_JSON.read_text(encoding="utf-8"))
        print(
            "[INFO] Layer 1 mode: cached transcriptions (seed_extractions.json). "
            "Layer 2 (OpenCV/Pillow) and Layer 3 (Rules Engine) run live on every PNG."
        )
    else:
        model_name = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
        print(f"[INFO] Layer 1 mode: LIVE Gemini Vision API ({model_name}, temperature=0).")

    png_files = sorted(ARTWORKS_DIR.glob("*.png"))
    if not png_files:
        raise FileNotFoundError(f"No PNG artworks found in {ARTWORKS_DIR}")

    OUTPUT_CSV.parent.mkdir(parents=True, exist_ok=True)
    SEED_CHECKS_JSON.parent.mkdir(parents=True, exist_ok=True)

    csv_rows = []
    seed_checks = {}

    for png in png_files:
        code = _artwork_code_from_filename(png.name)
        cached = None if live_ai else cached_map.get(png.name)
        if not live_ai and cached is None:
            raise KeyError(f"No cached extraction found for {png.name} in {SEED_EXTRACTIONS_JSON}")

        report = run_artwork_check(png, cached_extraction=cached)
        seed_checks[png.name] = {
            "artwork_code": code,
            "filename": png.name,
            **report,
        }

        findings = report["findings"]
        leg = report["legibility"]
        leg_summary = (
            f"ing={leg['ingredients_px']}px, mrp={leg['mrp_px']}px "
            f"(r={leg['mrp_ratio']}), net={leg['net_qty_px']}px (r={leg['net_qty_ratio']})"
        )
        print(
            f"[{code:6s}] {report['status']:9s} | findings={len(findings)} | {leg_summary}"
        )
        for f in findings:
            print(f"          - {f['rule_id']} | {f['error_type']} | {f['detail']}")

        # Export only A01..A12 to output/check_results.csv (keep A02_v2 in logs & seed_checks.json)
        if re.match(r"^A\d{2}$", code):
            if not findings:
                csv_rows.append(
                    {
                        "artwork": code,
                        "error_type": "NONE",
                        "detail": "All mandatory declarations, legibility, and claims checks passed",
                    }
                )
            else:
                for f in findings:
                    csv_rows.append(
                        {
                            "artwork": code,
                            "error_type": f["error_type"],
                            "detail": f["detail"],
                        }
                    )

    with open(OUTPUT_CSV, mode="w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["artwork", "error_type", "detail"])
        writer.writeheader()
        writer.writerows(csv_rows)

    SEED_CHECKS_JSON.write_text(json.dumps(seed_checks, indent=2), encoding="utf-8")
    print(f"\n[DONE] Wrote {len(csv_rows)} rows to {OUTPUT_CSV}")
    print(f"[DONE] Wrote {len(seed_checks)} cached reports to {SEED_CHECKS_JSON}")


if __name__ == "__main__":
    main()
