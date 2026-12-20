"""Orchestrator combining all 3 layers of the PackGuard artwork checker:
Layer 1: AI Vision Extraction (Gemini Vision, or explicitly provided cached extraction)
Layer 2: Deterministic CV Legibility Check (OpenCV + Pillow pixel heights)
Layer 3: Deterministic Rule Engine (data/rules.md + data/product_master.csv)
"""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

from .extractor import (
    ExtractionResult,
    check_claim_equivalence,
    extract_artwork_data,
)
from .legibility import measure_legibility
from .rules_engine import DEFAULT_MASTER_CSV, evaluate_rules


def run_artwork_check(
    image_path: str | Path,
    *,
    cached_extraction: Optional[Dict[str, Any]] = None,
    product_code_override: Optional[str] = None,
    master_csv_path: Path | str = DEFAULT_MASTER_CSV,
    use_semantic_ai: bool = True,
) -> Dict[str, Any]:
    """Run the full 3-layer check on an artwork image and return structured report."""
    img_path = Path(image_path)
    extraction_source = "gemini_vision"
    if cached_extraction is not None:
        extracted = ExtractionResult.model_validate(cached_extraction)
        extraction_source = "cached_extraction"
    else:
        extracted = extract_artwork_data(img_path)

    # Layer 2 — always run real OpenCV/Pillow pixel height measurements on the actual PNG
    bboxes_dict = extracted.bboxes.model_dump()
    has_mrp = bool(extracted.mrp_raw)
    has_net_qty = bool(extracted.back_net_qty)
    legibility = measure_legibility(
        img_path,
        bboxes=bboxes_dict,
        has_mrp=has_mrp,
        has_net_qty=has_net_qty,
    )

    # Layer 3 — deterministic rule engine
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    semantic_fn = (
        check_claim_equivalence
        if (use_semantic_ai and api_key and api_key != "your_gemini_api_key_here")
        else None
    )
    master, match_score, findings = evaluate_rules(
        extracted=extracted,
        legibility=legibility,
        master_csv_path=master_csv_path,
        product_code_override=product_code_override,
        semantic_checker=semantic_fn,
    )

    status = "AUTO_PASS" if len(findings) == 0 else "AUTO_FAIL"
    return {
        "status": status,
        "extraction_source": extraction_source,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "matched_product_code": master.product_code if master else None,
        "matched_product_name": master.product_name if master else None,
        "sku_match_confidence": match_score,
        "findings": findings,
        "legibility": legibility.to_dict(),
        "extracted": extracted.model_dump(),
    }
