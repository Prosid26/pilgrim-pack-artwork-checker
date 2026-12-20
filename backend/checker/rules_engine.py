"""Layer 3 — Fixed Deterministic Compliance Rule Engine.

Loads `data/product_master.csv` dynamically and enforces every rule from `data/rules.md`
(Rules 1.1–1.12, 2.1–2.2, 3.1–3.3). Every finding explicitly cites its rule ID in both
`rule_id` and `detail`.
"""

from __future__ import annotations

import csv
import difflib
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

from .extractor import ClaimEquivalenceResult, ExtractionResult
from .legibility import LegibilityResult


REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MASTER_CSV = REPO_ROOT / "data" / "product_master.csv"

EXPECTED_HEADINGS = ("DIRECTIONS", "INGREDIENTS", "CAUTION")
PROHIBITED_MEDICAL_PATTERNS = [
    (r"\bcures?\b", "cure/cures"),
    (r"\btreat(?:s|ment)?\b", "treat/treatment"),
    (r"\bheals?\b", "heal"),
    (r"\bprevents?\b", "prevent"),
    (r"\bdiseases?\b", "disease"),
    (r"\bmedicine\b", "medicine"),
    (r"\bclinically\s+proven\b", "clinically proven"),
]
PROHIBITED_ABSOLUTE_PATTERNS = [
    (r"100\s*%", "100%"),
    (r"\bguaranteed?\b", "guaranteed"),
    (r"\bpermanent(?:ly)?\b", "permanent"),
    (r"\binstant\s+results?\b", "instant results"),
    (r"\bmiracles?\b", "miracle"),
]
LIQUID_UNITS = {"ml", "l"}
SOLID_UNITS = {"g", "kg"}
MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


@dataclass
class MasterProduct:
    product_code: str
    product_name: str
    variant: str
    net_quantity: str
    mrp_inr: float
    ingredients_in_order: List[str]
    approved_claims: List[str]


def load_product_master(csv_path: Path | str = DEFAULT_MASTER_CSV) -> List[MasterProduct]:
    products: List[MasterProduct] = []
    with open(csv_path, mode="r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            ingredients = [
                item.strip()
                for item in (row.get("ingredients_in_order") or "").split(";")
                if item.strip()
            ]
            claims = [
                item.strip()
                for item in (row.get("approved_claims") or "").split(";")
                if item.strip()
            ]
            products.append(
                MasterProduct(
                    product_code=row["product_code"].strip(),
                    product_name=row["product_name"].strip(),
                    variant=(row.get("variant") or "").strip(),
                    net_quantity=row["net_quantity"].strip(),
                    mrp_inr=float(row["mrp_inr"]),
                    ingredients_in_order=ingredients,
                    approved_claims=claims,
                )
            )
    return products


def _normalize_text(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def _parse_net_qty(raw: Optional[str]) -> Optional[Tuple[float, str]]:
    if not raw:
        return None
    m = re.search(r"(\d+(?:\.\d+)?)\s*(ml|l|g|kg|gm|gms|grams|litres?|liters?)\b", raw.strip(), re.I)
    if not m:
        return None
    value = float(m.group(1))
    unit = m.group(2).lower()
    if unit in ("gm", "gms", "gram", "grams"):
        unit = "g"
    elif unit in ("litre", "litres", "liter", "liters"):
        unit = "l"
    return value, unit


def _parse_mrp_numeric(mrp_raw: Optional[str], mrp_numeric: Optional[float]) -> Optional[float]:
    if mrp_numeric is not None:
        return float(mrp_numeric)
    if not mrp_raw:
        return None
    m = re.search(r"(\d+(?:,\d{3})*(?:\.\d+)?)", mrp_raw)
    if not m:
        return None
    return float(m.group(1).replace(",", ""))


def _parse_month_year(raw: Optional[str]) -> Optional[Tuple[int, int]]:
    if not raw:
        return None
    text = raw.strip()
    # MM/YYYY or MM-YYYY or MM/YY
    m = re.search(r"\b(0?[1-9]|1[0-2])\s*[/\-]\s*(\d{2,4})\b", text)
    if m:
        month = int(m.group(1))
        year = int(m.group(2))
        if year < 100:
            year += 2000
        return year, month
    # YYYY-MM or YYYY/MM
    m = re.search(r"\b(\d{4})\s*[/\-]\s*(0?[1-9]|1[0-2])\b", text)
    if m:
        return int(m.group(1)), int(m.group(2))
    # Mon YYYY / Month YYYY
    m = re.search(r"\b([A-Za-z]+)\.?\s*[/\-\s]\s*(\d{4})\b", text)
    if m and m.group(1).lower() in MONTH_MAP:
        return int(m.group(2)), MONTH_MAP[m.group(1).lower()]
    return None


def _is_valid_mrp_format(mrp_raw: str) -> bool:
    s = mrp_raw.strip()
    return bool(re.search(r"^(?:MRP\s*[:.]?\s*(?:Rs\.?|₹|INR)\s*\d|₹\s*\d)", s, re.I))


def resolve_sku(
    extracted_name: Optional[str],
    products: List[MasterProduct],
    product_code_override: Optional[str] = None,
) -> Tuple[Optional[MasterProduct], float]:
    """Match extracted product name to master SKU (exact or fuzzy >= 0.75)."""
    if product_code_override:
        for p in products:
            if p.product_code.upper() == product_code_override.strip().upper():
                return p, 1.0

    if not extracted_name:
        return None, 0.0

    target = _normalize_text(extracted_name)
    best_product: Optional[MasterProduct] = None
    best_ratio = 0.0
    for p in products:
        cand = _normalize_text(p.product_name)
        ratio = difflib.SequenceMatcher(None, target, cand).ratio()
        if ratio > best_ratio:
            best_ratio = ratio
            best_product = p

    if best_product and best_ratio >= 0.75:
        return best_product, round(best_ratio, 3)
    return None, round(best_ratio, 3)


def _making_finding(
    rule_id: str,
    error_type: str,
    severity: str,
    panel: str,
    location: str,
    bbox: Optional[List[int]],
    expected: str,
    found: str,
    detail: str,
) -> Dict[str, Any]:
    if rule_id not in detail:
        detail = f"{detail} ({rule_id})"
    return {
        "rule_id": rule_id,
        "error_type": error_type,
        "severity": severity,
        "panel": panel,
        "location": location,
        "bbox": bbox,
        "expected": expected,
        "found": found,
        "detail": detail,
    }


def _check_ingredients(
    extracted: ExtractionResult,
    master: MasterProduct,
    findings: List[Dict[str, Any]],
) -> None:
    ing_bbox = extracted.bboxes.ingredients_body
    found_list = [i.strip().rstrip(".") for i in extracted.ingredients_list if i.strip()]
    expected_list = master.ingredients_in_order

    if not found_list:
        findings.append(
            _making_finding(
                "Rule 1.11",
                "MISSING_INGREDIENT",
                "CRITICAL",
                "BACK",
                "Ingredients section",
                ing_bbox,
                ", ".join(expected_list),
                "(none found)",
                f"Full ingredient list is missing from the back panel (Rule 1.11).",
            )
        )
        return

    # Build normalized matching map with fuzzy alignment to distinguish typos vs missing/reordered
    matched_expected_indices: List[Optional[int]] = [None] * len(found_list)
    used_expected = set()

    # Pass 1: exact case-insensitive matches
    for f_idx, f_item in enumerate(found_list):
        fn = _normalize_text(f_item)
        for e_idx, e_item in enumerate(expected_list):
            if e_idx in used_expected:
                continue
            if fn == _normalize_text(e_item):
                matched_expected_indices[f_idx] = e_idx
                used_expected.add(e_idx)
                break

    # Pass 2: fuzzy matches (>= 0.80) for spelling errors
    for f_idx, f_item in enumerate(found_list):
        if matched_expected_indices[f_idx] is not None:
            continue
        fn = _normalize_text(f_item)
        best_e = None
        best_r = 0.0
        for e_idx, e_item in enumerate(expected_list):
            if e_idx in used_expected:
                continue
            ratio = difflib.SequenceMatcher(None, fn, _normalize_text(e_item)).ratio()
            if ratio > best_r:
                best_r = ratio
                best_e = e_idx
        if best_e is not None and best_r >= 0.80:
            matched_expected_indices[f_idx] = best_e
            used_expected.add(best_e)
            expected_name = expected_list[best_e]
            findings.append(
                _making_finding(
                    "Rule 2.2",
                    "INGREDIENT_SPELLING",
                    "MAJOR",
                    "BACK",
                    "Ingredients list",
                    ing_bbox,
                    expected_name,
                    f_item,
                    f"Ingredient spelling error: found '{f_item}' instead of '{expected_name}' (Rule 2.2, Rule 1.11).",
                )
            )
        else:
            findings.append(
                _making_finding(
                    "Rule 1.11",
                    "EXTRA_INGREDIENT",
                    "MAJOR",
                    "BACK",
                    "Ingredients list",
                    ing_bbox,
                    "Not in product master",
                    f_item,
                    f"Unlisted extra ingredient '{f_item}' found on back panel not in product master (Rule 1.11).",
                )
            )

    # Check missing ingredients
    for e_idx, e_item in enumerate(expected_list):
        if e_idx not in used_expected:
            findings.append(
                _making_finding(
                    "Rule 1.11",
                    "MISSING_INGREDIENT",
                    "CRITICAL",
                    "BACK",
                    "Ingredients list",
                    ing_bbox,
                    e_item,
                    "(missing)",
                    f"Missing ingredient '{e_item}' from back panel ingredient list (Rule 1.11).",
                )
            )

    # Check ingredient order among matched items
    ordered_pairs = [
        (f_idx, e_idx)
        for f_idx, e_idx in enumerate(matched_expected_indices)
        if e_idx is not None
    ]
    matched_seq = [e_idx for _, e_idx in ordered_pairs]
    if matched_seq != sorted(matched_seq):
        expected_order_str = ", ".join(expected_list[i] for i in sorted(matched_seq))
        found_order_str = ", ".join(found_list[f_idx] for f_idx, _ in ordered_pairs)
        findings.append(
            _making_finding(
                "Rule 1.11",
                "INGREDIENT_ORDER_MISMATCH",
                "MAJOR",
                "BACK",
                "Ingredients list",
                ing_bbox,
                expected_order_str,
                found_order_str,
                f"Ingredients are out of order compared to product master sequence (Rule 1.11).",
            )
        )


def _check_headings(extracted: ExtractionResult, findings: List[Dict[str, Any]]) -> None:
    headings_bbox = extracted.bboxes.back_headings
    found_headings = [h.strip() for h in extracted.back_headings if h.strip()]
    matched_expected = set()

    for h in found_headings:
        hu = h.upper().rstrip(":")
        if hu in EXPECTED_HEADINGS:
            matched_expected.add(hu)
            continue
        best_match = None
        best_r = 0.0
        for exp in EXPECTED_HEADINGS:
            ratio = difflib.SequenceMatcher(None, hu, exp).ratio()
            if ratio > best_r:
                best_r = ratio
                best_match = exp
        if best_match and best_r >= 0.72:
            matched_expected.add(best_match)
            findings.append(
                _making_finding(
                    "Rule 2.2",
                    "HEADING_SPELLING",
                    "MAJOR",
                    "BACK",
                    "Section heading",
                    headings_bbox,
                    best_match,
                    h,
                    f"Section heading spelling error: found '{h}' instead of '{best_match}' (Rule 2.2).",
                )
            )


def _check_claims(
    extracted: ExtractionResult,
    master: MasterProduct,
    findings: List[Dict[str, Any]],
    semantic_checker: Optional[Callable[[str, List[str]], ClaimEquivalenceResult]] = None,
) -> None:
    claims_bbox = extracted.bboxes.claims
    approved_norm = {_normalize_text(c) for c in master.approved_claims}
    approved_joined = _normalize_text(" ; ".join(master.approved_claims))

    for claim in extracted.front_claims:
        c_clean = claim.strip()
        if not c_clean:
            continue
        c_norm = _normalize_text(c_clean)

        # Rule 3.2: Prohibited medical/therapeutic claims
        medical_hit = None
        for pattern, label in PROHIBITED_MEDICAL_PATTERNS:
            if re.search(pattern, c_clean, re.I):
                # Allow if explicitly approved in master claims
                if not re.search(pattern, approved_joined, re.I):
                    medical_hit = label
                    break
        if medical_hit:
            findings.append(
                _making_finding(
                    "Rule 3.2",
                    "PROHIBITED_MEDICAL_CLAIM",
                    "CRITICAL",
                    "FRONT",
                    "Front claims",
                    claims_bbox,
                    "No medical or therapeutic claims",
                    c_clean,
                    f"Prohibited medical/therapeutic claim '{c_clean}' contains banned term '{medical_hit}' (Rule 3.2).",
                )
            )
            continue

        # Rule 3.3: Prohibited absolute/guarantee claims
        absolute_hit = None
        for pattern, label in PROHIBITED_ABSOLUTE_PATTERNS:
            if re.search(pattern, c_clean, re.I):
                absolute_hit = label
                break
        if absolute_hit:
            findings.append(
                _making_finding(
                    "Rule 3.3",
                    "PROHIBITED_ABSOLUTE_CLAIM",
                    "CRITICAL",
                    "FRONT",
                    "Front claims",
                    claims_bbox,
                    "No absolute or guarantee claims",
                    c_clean,
                    f"Prohibited absolute/guarantee claim '{c_clean}' contains banned term '{absolute_hit}' (Rule 3.3).",
                )
            )
            continue

        # Rule 3.1: Must match approved claims (exact or semantic paraphrase)
        if c_norm in approved_norm:
            continue

        is_equiv = False
        reason = "Does not match any approved claim in product master."
        if semantic_checker is not None:
            try:
                eq = semantic_checker(c_clean, master.approved_claims)
                is_equiv = eq.is_equivalent
                reason = eq.reason
            except Exception as exc:
                reason = f"Semantic check unavailable ({exc}); flagged for Regulatory review."

        if not is_equiv:
            findings.append(
                _making_finding(
                    "Rule 3.1",
                    "UNAPPROVED_CLAIM",
                    "MAJOR",
                    "FRONT",
                    "Front claims",
                    claims_bbox,
                    "; ".join(master.approved_claims),
                    c_clean,
                    f"Unapproved claim '{c_clean}' does not match approved claims for {master.product_name}: {reason} (Rule 3.1).",
                )
            )


def evaluate_rules(
    extracted: ExtractionResult,
    legibility: LegibilityResult,
    master_csv_path: Path | str = DEFAULT_MASTER_CSV,
    product_code_override: Optional[str] = None,
    semantic_checker: Optional[Callable[[str, List[str]], ClaimEquivalenceResult]] = None,
) -> Tuple[Optional[MasterProduct], float, List[Dict[str, Any]]]:
    """Run all deterministic rules from data/rules.md and return (master, match_score, findings)."""
    products = load_product_master(master_csv_path)
    master, match_score = resolve_sku(extracted.product_name, products, product_code_override)
    findings: List[Dict[str, Any]] = []
    bboxes = extracted.bboxes

    # Rule 1.1 & 2.2: Product name match & spelling
    if master is None:
        findings.append(
            _making_finding(
                "Rule 1.1",
                "PRODUCT_NAME_MISMATCH",
                "CRITICAL",
                "FRONT",
                "Product title",
                bboxes.product_name,
                "Valid product name from product_master.csv",
                extracted.product_name or "(missing)",
                f"Product name '{extracted.product_name}' did not match any SKU in product_master.csv (best similarity {match_score:.2f}) (Rule 1.1).",
            )
        )
        # Cannot evaluate SKU-specific comparisons without a matched product
        return None, match_score, findings

    if not extracted.product_name:
        findings.append(
            _making_finding(
                "Rule 1.1",
                "PRODUCT_NAME_MISMATCH",
                "CRITICAL",
                "FRONT",
                "Product title",
                bboxes.product_name,
                master.product_name,
                "(missing)",
                f"Product name is missing on the front panel; expected '{master.product_name}' (Rule 1.1).",
            )
        )
    elif extracted.product_name.strip() != master.product_name.strip():
        found_name = extracted.product_name.strip()
        is_typo = difflib.SequenceMatcher(None, found_name.lower(), master.product_name.lower()).ratio() >= 0.75
        findings.append(
            _making_finding(
                "Rule 2.2" if is_typo else "Rule 1.1",
                "PRODUCT_NAME_SPELLING" if is_typo else "PRODUCT_NAME_MISMATCH",
                "CRITICAL",
                "FRONT",
                "Product title",
                bboxes.product_name,
                master.product_name,
                found_name,
                f"Product name spelling/mismatch: found '{found_name}' instead of '{master.product_name}' (Rule 1.1, Rule 2.2).",
            )
        )

    # Rule 1.2: Net quantity presence, unit, and master match
    expected_net = _parse_net_qty(master.net_quantity)
    front_net = _parse_net_qty(extracted.front_net_qty)
    back_net = _parse_net_qty(extracted.back_net_qty)

    if not extracted.front_net_qty and not extracted.back_net_qty:
        findings.append(
            _making_finding(
                "Rule 1.2",
                "MISSING_NET_QUANTITY",
                "CRITICAL",
                "BOTH",
                "Front bottom & Back declaration box",
                bboxes.declaration_box or bboxes.front_net_qty,
                master.net_quantity,
                "(missing on both panels)",
                f"Net quantity is missing from the artwork; expected '{master.net_quantity}' (Rule 1.2).",
            )
        )
    elif not extracted.back_net_qty or not extracted.front_net_qty:
        missing_panel = "back" if not extracted.back_net_qty else "front"
        missing_bbox = bboxes.declaration_box if missing_panel == "back" else bboxes.front_net_qty
        findings.append(
            _making_finding(
                "Rule 1.2",
                "MISSING_NET_QUANTITY",
                "MAJOR",
                missing_panel.upper(),
                f"{missing_panel.capitalize()} panel net quantity",
                missing_bbox,
                master.net_quantity,
                f"(missing on {missing_panel} panel)",
                f"Net quantity is missing on the {missing_panel} panel; expected '{master.net_quantity}' on both panels (Rule 1.2).",
            )
        )

    if expected_net:
        exp_val, exp_unit = expected_net
        checked_qty = back_net or front_net
        qty_raw = extracted.back_net_qty or extracted.front_net_qty or ""
        qty_bbox = bboxes.net_qty_line or bboxes.declaration_box or bboxes.front_net_qty
        if checked_qty:
            got_val, got_unit = checked_qty
            if got_unit != exp_unit:
                findings.append(
                    _making_finding(
                        "Rule 1.2",
                        "WRONG_NET_QUANTITY_UNIT",
                        "CRITICAL",
                        "BOTH" if (front_net and back_net and front_net[1] == back_net[1]) else "BACK",
                        "Net Qty declaration",
                        qty_bbox,
                        master.net_quantity,
                        qty_raw,
                        f"Wrong net quantity unit: found '{qty_raw}' (unit '{got_unit}') instead of '{master.net_quantity}' (unit '{exp_unit}') (Rule 1.2).",
                    )
                )
            elif abs(got_val - exp_val) > 1e-6:
                findings.append(
                    _making_finding(
                        "Rule 1.2",
                        "NET_QUANTITY_MISMATCH",
                        "CRITICAL",
                        "BACK" if back_net else "FRONT",
                        "Net Qty declaration",
                        qty_bbox,
                        master.net_quantity,
                        qty_raw,
                        f"Net quantity mismatch: found '{qty_raw}' instead of '{master.net_quantity}' (Rule 1.2).",
                    )
                )
        if front_net and back_net and front_net != back_net:
            findings.append(
                _making_finding(
                    "Rule 1.2",
                    "NET_QUANTITY_MISMATCH",
                    "CRITICAL",
                    "BOTH",
                    "Front vs Back net quantity",
                    qty_bbox,
                    f"Matching '{master.net_quantity}' on both panels",
                    f"Front: {extracted.front_net_qty} / Back: {extracted.back_net_qty}",
                    f"Front and back net quantity do not match (Front: '{extracted.front_net_qty}', Back: '{extracted.back_net_qty}') (Rule 1.2).",
                )
            )

    # Rule 1.3: MRP presence, format, and value match
    mrp_val = _parse_mrp_numeric(extracted.mrp_raw, extracted.mrp_numeric)
    if not extracted.mrp_raw or mrp_val is None:
        findings.append(
            _making_finding(
                "Rule 1.3",
                "MISSING_MRP",
                "CRITICAL",
                "BACK",
                "Declaration box",
                bboxes.declaration_box,
                f"MRP Rs {master.mrp_inr:.2f}",
                "(missing)",
                f"MRP declaration is missing from the pack; expected 'MRP Rs {master.mrp_inr:.2f}' (Rule 1.3).",
            )
        )
    else:
        if not _is_valid_mrp_format(extracted.mrp_raw):
            findings.append(
                _making_finding(
                    "Rule 1.3",
                    "MRP_FORMAT_ERROR",
                    "MAJOR",
                    "BACK",
                    "MRP line",
                    bboxes.mrp_line or bboxes.declaration_box,
                    f"MRP Rs {master.mrp_inr:.2f} (or ₹{int(master.mrp_inr)})",
                    extracted.mrp_raw,
                    f"MRP format error: found '{extracted.mrp_raw}', expected format 'MRP Rs X' or '₹X' (Rule 1.3).",
                )
            )
        if abs(mrp_val - master.mrp_inr) > 0.01:
            findings.append(
                _making_finding(
                    "Rule 1.3",
                    "MRP_MISMATCH",
                    "CRITICAL",
                    "BACK",
                    "MRP line",
                    bboxes.mrp_line or bboxes.declaration_box,
                    f"MRP Rs {master.mrp_inr:.2f}",
                    extracted.mrp_raw,
                    f"MRP mismatch: found '{extracted.mrp_raw}' (Rs {mrp_val:.2f}) instead of product master MRP Rs {master.mrp_inr:.2f} (Rule 1.3).",
                )
            )

    # Rule 1.4: "Inclusive of all taxes" next to MRP
    if extracted.mrp_raw and not extracted.has_inclusive_of_taxes:
        findings.append(
            _making_finding(
                "Rule 1.4",
                "MISSING_TAX_INCLUSIVE_TEXT",
                "CRITICAL",
                "BACK",
                "MRP line",
                bboxes.mrp_line or bboxes.declaration_box,
                "(Inclusive of all taxes)",
                "(missing next to MRP)",
                f"Missing '(Inclusive of all taxes)' text next to MRP (Rule 1.4).",
            )
        )

    # Rule 1.5: Batch number
    if not extracted.batch_no or not extracted.batch_no.strip():
        findings.append(
            _making_finding(
                "Rule 1.5",
                "MISSING_BATCH_NUMBER",
                "CRITICAL",
                "BACK",
                "Declaration box",
                bboxes.declaration_box,
                "Batch No. <value>",
                "(missing)",
                "Missing mandatory 'Batch No.' declaration in the back panel declaration box (Rule 1.5).",
            )
        )

    # Rule 1.6: Manufacturing date
    mfg_ym = _parse_month_year(extracted.mfg_date)
    if not extracted.mfg_date or mfg_ym is None:
        findings.append(
            _making_finding(
                "Rule 1.6",
                "MISSING_MFG_DATE",
                "CRITICAL",
                "BACK",
                "Declaration box",
                bboxes.declaration_box,
                "Mfg. Date: MM/YYYY",
                extracted.mfg_date or "(missing)",
                "Missing or invalid manufacturing date (month and year required) (Rule 1.6).",
            )
        )

    # Rule 1.7: Expiry date
    exp_ym = _parse_month_year(extracted.expiry_date)
    if not extracted.expiry_date or exp_ym is None:
        findings.append(
            _making_finding(
                "Rule 1.7",
                "MISSING_EXPIRY_DATE",
                "CRITICAL",
                "BACK",
                "Declaration box",
                bboxes.declaration_box,
                "Use before / Expiry: MM/YYYY",
                extracted.expiry_date or "(missing)",
                "Missing 'Use before' or 'Expiry' date with month and year (Rule 1.7).",
            )
        )
    elif mfg_ym is not None and exp_ym <= mfg_ym:
        findings.append(
            _making_finding(
                "Rule 1.7",
                "MISSING_EXPIRY_DATE",
                "CRITICAL",
                "BACK",
                "Declaration box",
                bboxes.declaration_box,
                f"Expiry date after Mfg. Date ({extracted.mfg_date})",
                extracted.expiry_date,
                f"Invalid expiry date '{extracted.expiry_date}': must be after manufacturing date '{extracted.mfg_date}' (Rule 1.7).",
            )
        )

    # Rule 1.8: Manufacturer name, full address, and 6-digit Indian PIN code
    mfg_details = (extracted.manufacturer_details or "").strip()
    has_pin = bool(re.search(r"\b\d{6}\b", mfg_details))
    if not mfg_details or not has_pin:
        findings.append(
            _making_finding(
                "Rule 1.8",
                "MISSING_MANUFACTURER_DETAILS",
                "CRITICAL",
                "BACK",
                "Back panel footer",
                bboxes.footer,
                "Manufactured by: <Name>, <Full Address>, <6-digit PIN>",
                mfg_details or "(missing — 'Marketed by' alone does not satisfy Rule 1.8)",
                "Missing manufacturer name, full address, or 6-digit PIN code ('Marketed by' alone does not satisfy Rule 1.8).",
            )
        )

    # Rule 1.9: Manufacturing licence number
    if not extracted.mfg_licence_no or not extracted.mfg_licence_no.strip():
        findings.append(
            _making_finding(
                "Rule 1.9",
                "MISSING_MFG_LICENCE",
                "CRITICAL",
                "BACK",
                "Back panel footer",
                bboxes.footer,
                "Mfg. Lic. No.: <licence number>",
                "(missing)",
                "Missing mandatory manufacturing licence number (Mfg. Lic. No.) (Rule 1.9).",
            )
        )

    # Rule 1.10: Customer care details (email or phone)
    care = (extracted.customer_care or "").strip()
    has_email = bool(re.search(r"[\w.\-+]+@[\w\-]+\.[\w.\-]+", care))
    has_phone = bool(re.search(r"(?:\+?\d[\d\s\-]{7,}\d)", care))
    if not care or (not has_email and not has_phone):
        findings.append(
            _making_finding(
                "Rule 1.10",
                "MISSING_CUSTOMER_CARE",
                "CRITICAL",
                "BACK",
                "Back panel footer",
                bboxes.footer,
                "Customer care email and/or phone number",
                care or "(missing)",
                "Missing mandatory customer care contact details (email or phone) (Rule 1.10).",
            )
        )

    # Rule 1.11 & 2.2: Ingredients list & spelling
    _check_ingredients(extracted, master, findings)

    # Rule 1.12: Directions & Caution
    if not extracted.directions_text or not extracted.directions_text.strip():
        findings.append(
            _making_finding(
                "Rule 1.12",
                "MISSING_DIRECTIONS",
                "MAJOR",
                "BACK",
                "Directions section",
                bboxes.back_headings,
                "Directions for use text",
                "(missing)",
                "Missing directions for use on the back panel (Rule 1.12).",
            )
        )
    if not extracted.caution_text or not extracted.caution_text.strip():
        findings.append(
            _making_finding(
                "Rule 1.12",
                "MISSING_CAUTION",
                "MAJOR",
                "BACK",
                "Caution section",
                bboxes.back_headings,
                "Caution text",
                "(missing)",
                "Missing caution statement on the back panel (Rule 1.12).",
            )
        )

    # Rule 2.2: Section heading spelling
    _check_headings(extracted, findings)

    # Rule 2.1: Deterministic CV legibility check
    if legibility.mrp_too_small and legibility.mrp_px is not None and legibility.ingredients_px is not None:
        findings.append(
            _making_finding(
                "Rule 2.1",
                "MRP_FONT_TOO_SMALL",
                "CRITICAL",
                "BACK",
                "MRP line",
                legibility.mrp_bbox_used or bboxes.mrp_line or bboxes.declaration_box,
                f"At least ingredient text height (~{legibility.ingredients_px:.0f}px)",
                f"~{legibility.mrp_px:.0f}px (ratio {legibility.mrp_ratio:.2f})",
                f"MRP text height (~{legibility.mrp_px:.0f}px) is smaller than ingredient list text (~{legibility.ingredients_px:.0f}px, ratio {legibility.mrp_ratio:.2f} < {legibility.threshold:.2f}) (Rule 2.1).",
            )
        )

    if legibility.net_qty_too_small and legibility.net_qty_px is not None and legibility.ingredients_px is not None:
        findings.append(
            _making_finding(
                "Rule 2.1",
                "NET_QTY_FONT_TOO_SMALL",
                "CRITICAL",
                "BACK",
                "Net Qty line",
                legibility.net_qty_bbox_used or bboxes.net_qty_line or bboxes.declaration_box,
                f"At least ingredient text height (~{legibility.ingredients_px:.0f}px)",
                f"~{legibility.net_qty_px:.0f}px (ratio {legibility.net_qty_ratio:.2f})",
                f"Net quantity text height (~{legibility.net_qty_px:.0f}px) is smaller than ingredient list text (~{legibility.ingredients_px:.0f}px, ratio {legibility.net_qty_ratio:.2f} < {legibility.threshold:.2f}) (Rule 2.1).",
            )
        )

    # Rule 3.1, 3.2, 3.3: Claims
    _check_claims(extracted, master, findings, semantic_checker=semantic_checker)

    return master, match_score, findings
