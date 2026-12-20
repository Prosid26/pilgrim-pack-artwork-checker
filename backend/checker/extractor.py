"""Layer 1 — AI Vision Extraction using Gemini Vision (gemini-3.5-flash-lite).

Sends BOTH the full artwork image AND a 2x upscaled crop of the back-panel
declaration region so tiny text (e.g., 5px MRP on A11) is transcribed faithfully.
Transcribes every visible word character-for-character without autocorrecting
spelling mistakes, and returns normalized bounding boxes (0-1000 scale).

Includes 1 automatic retry with short backoff on transient Gemini API errors.
Also exposes a narrow semantic-equivalence helper ONLY for Rule 3.1.
"""

from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import List, Optional, Tuple

from pydantic import BaseModel, Field


class MissingAPIKeyError(RuntimeError):
    """Raised when live Gemini Vision extraction is requested without GEMINI_API_KEY."""


TRANSIENT_ERROR_MARKERS = (
    "429",
    "500",
    "502",
    "503",
    "504",
    "rate limit",
    "resource_exhausted",
    "unavailable",
    "deadline",
    "timeout",
    "temporarily",
    "internal",
    "connection",
)


class BoundingBoxes(BaseModel):
    product_name: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    claims: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    front_net_qty: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    back_headings: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    ingredients_body: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    declaration_box: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    mrp_line: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    net_qty_line: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )
    footer: Optional[List[int]] = Field(
        default=None, description="[ymin, xmin, ymax, xmax] normalized 0-1000 on full image"
    )


class ExtractionResult(BaseModel):
    product_name: Optional[str] = None
    variant: Optional[str] = None
    front_claims: List[str] = Field(default_factory=list)
    front_net_qty: Optional[str] = None
    back_headings: List[str] = Field(default_factory=list)
    directions_text: Optional[str] = None
    ingredients_list: List[str] = Field(default_factory=list)
    caution_text: Optional[str] = None
    back_net_qty: Optional[str] = None
    mrp_raw: Optional[str] = None
    mrp_numeric: Optional[float] = None
    has_inclusive_of_taxes: bool = False
    batch_no: Optional[str] = None
    mfg_date: Optional[str] = None
    expiry_date: Optional[str] = None
    manufacturer_details: Optional[str] = None
    mfg_licence_no: Optional[str] = None
    customer_care: Optional[str] = None
    bboxes: BoundingBoxes = Field(default_factory=BoundingBoxes)


class ClaimEquivalenceResult(BaseModel):
    is_equivalent: bool
    matched_approved_claim: Optional[str] = None
    reason: str


EXTRACTION_PROMPT = """You are a forensic packaging QA transcription engine.
You are given TWO images:
- Image 1: The FULL flat cosmetic product pack artwork (typically Front panel on left, Back panel on right).
- Image 2: A 2x upscaled zoom crop of the right-half middle vertical band (back-panel declaration region) to help you read very small text like tiny MRP lines, "(Inclusive of all taxes)", Batch No., Mfg. Date, and Expiry Date.

CRITICAL RULES:
1. Transcribe EVERY word, heading, product name, ingredient, claim, and declaration CHARACTER-FOR-CHARACTER as printed in the image.
2. NEVER autocorrect spelling mistakes! For example, if the image literally reads "Niacinamde", output "Niacinamde". If a heading literally reads "DIRECTONS", output "DIRECTONS".
3. Do NOT skip tiny text! Always inspect Image 2 carefully to read small-font MRP, Net Qty, Batch No., Mfg. Date, Expiry Date, and "(Inclusive of all taxes)".
4. Do NOT invent, infer, or fill in any missing fields. If a field is NOT visibly printed on the pack, return null (or [] for lists).
5. For `manufacturer_details`: ONLY extract the line(s) starting with "Manufactured by" (or "Mfd. by" / "Mfg. by"). Do NOT put "Marketed by" into `manufacturer_details` — leave it null if only "Marketed by" appears.
6. For `has_inclusive_of_taxes`: return true ONLY if the phrase "Inclusive of all taxes" (or equivalent) is visibly printed right next to/below the MRP.
7. For `expiry_date`: extract the date value labelled "Use before" or "Expiry" (or "Exp."). Return null if absent.
8. For `ingredients_list`: preserve the EXACT printed order, split by commas, trimming leading/trailing whitespace and any trailing period.
9. For `bboxes`: return tight normalized bounding boxes [ymin, xmin, ymax, xmax] on a 0-1000 scale relative to IMAGE 1 (the full artwork, NOT Image 2):
   - `product_name`: main product title on the Front panel
   - `claims`: bulleted claims block on the Front panel
   - `front_net_qty`: net quantity at the bottom of the Front panel (null if missing)
   - `back_headings`: section heading area on the Back panel (especially any misspelled heading)
   - `ingredients_body`: ONLY the ingredient text lines below the INGREDIENTS heading (exclude the heading itself)
   - `declaration_box`: bordered declaration box on the Back panel
   - `mrp_line`: tightly around ONLY the MRP text line (null if missing)
   - `net_qty_line`: tightly around ONLY the Net Qty text line inside the declaration box (null if missing)
   - `footer`: manufacturer / licence / marketed by / customer care block below the declaration box
"""


def _clamp_bbox(bbox: Optional[List[int]]) -> Optional[List[int]]:
    if not bbox or len(bbox) != 4:
        return None
    try:
        y1, x1, y2, x2 = [max(0, min(1000, int(round(v)))) for v in bbox]
    except (TypeError, ValueError):
        return None
    if y2 <= y1 or x2 <= x1:
        return None
    return [y1, x1, y2, x2]


def _sanitize_bboxes(result: ExtractionResult) -> ExtractionResult:
    b = result.bboxes
    result.bboxes = BoundingBoxes(
        product_name=_clamp_bbox(b.product_name),
        claims=_clamp_bbox(b.claims),
        front_net_qty=_clamp_bbox(b.front_net_qty),
        back_headings=_clamp_bbox(b.back_headings),
        ingredients_body=_clamp_bbox(b.ingredients_body),
        declaration_box=_clamp_bbox(b.declaration_box),
        mrp_line=_clamp_bbox(b.mrp_line),
        net_qty_line=_clamp_bbox(b.net_qty_line),
        footer=_clamp_bbox(b.footer),
    )
    return result


def _is_transient_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(marker in msg for marker in TRANSIENT_ERROR_MARKERS)


def _call_with_retry(fn, retries: int = 1, backoff_seconds: float = 1.5):
    last_exc = None
    for attempt in range(retries + 1):
        try:
            return fn()
        except Exception as exc:
            last_exc = exc
            if attempt < retries and _is_transient_error(exc):
                time.sleep(backoff_seconds)
                continue
            raise
    raise last_exc  # pragma: no cover


def _build_declaration_crop(rgb_img) -> "Image.Image":
    """Return a 2x upscaled crop of the back-panel declaration region (right half, middle band)."""
    from PIL import Image

    w, h = rgb_img.size
    if w < 20 or h < 20:
        return rgb_img.copy()
    x1 = int(round(w * 0.48))
    x2 = w
    y1 = int(round(h * 0.22))
    y2 = int(round(h * 0.62))
    crop = rgb_img.crop((x1, y1, x2, y2))
    cw, ch = crop.size
    return crop.resize((max(1, cw * 2), max(1, ch * 2)), Image.Resampling.LANCZOS)


def _get_client():
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise MissingAPIKeyError(
            "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in backend/.env "
            "to run live Gemini Vision extraction on newly uploaded artworks."
        )
    from google import genai

    return genai.Client(api_key=api_key)


def _parse_json_response(raw_text: str) -> dict:
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()
    return json.loads(cleaned)


DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"


def _get_model_name() -> str:
    return os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL


def extract_artwork_data(image_path: str | Path) -> ExtractionResult:
    """Call Gemini Vision (GEMINI_MODEL env var, default gemini-3.5-flash-lite, temperature=0) with full image + 2x declaration crop."""
    from google.genai import types
    from PIL import Image

    client = _get_client()
    img_path = Path(image_path)
    if not img_path.exists():
        raise FileNotFoundError(f"Artwork image not found: {img_path}")

    with Image.open(img_path) as img:
        rgb_img = img.convert("RGB")
        decl_crop = _build_declaration_crop(rgb_img)

        def _invoke():
            return client.models.generate_content(
                model=_get_model_name(),
                contents=[EXTRACTION_PROMPT, rgb_img, decl_crop],
                config=types.GenerateContentConfig(
                    temperature=0.0,
                    response_mime_type="application/json",
                    response_schema=ExtractionResult,
                ),
            )

        response = _call_with_retry(_invoke, retries=1, backoff_seconds=1.5)

    raw_text = (response.text or "").strip()
    data = _parse_json_response(raw_text)
    result = ExtractionResult.model_validate(data)
    return _sanitize_bboxes(result)


def check_claim_equivalence(
    claim: str, approved_claims: List[str]
) -> ClaimEquivalenceResult:
    """Rule 3.1 narrow AI helper: check if a non-banned claim paraphrases an approved claim."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        return ClaimEquivalenceResult(
            is_equivalent=False,
            matched_approved_claim=None,
            reason=(
                "Does not exactly match approved claims; GEMINI_API_KEY not set for "
                "semantic paraphrase check, flagged for Regulatory review."
            ),
        )

    from google.genai import types

    client = _get_client()
    prompt = (
        "You are a cosmetic regulatory compliance reviewer applying Rule 3.1:\n"
        "'Only claims listed under approved_claims in the product master may appear, "
        "or claims that say the same thing in different words.'\n\n"
        f"Candidate claim on pack: {json.dumps(claim)}\n"
        f"Approved claims list: {json.dumps(approved_claims)}\n\n"
        "Does the candidate claim say essentially the same thing as one of the approved "
        "claims without introducing any stronger efficacy, new benefit, timeframe, or "
        "unapproved attribute? Return structured JSON."
    )

    def _invoke():
        return client.models.generate_content(
            model=_get_model_name(),
            contents=[prompt],
            config=types.GenerateContentConfig(
                temperature=0.0,
                response_mime_type="application/json",
                response_schema=ClaimEquivalenceResult,
            ),
        )

    response = _call_with_retry(_invoke, retries=1, backoff_seconds=1.5)
    raw_text = (response.text or "").strip()
    return ClaimEquivalenceResult.model_validate(_parse_json_response(raw_text))
