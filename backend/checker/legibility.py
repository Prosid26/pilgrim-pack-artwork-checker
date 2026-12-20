"""Layer 2 — Deterministic Computer Vision Legibility Checker (Rule 2.1).

Measures actual rendered text pixel height using OpenCV + Pillow so the system
never relies on an LLM guessing font sizes.

Rule 2.1: "The MRP and net quantity must be printed at least as large as the
ingredient list text."
Flags violation whenever ratio (mrp_px / ingredients_px or net_qty_px / ingredients_px) < 0.80.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image


LEGIBILITY_RATIO_THRESHOLD = 0.80


@dataclass
class LegibilityResult:
    ingredients_px: Optional[float] = None
    mrp_px: Optional[float] = None
    net_qty_px: Optional[float] = None
    mrp_ratio: Optional[float] = None
    net_qty_ratio: Optional[float] = None
    mrp_too_small: bool = False
    net_qty_too_small: bool = False
    threshold: float = LEGIBILITY_RATIO_THRESHOLD
    ingredients_bbox_used: Optional[List[int]] = None
    mrp_bbox_used: Optional[List[int]] = None
    net_qty_bbox_used: Optional[List[int]] = None
    method: str = "horizontal_ink_projection"

    def to_dict(self) -> Dict:
        return asdict(self)


def _norm_to_px_bbox(
    bbox: List[int], img_w: int, img_h: int, pad_px: int = 2
) -> Tuple[int, int, int, int]:
    """Convert normalized [ymin, xmin, ymax, xmax] (0-1000) to clamped pixel coords."""
    ymin, xmin, ymax, xmax = bbox
    y1 = max(0, int(round(ymin * img_h / 1000.0)) - pad_px)
    x1 = max(0, int(round(xmin * img_w / 1000.0)) - pad_px)
    y2 = min(img_h, int(round(ymax * img_h / 1000.0)) + pad_px)
    x2 = min(img_w, int(round(xmax * img_w / 1000.0)) + pad_px)
    return y1, x1, y2, x2


def _binarize_ink(gray: np.ndarray) -> np.ndarray:
    """Create binary ink mask relative to crop background intensity."""
    if gray.size == 0:
        return np.zeros_like(gray, dtype=np.uint8)
    # Use 90th percentile as paper/background luminance (robust to text coverage)
    bg = float(np.percentile(gray, 90))
    # Threshold at bg - 35 so anti-aliased strokes are preserved on cream/light panels
    # and dark-colored packaging still produces clean contrast.
    thr = max(40.0, min(220.0, bg - 35.0))
    ink = (gray < thr).astype(np.uint8)
    return ink


def _extract_text_line_bands(
    ink: np.ndarray, min_row_ink: int = 2, min_height: int = 2
) -> List[Tuple[int, int, int]]:
    """Find contiguous horizontal ink bands: list of (y_start, y_end, height_px)."""
    if ink.size == 0:
        return []
    row_sum = ink.sum(axis=1)
    bands: List[Tuple[int, int, int]] = []
    in_band = False
    start = 0
    for y, val in enumerate(row_sum):
        if val >= min_row_ink and not in_band:
            in_band = True
            start = y
        elif val < min_row_ink and in_band:
            in_band = False
            h = y - start
            if h >= min_height:
                bands.append((start, y, h))
    if in_band:
        h = len(row_sum) - start
        if h >= min_height:
            bands.append((start, len(row_sum), h))
    return bands


def _filter_border_lines(
    bands: List[Tuple[int, int, int]], ink: np.ndarray
) -> List[Tuple[int, int, int]]:
    """Discard thin horizontal border/rule lines spanning >65% of crop width."""
    if ink.size == 0 or not bands:
        return bands
    w = ink.shape[1]
    cleaned: List[Tuple[int, int, int]] = []
    for y1, y2, h in bands:
        if h <= 3:
            max_span = ink[y1:y2, :].sum(axis=1).max() if y2 > y1 else 0
            if max_span > 0.65 * w:
                continue
        cleaned.append((y1, y2, h))
    return cleaned


def _measure_crop_line_height(
    gray_img: np.ndarray,
    bbox: Optional[List[int]],
    pad_px: int = 3,
    single_line: bool = False,
) -> Optional[float]:
    """Measure median text line ink height (px) inside a normalized bbox."""
    if not bbox or len(bbox) != 4:
        return None
    img_h, img_w = gray_img.shape[:2]
    y1, x1, y2, x2 = _norm_to_px_bbox(bbox, img_w, img_h, pad_px=pad_px)
    if y2 <= y1 + 2 or x2 <= x1 + 2:
        return None
    crop = gray_img[y1:y2, x1:x2]
    ink = _binarize_ink(crop)
    # Remove vertical box borders along left/right edges (thin columns spanning >75% height)
    col_sum = ink.sum(axis=0)
    border_cols = col_sum > 0.75 * ink.shape[0]
    if border_cols.any():
        ink[:, border_cols] = 0

    bands = _filter_border_lines(_extract_text_line_bands(ink, min_row_ink=2, min_height=2), ink)
    if not bands:
        return None
    if single_line:
        # Pick the band with highest total ink mass (handles minor adjacent noise)
        best = max(bands, key=lambda b: int(ink[b[0]:b[1], :].sum()))
        return float(best[2])
    heights = [float(b[2]) for b in bands]
    return float(np.median(heights))


def _fallback_declaration_box_lines(
    gray_img: np.ndarray, declaration_bbox: Optional[List[int]]
) -> List[Tuple[int, int, int, int]]:
    """Fallback horizontal ink projection inside declaration box.

    Returns list of (abs_y1, abs_y2, height_px, max_row_ink) for text lines
    inside the bordered declaration box.
    """
    if not declaration_bbox or len(declaration_bbox) != 4:
        return []
    img_h, img_w = gray_img.shape[:2]
    y1, x1, y2, x2 = _norm_to_px_bbox(declaration_bbox, img_w, img_h, pad_px=0)
    if y2 <= y1 + 6 or x2 <= x1 + 6:
        return []
    crop = gray_img[y1:y2, x1:x2]
    ink = _binarize_ink(crop)
    # Strip border columns & rows
    col_sum = ink.sum(axis=0)
    ink[:, col_sum > 0.65 * ink.shape[0]] = 0
    bands = _filter_border_lines(_extract_text_line_bands(ink, min_row_ink=2, min_height=2), ink)
    results = []
    for by1, by2, bh in bands:
        max_ink = int(ink[by1:by2, :].sum(axis=1).max())
        results.append((y1 + by1, y1 + by2, bh, max_ink))
    return results


def measure_legibility(
    image_path: str | Path,
    bboxes: Dict[str, Optional[List[int]]],
    has_mrp: bool = True,
    has_net_qty: bool = True,
    ratio_threshold: float = LEGIBILITY_RATIO_THRESHOLD,
) -> LegibilityResult:
    """Measure pixel heights of ingredients, MRP, and Net Qty lines deterministically.

    Gracefully falls back without crashing if an unseen image uses an unusual layout
    or missing/coarse bounding boxes.
    """
    try:
        with Image.open(image_path) as pil_img:
            gray = np.array(pil_img.convert("L"), dtype=np.uint8)
    except Exception:
        return LegibilityResult(threshold=ratio_threshold, method="image_load_fallback")

    if gray.ndim != 2 or gray.shape[0] < 10 or gray.shape[1] < 10:
        return LegibilityResult(threshold=ratio_threshold, method="image_too_small_fallback")

    _ = cv2  # explicit OpenCV dependency for deterministic pipeline checks
    img_h, img_w = gray.shape[:2]

    ing_bbox = bboxes.get("ingredients_body")
    mrp_bbox = bboxes.get("mrp_line")
    net_bbox = bboxes.get("net_qty_line")
    decl_bbox = bboxes.get("declaration_box")

    try:
        ingredients_px = _measure_crop_line_height(gray, ing_bbox, pad_px=3, single_line=False)
        mrp_px = _measure_crop_line_height(gray, mrp_bbox, pad_px=2, single_line=True) if has_mrp else None
        net_qty_px = (
            _measure_crop_line_height(gray, net_bbox, pad_px=2, single_line=True)
            if has_net_qty
            else None
        )
    except Exception:
        return LegibilityResult(threshold=ratio_threshold, method="crop_measurement_fallback")

    method = "bbox_horizontal_ink_projection"

    # Fallback: if MRP or Net Qty bbox was missing/coarse, run horizontal ink projection
    # inside the declaration box where lines appear in order: Net Qty, MRP, Batch, Mfg, Expiry.
    if decl_bbox and ((has_mrp and mrp_px is None) or (has_net_qty and net_qty_px is None)):
        decl_lines = _fallback_declaration_box_lines(gray, decl_bbox)
        if decl_lines:
            method = "declaration_box_fallback_projection"
            idx = 0
            if has_net_qty and net_qty_px is None and idx < len(decl_lines):
                net_qty_px = float(decl_lines[idx][2])
                net_bbox = [
                    int(decl_lines[idx][0] * 1000 / img_h),
                    decl_bbox[1],
                    int(decl_lines[idx][1] * 1000 / img_h),
                    decl_bbox[3],
                ]
                idx += 1
            elif has_net_qty:
                idx += 1
            if has_mrp and mrp_px is None and idx < len(decl_lines):
                mrp_px = float(decl_lines[idx][2])
                mrp_bbox = [
                    int(decl_lines[idx][0] * 1000 / img_h),
                    decl_bbox[1],
                    int(decl_lines[idx][1] * 1000 / img_h),
                    decl_bbox[3],
                ]

    mrp_ratio: Optional[float] = None
    net_qty_ratio: Optional[float] = None
    mrp_too_small = False
    net_qty_too_small = False

    if ingredients_px and ingredients_px > 0:
        if has_mrp and mrp_px is not None:
            mrp_ratio = round(mrp_px / ingredients_px, 3)
            mrp_too_small = mrp_ratio < ratio_threshold
        if has_net_qty and net_qty_px is not None:
            net_qty_ratio = round(net_qty_px / ingredients_px, 3)
            net_qty_too_small = net_qty_ratio < ratio_threshold

    return LegibilityResult(
        ingredients_px=round(ingredients_px, 1) if ingredients_px is not None else None,
        mrp_px=round(mrp_px, 1) if mrp_px is not None else None,
        net_qty_px=round(net_qty_px, 1) if net_qty_px is not None else None,
        mrp_ratio=mrp_ratio,
        net_qty_ratio=net_qty_ratio,
        mrp_too_small=mrp_too_small,
        net_qty_too_small=net_qty_too_small,
        threshold=ratio_threshold,
        ingredients_bbox_used=ing_bbox,
        mrp_bbox_used=mrp_bbox,
        net_qty_bbox_used=net_bbox,
        method=method,
    )
