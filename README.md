# PackGuard — Pilgrim Pack Artwork Checker & Version Tracker

A full-stack compliance checker and tamper-evident approval workflow tracker for cosmetic pack artworks (Pilgrim Project 03).

- **Backend:** FastAPI + SQLAlchemy (SQLite locally, PostgreSQL-ready via `DATABASE_URL`) + OpenCV/Pillow + Gemini Vision (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`)
- **Frontend:** Next.js (App Router, TypeScript) + Tailwind CSS + Lucide icons + SWR

---

## Key Features

- **3-Layer Hybrid Automated Checker**
  1. **Layer 1 — AI Vision Extraction (`backend/checker/extractor.py`):** Gemini Vision (`gemini-3.5-flash-lite`, configurable via `GEMINI_MODEL`, `temperature=0`, structured JSON schema) transcribes both Front & Back panels character-for-character (never autocorrecting typos) and returns normalized bounding boxes (`0–1000`). Includes a narrow semantic-check helper exclusively for Rule 3.1 paraphrases.
  2. **Layer 2 — Deterministic CV Legibility (`backend/checker/legibility.py`):** OpenCV + Pillow measure rendered pixel ink heights of Ingredients, MRP, and Net Qty lines and flag Rule 2.1 whenever `ratio < 0.80`.
  3. **Layer 3 — Fixed Rule Engine (`backend/checker/rules_engine.py`):** Dynamically loads `data/product_master.csv` and enforces Rules 1.1–1.12, 2.1–2.2, and 3.1–3.3 with explicit `Rule X.Y` citations.
- **5-Step Sequential Approval Workflow (Rule 4):** `Design Lead → Brand Manager → Regulatory → Quality → Print Vendor → READY_TO_PRINT`, with server-side RBAC (`HTTP 403`), self-approval prohibition (`HTTP 403`), required rejection comments (`HTTP 400`), automatic restart on `v2+` uploads, and single active `READY_TO_PRINT` version enforcement.
- **Tamper-Evident Audit Log:** Append-only database triggers (`BEFORE UPDATE` / `BEFORE DELETE`) combined with a SHA-256 hash chain from genesis hash, verifiable live via `GET /api/audit/verify` and the UI verification modal.
- **Interactive Pack Inspector:** High-res Front/Back zoom, clickable red/amber issue bounding-box overlays, side-by-side `Compare vs Previous Version` diffing, turnaround timings, and CSV report export.

---

## Local Setup

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env and set GEMINI_API_KEY=<your-key> for live unseen uploads
```

Run the batch checker to regenerate `output/check_results.csv` and `backend/data/seed_checks.json`:

```bash
# Uses live Gemini Vision if GEMINI_API_KEY is set, otherwise uses cached Layer 1 transcriptions
# while still running live Layer 2 (OpenCV/Pillow) and Layer 3 (Rules Engine):
python scripts/run_batch_check.py
```

Start the FastAPI server:

```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Run backend end-to-end verification tests:

```bash
python scripts/test_backend.py
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
cp .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:8000

npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Pre-Seeded Demo State

On first boot, PackGuard seeds:
- **6 Role Accounts** (accessible via the top-bar Role Switcher): Ananya (Designer), Rohan (Design Lead), Meera (Brand Manager), Dr. Vikram (Regulatory), Karan (Quality), Suresh (Print Vendor).
- **Artworks `A01`–`A12` + `A02_v2`**:
  - `A01 v1`: Fully approved through all 5 steps (`READY_TO_PRINT`) with historical timestamps and turnaround durations.
  - `A02 v1` → `A02 v2`: `v1` rejected by Brand Manager for MRP mismatch (Rs 499 vs Rs 449); `v2` uploaded with fix, approved by Design Lead, waiting on Brand Manager.
  - `A08 v1`: Waiting on Regulatory (Step 3).
  - `A12 v1`: Waiting on Quality (Step 4).
  - Use the Reset Demo button in the navbar (or `POST /api/demo/reset`) anytime to restore the clean initial state.

---

## Deployment

### Backend on Render (No Docker)
- **Root Directory:** `backend` (or run from repo root with `PYTHONPATH=backend`)
- **Build Command:** `pip install -r backend/requirements.txt`
- **Start Command:** `cd backend && uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:**
  - `GEMINI_API_KEY`: Your Gemini API key
  - `DATABASE_URL`: Render PostgreSQL connection string
  - `CORS_ORIGINS`: Your Vercel frontend URL (e.g. `https://packguard.vercel.app`)

### Frontend on Vercel
- **Root Directory:** `frontend`
- **Framework Preset:** Next.js
- **Environment Variables:**
  - `NEXT_PUBLIC_API_URL`: Your Render backend URL (e.g. `https://packguard-api.onrender.com`)

---

## Project Structure

```text
├── brief.md
├── BUILD_LOG.md
├── README.md
├── data/
│   ├── rules.md
│   ├── product_master.csv
│   └── artworks/                  # A01..A12 + A02_v2 PNGs
├── output/
│   └── check_results.csv          # Required batch output (artwork,error_type,detail)
├── backend/
│   ├── main.py                    # FastAPI routes, CORS, static mounts
│   ├── database.py                # SQLAlchemy + immutability triggers
│   ├── models.py                  # ORM models
│   ├── audit.py                   # SHA-256 hash chain + verification
│   ├── seed.py                    # Idempotent demo seeder
│   ├── checker/                   # 3-layer hybrid checker pipeline
│   ├── data/                      # seed_extractions.json & seed_checks.json
│   └── scripts/                   # run_batch_check.py & test_backend.py
└── frontend/
    └── src/
        ├── app/                   # Dashboard (/) & Inspector (/artworks/[id])
        ├── components/            # Modular UI components
        └── lib/                   # API client, types, formatting helpers
```
