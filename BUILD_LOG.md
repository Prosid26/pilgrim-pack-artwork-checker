# PackGuard — BUILD_LOG.md

**Project:** Pilgrim Project 03 — Pack Artwork Checker & Tamper-Evident Version Tracker  
**Stack:** FastAPI + SQLAlchemy (SQLite locally / PostgreSQL on Render) + OpenCV/Pillow + Gemini Vision (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`) | Next.js (App Router, TypeScript) + Tailwind CSS + SWR (Vercel)

---

## 1. System Architecture & Data Flow

PackGuard replaces ad-hoc WhatsApp/email artwork review with a single web workspace combining automated compliance checking, sequential human approvals, turnaround tracking, and cryptographic tamper-evident history.

```text
Artwork PNG Upload (Front + Back Panels)
            │
            ▼
┌──────────────────────────────────────────────────────────┐
│  Layer 1 — AI Vision Extraction (backend/checker/extractor.py)
│  Gemini 3.5 Flash Lite (temperature=0, strict JSON schema)
│  • Character-for-character transcription (no autocorrect)
│  • Normalized [ymin, xmin, ymax, xmax] bounding boxes
│  • Narrow semantic helper ONLY for Rule 3.1 paraphrases
└───────────────────────────┬──────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────┐
│  Layer 2 — Deterministic CV Legibility (legibility.py)
│  OpenCV + Pillow horizontal ink projection
│  • Dynamic background luminance threshold (bg_p90 - 35)
│  • Measures ingredients_px, mrp_px, net_qty_px
│  • Flags Rule 2.1 whenever ratio < 0.80
└───────────────────────────┬──────────────────────────────┘
                            ▼
┌──────────────────────────────────────────────────────────┐
│  Layer 3 — Fixed Compliance Rule Engine (rules_engine.py)
│  Dynamic product_master.csv lookup (fuzzy SKU >= 0.75)
│  • Rules 1.1–1.12 (mandatory declarations & formats)
│  • Rules 2.1–2.2 (legibility ratio & exact spelling)
│  • Rules 3.1–3.3 (prohibited medical/absolute/unapproved)
└───────────────────────────┬──────────────────────────────┘
                            ▼
   Structured Findings + Bounding Boxes + Pixel Metrics
   Saved to DB (never auto-marks READY_TO_PRINT)
                            │
                            ▼
   5-Step Sequential Human Workflow (Rule 4)
   Design Lead → Brand Manager → Regulatory → Quality → Print Vendor
   • Server-side RBAC + self-approval block (HTTP 403)
   • Mandatory rejection comment (HTTP 400)
   • Append-only DB triggers + SHA-256 hash chain
```

---

## 2. Explicit Separation: AI vs. Computer Vision vs. Fixed Rules

| Layer | Technique | What It Handles | Why This Boundary Was Chosen |
|---|---|---|---|
| **Layer 1: Text & Layout Extraction** | AI Vision (`gemini-3.5-flash-lite`, `temperature=0`, structured JSON schema) | Reads both front & back panels of arbitrary unseen pack designs, transcribes exact spelling (`Niacinamde`, `DIRECTONS`), distinguishes `"Marketed by"` from `"Manufactured by"`, locates normalized bounding boxes (`0–1000`). | Pack layouts vary across brands and SKUs. Rigid regex OCR templates break when a product title wraps onto two lines or a declaration box shifts height. |
| **Layer 1b: Rule 3.1 Paraphrase Check** | Narrow AI semantic check | Triggered **only** when a non-banned front claim does not match `approved_claims` verbatim. Answers whether it means the same thing in different words. | Rule 3.1 explicitly allows *"claims that say the same thing in different words"* — something exact string matching cannot judge fairly. |
| **Layer 2: Font Size Legibility** | Deterministic CV (`OpenCV` + `Pillow`) | Measures actual pixel ink height of `ingredients_body`, `mrp_line`, and `net_qty_line` via horizontal ink projection (with a fallback scan inside `declaration_box`). Flags Rule 2.1 when ratio `< 0.80`. | LLMs cannot reliably count rendered pixels or compare font point sizes accurately. Deterministic pixel measurement gives reproducible numbers (e.g., `5.0px vs 13.0px, ratio 0.39`). |
| **Layer 3: Compliance Rules** | Fixed Python Logic | Exact product name check, net quantity value/unit match, MRP format & value, tax text, Batch/Mfg/Expiry date parsing & ordering, 6-digit PIN regex, ingredient fuzzy alignment (typo vs missing vs reorder), banned medical/absolute claim word-boundary regexes. | Regulatory checks must be 100% deterministic, auditable, fast, and free of hallucination. Every finding cites its exact `Rule X.Y` ID. |

---

## 3. Tamper-Evident History & RBAC Guards

### Append-Only Database Triggers
In `backend/database.py`, PackGuard installs database-level triggers on `audit_logs`:
- SQLite: `BEFORE UPDATE` and `BEFORE DELETE` -> `SELECT RAISE(ABORT, 'Audit log is immutable')`.
- PostgreSQL: equivalent `BEFORE UPDATE` / `BEFORE DELETE` PL/pgSQL trigger function.

Even raw SQL statements cannot mutate or erase historical approval rows.

### SHA-256 Hash Chain
Every event (`UPLOADED`, `AUTO_CHECK_COMPLETED`, `APPROVED`, `REJECTED`, `MARKED_READY_TO_PRINT`, `SUPERSEDED`) is chained to the previous row's hash starting from the genesis hash (`0000...0000`):

```text
entry_hash = sha256(f"{prev_hash}|{seq}|{artwork_id}|{version_id}|{actor_id}|{actor_role}|{action}|{comment}|{timestamp_iso}")
```

`GET /api/audit/verify` recomputes the entire chain from row 1 and reports `{ valid, total_entries, latest_hash, broken_at_seq }`. Users can trigger live verification from the header badge modal in the UI.

### Server-Side Workflow Guards (Rule 4)
All mutations enforce permissions via `X-User-Id` on FastAPI — never trusting frontend-only hiding:
1. **Sequential Order:** `PENDING_DESIGN_LEAD` (1) → `PENDING_BRAND_MANAGER` (2) → `PENDING_REGULATORY` (3) → `PENDING_QUALITY` (4) → `PENDING_PRINT_VENDOR` (5) → `READY_TO_PRINT`.
2. **Self-Approval Prohibition (HTTP 403):** If `current_user.id == version.uploaded_by`, FastAPI rejects approval with `"Uploader cannot approve their own artwork version (Rule 4)"`.
3. **Role/Step Gating (HTTP 403):** Only the exact role matching the pending step can approve or reject.
4. **Required Rejection Comment (HTTP 400):** Rejecting without a non-empty comment is blocked. Rejecting transitions status to `CHANGES_REQUESTED` and routes ownership to `DESIGNER`.
5. **New Version Restart:** Uploading `v2+` under an existing artwork group runs the automated checker and resets approvals to Step 1.
6. **Single Active `READY_TO_PRINT`:** When Step 5 approves a version, any previously `READY_TO_PRINT` version of the same artwork is atomically marked `SUPERSEDED`.
7. **Human-in-the-Loop Limit:** Automated checks (`AUTO_PASS` / `AUTO_FAIL`) never promote an artwork to `READY_TO_PRINT`.

---

## 4. Benchmark Results on `A01`–`A12` + `A02_v2`

Running `python backend/scripts/run_batch_check.py` (with `seed_extractions.json` for Layer 1 when `GEMINI_API_KEY` is unset, plus **live** Layer 2 OpenCV/Pillow pixel measurement and **live** Layer 3 rule engine) produced **0 misses and 0 false alarms**:

| Artwork | Status | Findings Caught | Key Measured Ratios (OpenCV) |
|---|---|---|---|
| **A01** | `AUTO_PASS` | `NONE` | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A02** | `AUTO_FAIL` | `MRP_MISMATCH` (Rule 1.3: Rs 499 vs Rs 449) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A02_v2** | `AUTO_PASS` | `NONE` (MRP fixed to Rs 449) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A03** | `AUTO_FAIL` | `MISSING_NET_QUANTITY` (Rule 1.2) | ing=13.0px, mrp=13.0px (1.00×), net=N/A |
| **A04** | `AUTO_FAIL` | `PROHIBITED_MEDICAL_CLAIM` (Rule 3.2), `PROHIBITED_ABSOLUTE_CLAIM` (Rule 3.3) | ing=12.5px, mrp=13.0px (1.04×), net=13.0px (1.04×) |
| **A05** | `AUTO_FAIL` | `MISSING_INGREDIENT` (Rule 1.11: Ascorbyl Glucoside) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A06** | `AUTO_FAIL` | `MISSING_BATCH_NUMBER` (Rule 1.5), `MISSING_EXPIRY_DATE` (Rule 1.7) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A07** | `AUTO_FAIL` | `PRODUCT_NAME_SPELLING`, `INGREDIENT_SPELLING`, `HEADING_SPELLING` (Rule 2.2) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A08** | `AUTO_PASS` | `NONE` | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A09** | `AUTO_FAIL` | `WRONG_NET_QUANTITY_UNIT` (Rule 1.2: `200 g` vs `200 ml`) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A10** | `AUTO_FAIL` | `MISSING_MANUFACTURER_DETAILS` (1.8), `MISSING_MFG_LICENCE` (1.9), `MISSING_CUSTOMER_CARE` (1.10) | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |
| **A11** | `AUTO_FAIL` | `MISSING_TAX_INCLUSIVE_TEXT` (1.4), `MRP_FONT_TOO_SMALL` (2.1: **~5px vs ~13px, ratio 0.39**) | ing=13.0px, **mrp=5.0px (0.39×)**, net=13.0px (1.00×) |
| **A12** | `AUTO_PASS` | `NONE` | ing=13.0px, mrp=13.0px (1.00×), net=13.0px (1.00×) |

---

## 5. Backend End-to-End Verification

Verified by `backend/scripts/test_backend.py`:
- Bootstrap seeding (12 artworks, `A01` fully approved `READY_TO_PRINT`, `A02 v1` rejected → `A02 v2` waiting on Brand Manager, valid genesis SHA-256 chain)
- Raw SQL `UPDATE` and `DELETE` blocked by SQLite immutability triggers
- Role/step gate enforcement (`HTTP 403`)
- Empty rejection comment blocked (`HTTP 400`)
- Uploader self-approval blocked (`HTTP 403`)
- Unseen upload without `GEMINI_API_KEY` cleanly returns `HTTP 503` with configuration instructions (never silently fakes results)
- Rejection transitions to `CHANGES_REQUESTED`
- Full sequential approval reaches `READY_TO_PRINT` and atomically marks prior `READY_TO_PRINT` version as `SUPERSEDED`
- Batch CSV export verified and audit hash chain stays valid across all mutations

---

## 6. Trade-offs & Future Improvements

- **API Key Fallback Honesty:** In offline/demo environments without `GEMINI_API_KEY`, startup uses pre-transcribed `seed_extractions.json` for `A01`–`A12` + `A02_v2` (while still executing live OpenCV/Pillow pixel measurements and live rules engine checks). Live unseen uploads fail loudly with HTTP 503 until `GEMINI_API_KEY` is provided.
- **Physical Print Calibration (mm vs px):** Rule 2.1 currently compares relative pixel heights (`mrp_px / ingredients_px`). Adding DPI/dieline metadata parsing from PDF/AI files would allow checking absolute millimeter minimum font heights required under Legal Metrology Packaged Commodities Rules.
- **Real Authentication (JWT/SSO):** The demo uses a fast `X-User-Id` Role Switcher for frictionless evaluation; production deployment should replace it with signed JWT/SSO sessions while preserving the exact same FastAPI guard middleware.
- **Object Storage:** Uploaded PNGs currently write to local disk (`/static/uploads`). On ephemeral Render instances, swapping storage to S3/R2/Cloudflare Images preserves uploads across redeploys.
- **Notifications:** Adding Slack/email webhook alerts when an artwork enters a reviewer's step would eliminate the remaining manual handoff lag.
