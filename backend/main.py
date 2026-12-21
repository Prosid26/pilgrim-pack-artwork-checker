"""PackGuard FastAPI backend.

Provides:
- /api/bootstrap: single fast initial payload for dashboard
- /api/users, /api/products
- /api/artworks, /api/artworks/{id}, /api/artworks/upload
- /api/versions/{version_id}/approve, /api/versions/{version_id}/reject
- /api/audit, /api/audit/verify
- /api/export/batch-csv, /api/artworks/{id}/export-csv
- /api/demo/reset
- Static serving for /static/artworks and /static/uploads
"""

from __future__ import annotations

import csv
import io
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session, joinedload

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
load_dotenv(BACKEND_DIR / ".env")

from audit import append_audit_event, verify_audit_chain
from checker.extractor import MissingAPIKeyError
from checker.pipeline import run_artwork_check
from checker.rules_engine import DEFAULT_MASTER_CSV, load_product_master
from database import Base, SessionLocal, engine, get_db, install_audit_immutability_triggers
from models import Artwork, ArtworkVersion, AuditLog, ReviewAction, User
from schemas import (
    ArtworkDetailOut,
    ArtworkSummaryOut,
    ArtworkVersionOut,
    AuditLogOut,
    AuditVerifyOut,
    ProductMasterOut,
    ReviewActionOut,
    ReviewDecisionIn,
    UserOut,
)
from seed import STEP_BY_NUM, STEP_BY_STATUS, seed_database

ARTWORKS_STATIC_DIR = REPO_ROOT / "data" / "artworks"
UPLOADS_DIR = BACKEND_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

ROLE_LABELS = {
    "DESIGNER": "Designer (Upload)",
    "DESIGN_LEAD": "Step 1 · Design Lead",
    "BRAND_MANAGER": "Step 2 · Brand Manager",
    "REGULATORY": "Step 3 · Regulatory",
    "QUALITY": "Step 4 · Quality",
    "PRINT_VENDOR": "Step 5 · Print Vendor",
}

app = FastAPI(title="PackGuard API", version="1.0.0")

cors_origins_env = os.getenv("ALLOWED_ORIGINS") or os.getenv("CORS_ORIGINS") or ""
default_local_origins = ["http://localhost:3000", "http://127.0.0.1:3000"]
parsed_origins = [o.strip() for o in cors_origins_env.split(",") if o.strip()]
allowed_origins = list(dict.fromkeys([*default_local_origins, *parsed_origins]))

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*", "X-User-Id", "Content-Type"],
    expose_headers=["Content-Disposition"],
)


class CachedStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=3600"
        return response


app.mount("/static/artworks", CachedStaticFiles(directory=str(ARTWORKS_STATIC_DIR)), name="artworks")
app.mount("/static/uploads", CachedStaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


@app.on_event("startup")
def on_startup() -> None:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    install_audit_immutability_triggers()
    db = SessionLocal()
    try:
        seed_database(db, force_reset=False)
    finally:
        db.close()


def _iso(dt: Optional[datetime]) -> str:
    if dt is None:
        return datetime.now(timezone.utc).isoformat()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _waiting_seconds(version: ArtworkVersion) -> int:
    if version.workflow_status in ("READY_TO_PRINT", "SUPERSEDED"):
        return 0
    started = version.current_step_started_at or version.created_at
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return max(0, int((datetime.now(timezone.utc) - started).total_seconds()))


def _waiting_role(version: ArtworkVersion) -> Optional[str]:
    if version.workflow_status in STEP_BY_STATUS:
        return STEP_BY_STATUS[version.workflow_status][1]
    if version.workflow_status == "CHANGES_REQUESTED":
        return "DESIGNER"
    return None


def _completed_steps(version: ArtworkVersion) -> int:
    if version.workflow_status == "READY_TO_PRINT":
        return 5
    if version.workflow_status == "CHANGES_REQUESTED":
        return 0
    if version.current_step > 1:
        return min(5, version.current_step - 1)
    return 0


def _get_current_user(
    db: Session = Depends(get_db),
    x_user_id: Optional[str] = Header(default=None, alias="X-User-Id"),
) -> User:
    if not x_user_id:
        raise HTTPException(
            status_code=401,
            detail="Missing X-User-Id header. Select an active user in the Role Switcher.",
        )
    try:
        uid = int(x_user_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid X-User-Id header value.") from exc
    user = db.query(User).filter(User.id == uid).first()
    if not user:
        raise HTTPException(status_code=401, detail=f"User {uid} not found.")
    return user


def _serialize_user(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        step_label=ROLE_LABELS.get(user.role, user.role),
    )


def _serialize_review(r: ReviewAction) -> ReviewActionOut:
    return ReviewActionOut(
        id=r.id,
        version_id=r.version_id,
        step_number=r.step_number,
        step_role=r.step_role,
        reviewer_id=r.reviewer_id,
        reviewer_name=r.reviewer.name if r.reviewer else f"User #{r.reviewer_id}",
        decision=r.decision,
        comment=r.comment,
        step_started_at=_iso(r.step_started_at),
        decided_at=_iso(r.decided_at),
        duration_seconds=r.duration_seconds,
    )


def _serialize_version(v: ArtworkVersion) -> ArtworkVersionOut:
    return ArtworkVersionOut(
        id=v.id,
        artwork_id=v.artwork_id,
        version_number=v.version_number,
        filename=v.filename,
        image_url=v.image_url,
        uploaded_by=v.uploaded_by,
        uploader_name=v.uploader.name if v.uploader else f"User #{v.uploaded_by}",
        uploader_role=v.uploader.role if v.uploader else "UNKNOWN",
        auto_check_status=v.auto_check_status,
        extraction_source=v.extraction_source,
        matched_product_code=v.matched_product_code,
        sku_match_confidence=v.sku_match_confidence,
        check_findings=v.check_findings or [],
        legibility_metrics=v.legibility_metrics or {},
        extracted_data=v.extracted_data or {},
        workflow_status=v.workflow_status,
        current_step=v.current_step,
        waiting_on_role=_waiting_role(v),
        waiting_seconds=_waiting_seconds(v),
        created_at=_iso(v.created_at),
        current_step_started_at=_iso(v.current_step_started_at),
        reviews=[_serialize_review(r) for r in v.reviews],
    )


def _serialize_summary(artwork: Artwork) -> ArtworkSummaryOut:
    versions = sorted(artwork.versions, key=lambda v: v.version_number)
    latest = versions[-1]
    ready_versions = [v for v in versions if v.workflow_status == "READY_TO_PRINT"]
    ready_num = ready_versions[-1].version_number if ready_versions else None
    findings = latest.check_findings or []
    return ArtworkSummaryOut(
        id=artwork.id,
        code=artwork.code,
        product_code=artwork.product_code,
        product_name=artwork.product_name,
        latest_version_number=latest.version_number,
        active_version_id=latest.id,
        ready_version_number=ready_num,
        thumbnail_url=latest.image_url,
        auto_check_status=latest.auto_check_status,
        issue_count=len(findings),
        critical_count=sum(1 for f in findings if f.get("severity") == "CRITICAL"),
        finding_error_types=[str(f.get("error_type", "")) for f in findings if f.get("error_type")],
        finding_rule_ids=[str(f.get("rule_id", "")) for f in findings if f.get("rule_id")],
        workflow_status=latest.workflow_status,
        current_step=latest.current_step,
        waiting_on_role=_waiting_role(latest),
        waiting_seconds=_waiting_seconds(latest),
        version_count=len(versions),
        completed_steps=_completed_steps(latest),
        updated_at=_iso(latest.current_step_started_at or latest.created_at),
    )


def _compute_stats(artworks: List[Artwork], db: Session) -> Dict:
    total = len(artworks)
    ready = 0
    failed = 0
    changes_req = 0
    for a in artworks:
        if not a.versions:
            continue
        latest = sorted(a.versions, key=lambda v: v.version_number)[-1]
        if any(v.workflow_status == "READY_TO_PRINT" for v in a.versions):
            ready += 1
        if latest.auto_check_status == "AUTO_FAIL":
            failed += 1
        if latest.workflow_status == "CHANGES_REQUESTED":
            changes_req += 1

    durations = [r.duration_seconds for r in db.query(ReviewAction).all() if r.duration_seconds > 0]
    avg_turnaround = int(sum(durations) / len(durations)) if durations else 0
    return {
        "total_artworks": total,
        "ready_to_print": ready,
        "failed_checks": failed,
        "changes_requested": changes_req,
        "avg_turnaround_seconds": avg_turnaround,
        "gemini_configured": bool(
            os.getenv("GEMINI_API_KEY", "").strip()
            and os.getenv("GEMINI_API_KEY", "").strip() != "your_gemini_api_key_here"
        ),
    }


def _next_artwork_code(db: Session) -> str:
    codes = [a.code for a in db.query(Artwork.code).all()]
    max_num = 0
    for c in codes:
        m = re.match(r"^A(\d+)$", c.upper())
        if m:
            max_num = max(max_num, int(m.group(1)))
    return f"A{max_num + 1:02d}"


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "PackGuard API"}


@app.get("/api/bootstrap")
def bootstrap(db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    artworks = (
        db.query(Artwork)
        .options(joinedload(Artwork.versions).joinedload(ArtworkVersion.reviews))
        .order_by(Artwork.id.asc())
        .all()
    )
    audit_status = verify_audit_chain(db)
    products = [
        ProductMasterOut(
            product_code=p.product_code,
            product_name=p.product_name,
            variant=p.variant,
            net_quantity=p.net_quantity,
            mrp_inr=p.mrp_inr,
            ingredients_in_order=p.ingredients_in_order,
            approved_claims=p.approved_claims,
        ).model_dump()
        for p in load_product_master(DEFAULT_MASTER_CSV)
    ]
    return {
        "users": [_serialize_user(u).model_dump() for u in users],
        "artworks": [_serialize_summary(a).model_dump() for a in artworks if a.versions],
        "stats": _compute_stats(artworks, db),
        "audit_status": audit_status,
        "audit_summary": audit_status,
        "products": products,
    }


@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    artworks = db.query(Artwork).options(joinedload(Artwork.versions)).all()
    return _compute_stats(artworks, db)


@app.get("/api/users", response_model=List[UserOut])
def list_users(db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    return [_serialize_user(u) for u in users]


@app.get("/api/products", response_model=List[ProductMasterOut])
def list_products():
    return [
        ProductMasterOut(
            product_code=p.product_code,
            product_name=p.product_name,
            variant=p.variant,
            net_quantity=p.net_quantity,
            mrp_inr=p.mrp_inr,
            ingredients_in_order=p.ingredients_in_order,
            approved_claims=p.approved_claims,
        )
        for p in load_product_master(DEFAULT_MASTER_CSV)
    ]


@app.get("/api/artworks", response_model=List[ArtworkSummaryOut])
def list_artworks(db: Session = Depends(get_db)):
    artworks = (
        db.query(Artwork)
        .options(joinedload(Artwork.versions))
        .order_by(Artwork.id.asc())
        .all()
    )
    return [_serialize_summary(a) for a in artworks if a.versions]


@app.get("/api/artworks/{artwork_id}", response_model=ArtworkDetailOut)
def get_artwork(artwork_id: int, db: Session = Depends(get_db)):
    artwork = (
        db.query(Artwork)
        .options(
            joinedload(Artwork.versions).joinedload(ArtworkVersion.uploader),
            joinedload(Artwork.versions)
            .joinedload(ArtworkVersion.reviews)
            .joinedload(ReviewAction.reviewer),
        )
        .filter(Artwork.id == artwork_id)
        .first()
    )
    if not artwork:
        raise HTTPException(status_code=404, detail="Artwork not found.")

    version_num_map = {v.id: v.version_number for v in artwork.versions}
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.artwork_id == artwork.id)
        .order_by(AuditLog.seq.asc())
        .all()
    )
    return ArtworkDetailOut(
        id=artwork.id,
        code=artwork.code,
        product_code=artwork.product_code,
        product_name=artwork.product_name,
        created_at=_iso(artwork.created_at),
        versions=[_serialize_version(v) for v in sorted(artwork.versions, key=lambda x: x.version_number)],
        audit_logs=[
            AuditLogOut(
                id=l.id,
                seq=l.seq,
                artwork_id=l.artwork_id,
                version_id=l.version_id,
                version_number=version_num_map.get(l.version_id),
                actor_id=l.actor_id,
                actor_name=l.actor_name,
                actor_role=l.actor_role,
                action=l.action,
                comment=l.comment or "",
                duration_seconds=l.duration_seconds,
                timestamp_iso=l.timestamp_iso,
                prev_hash=l.prev_hash,
                entry_hash=l.entry_hash,
            )
            for l in logs
        ],
    )


@app.post("/api/artworks/upload")
async def upload_artwork(
    file: UploadFile = File(...),
    artwork_id: Optional[int] = Form(default=None),
    product_code: Optional[str] = Form(default=None),
    notes: Optional[str] = Form(default=""),
    current_user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role not in ("DESIGNER", "DESIGN_LEAD"):
        raise HTTPException(
            status_code=403,
            detail="Only DESIGNER or DESIGN_LEAD users can upload new artwork versions (Rule 4).",
        )

    suffix = Path(file.filename or "artwork.png").suffix.lower() or ".png"
    if suffix not in (".png", ".jpg", ".jpeg", ".webp"):
        raise HTTPException(
            status_code=400, detail="Unsupported file format. Please upload PNG, JPG, or WEBP."
        )

    safe_name = re.sub(r"[^A-Za-z0-9_.\-]", "_", file.filename or "artwork.png")
    stored_name = f"{uuid.uuid4().hex[:8]}_{safe_name}"
    dest_path = UPLOADS_DIR / stored_name
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    dest_path.write_bytes(content)

    override_code = product_code.strip() if product_code and product_code.strip() else None

    # Check if uploading one of the known seed artwork PNGs? NO — always run live pipeline
    # unless GEMINI_API_KEY is missing, in which case return clear 503 with instructions!
    try:
        report = run_artwork_check(dest_path, product_code_override=override_code)
    except MissingAPIKeyError as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        dest_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=500, detail=f"Automated checker failed: {exc}"
        ) from exc

    now = datetime.now(timezone.utc)
    if artwork_id is not None:
        artwork = db.query(Artwork).filter(Artwork.id == artwork_id).first()
        if not artwork:
            raise HTTPException(status_code=404, detail="Target artwork group not found.")
        max_ver = max((v.version_number for v in artwork.versions), default=0)
        version_number = max_ver + 1
    else:
        code = _next_artwork_code(db)
        detected_name = (
            report.get("matched_product_name")
            or report["extracted"].get("product_name")
            or Path(safe_name).stem
        )
        artwork = Artwork(
            code=code,
            product_code=report.get("matched_product_code") or override_code,
            product_name=detected_name,
            created_at=now,
        )
        db.add(artwork)
        db.flush()
        version_number = 1

    # Always reset approval workflow to Step 1 (PENDING_DESIGN_LEAD) on new version upload
    # Automated checks NEVER mark an artwork READY_TO_PRINT.
    version = ArtworkVersion(
        artwork_id=artwork.id,
        version_number=version_number,
        filename=file.filename or stored_name,
        image_url=f"/static/uploads/{stored_name}",
        uploaded_by=current_user.id,
        auto_check_status=report["status"],
        extraction_source=report.get("extraction_source", "gemini_vision"),
        matched_product_code=report.get("matched_product_code"),
        sku_match_confidence=report.get("sku_match_confidence"),
        check_findings=report["findings"],
        legibility_metrics=report["legibility"],
        extracted_data=report["extracted"],
        workflow_status="PENDING_DESIGN_LEAD",
        current_step=1,
        created_at=now,
        current_step_started_at=now,
    )
    db.add(version)
    db.flush()

    upload_comment = (
        f"Uploaded {artwork.code} v{version_number} ({file.filename})."
        + (f" Note: {notes.strip()}" if notes and notes.strip() else "")
    )
    if version_number > 1:
        upload_comment += " Approval workflow restarted at Step 1 (Design Lead)."

    append_audit_event(
        db,
        artwork_id=artwork.id,
        version_id=version.id,
        actor=current_user,
        action="UPLOADED",
        comment=upload_comment,
        timestamp=now,
    )
    issue_count = len(report["findings"])
    append_audit_event(
        db,
        artwork_id=artwork.id,
        version_id=version.id,
        actor=None,
        actor_name="PackGuard Checker",
        actor_role="SYSTEM",
        action="AUTO_CHECK_COMPLETED",
        comment=(
            "Automated check passed (0 issues). Awaiting human approvals."
            if issue_count == 0
            else f"Automated check flagged {issue_count} issue(s): "
            + ", ".join(f["error_type"] for f in report["findings"])
        ),
        timestamp=datetime.now(timezone.utc),
    )

    db.commit()
    db.refresh(version)
    return {
        "artwork_id": artwork.id,
        "artwork_code": artwork.code,
        "version_id": version.id,
        "version_number": version.version_number,
        "auto_check_status": version.auto_check_status,
        "issue_count": issue_count,
        "workflow_status": version.workflow_status,
    }


def _validate_review_guard(version: ArtworkVersion, current_user: User, is_approval: bool):
    if version.workflow_status not in STEP_BY_STATUS:
        raise HTTPException(
            status_code=409,
            detail=f"Version v{version.version_number} is currently '{version.workflow_status}' and cannot be reviewed.",
        )

    step_num, required_role, step_label = STEP_BY_STATUS[version.workflow_status]

    # Server-side self-approval guard (Rule 4)
    if is_approval and current_user.id == version.uploaded_by:
        raise HTTPException(
            status_code=403,
            detail="Uploader cannot approve their own artwork version (Rule 4)",
        )

    # Strict role & sequential step gating (Rule 4)
    if current_user.role != required_role:
        raise HTTPException(
            status_code=403,
            detail=(
                f"Step {step_num} requires role {required_role} ({step_label}). "
                f"Current user '{current_user.name}' has role {current_user.role} (Rule 4)."
            ),
        )
    return step_num, required_role, step_label


@app.post("/api/versions/{version_id}/approve")
def approve_version(
    version_id: int,
    payload: ReviewDecisionIn,
    current_user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    version = db.query(ArtworkVersion).filter(ArtworkVersion.id == version_id).first()
    if not version:
        raise HTTPException(status_code=404, detail="Artwork version not found.")

    step_num, required_role, step_label = _validate_review_guard(
        version, current_user, is_approval=True
    )

    now = datetime.now(timezone.utc)
    started_at = version.current_step_started_at or version.created_at
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    duration_sec = max(1, int((now - started_at).total_seconds()))
    comment = (payload.comment or "").strip()

    db.add(
        ReviewAction(
            version_id=version.id,
            step_number=step_num,
            step_role=required_role,
            reviewer_id=current_user.id,
            decision="APPROVED",
            comment=comment,
            step_started_at=started_at,
            decided_at=now,
            duration_seconds=duration_sec,
        )
    )

    append_audit_event(
        db,
        artwork_id=version.artwork_id,
        version_id=version.id,
        actor=current_user,
        action="APPROVED",
        comment=f"Step {step_num} ({step_label}) approved" + (f": {comment}" if comment else "."),
        duration_seconds=duration_sec,
        timestamp=now,
    )

    if step_num == 5:
        # Atomically supersede any previous READY_TO_PRINT version of the same artwork
        prev_ready = (
            db.query(ArtworkVersion)
            .filter(
                ArtworkVersion.artwork_id == version.artwork_id,
                ArtworkVersion.id != version.id,
                ArtworkVersion.workflow_status == "READY_TO_PRINT",
            )
            .all()
        )
        for old_v in prev_ready:
            old_v.workflow_status = "SUPERSEDED"
            append_audit_event(
                db,
                artwork_id=version.artwork_id,
                version_id=old_v.id,
                actor=current_user,
                action="SUPERSEDED",
                comment=f"Superseded by v{version.version_number} marked READY_TO_PRINT (Rule 4).",
                timestamp=now,
            )

        version.workflow_status = "READY_TO_PRINT"
        version.current_step = 6
        version.current_step_started_at = now
        append_audit_event(
            db,
            artwork_id=version.artwork_id,
            version_id=version.id,
            actor=current_user,
            action="MARKED_READY_TO_PRINT",
            comment="All 5 sequential human approvals completed. Artwork marked READY_TO_PRINT.",
            timestamp=now,
        )
    else:
        _, next_status, _ = STEP_BY_NUM[step_num + 1]
        version.workflow_status = next_status
        version.current_step = step_num + 1
        version.current_step_started_at = now

    db.commit()
    return {
        "version_id": version.id,
        "workflow_status": version.workflow_status,
        "current_step": version.current_step,
        "duration_seconds": duration_sec,
    }


@app.post("/api/versions/{version_id}/reject")
def reject_version(
    version_id: int,
    payload: ReviewDecisionIn,
    current_user: User = Depends(_get_current_user),
    db: Session = Depends(get_db),
):
    version = db.query(ArtworkVersion).filter(ArtworkVersion.id == version_id).first()
    if not version:
        raise HTTPException(status_code=404, detail="Artwork version not found.")

    step_num, required_role, step_label = _validate_review_guard(
        version, current_user, is_approval=False
    )

    comment = (payload.comment or "").strip()
    if not comment:
        raise HTTPException(
            status_code=400,
            detail="A non-empty comment is required when rejecting an artwork (Rule 4).",
        )

    now = datetime.now(timezone.utc)
    started_at = version.current_step_started_at or version.created_at
    if started_at.tzinfo is None:
        started_at = started_at.replace(tzinfo=timezone.utc)
    duration_sec = max(1, int((now - started_at).total_seconds()))

    db.add(
        ReviewAction(
            version_id=version.id,
            step_number=step_num,
            step_role=required_role,
            reviewer_id=current_user.id,
            decision="REJECTED",
            comment=comment,
            step_started_at=started_at,
            decided_at=now,
            duration_seconds=duration_sec,
        )
    )
    version.workflow_status = "CHANGES_REQUESTED"
    version.current_step = 0
    version.current_step_started_at = now

    append_audit_event(
        db,
        artwork_id=version.artwork_id,
        version_id=version.id,
        actor=current_user,
        action="REJECTED",
        comment=f"Step {step_num} ({step_label}) rejected: {comment}",
        duration_seconds=duration_sec,
        timestamp=now,
    )
    db.commit()
    return {
        "version_id": version.id,
        "workflow_status": version.workflow_status,
        "current_step": version.current_step,
        "duration_seconds": duration_sec,
    }


@app.get("/api/audit/verify", response_model=AuditVerifyOut)
def verify_audit(db: Session = Depends(get_db)):
    return verify_audit_chain(db)


@app.get("/api/audit", response_model=List[AuditLogOut])
def list_audit_logs(
    artwork_id: Optional[int] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if artwork_id is not None:
        q = q.filter(AuditLog.artwork_id == artwork_id)
    rows = q.order_by(AuditLog.seq.desc()).limit(limit).all()
    return [
        AuditLogOut(
            id=l.id,
            seq=l.seq,
            artwork_id=l.artwork_id,
            version_id=l.version_id,
            actor_id=l.actor_id,
            actor_name=l.actor_name,
            actor_role=l.actor_role,
            action=l.action,
            comment=l.comment or "",
            duration_seconds=l.duration_seconds,
            timestamp_iso=l.timestamp_iso,
            prev_hash=l.prev_hash,
            entry_hash=l.entry_hash,
        )
        for l in rows
    ]


@app.get("/api/export/batch-csv")
def export_batch_csv(db: Session = Depends(get_db)):
    artworks = (
        db.query(Artwork)
        .options(joinedload(Artwork.versions))
        .order_by(Artwork.code.asc())
        .all()
    )
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=["artwork", "error_type", "detail"])
    writer.writeheader()
    for a in artworks:
        if not a.versions:
            continue
        latest = sorted(a.versions, key=lambda v: v.version_number)[-1]
        findings = latest.check_findings or []
        if not findings:
            writer.writerow(
                {
                    "artwork": a.code,
                    "error_type": "NONE",
                    "detail": "All mandatory declarations, legibility, and claims checks passed",
                }
            )
        else:
            for f in findings:
                writer.writerow(
                    {
                        "artwork": a.code,
                        "error_type": f.get("error_type", "UNKNOWN"),
                        "detail": f.get("detail", ""),
                    }
                )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="check_results.csv"'},
    )


@app.get("/api/artworks/{artwork_id}/export-csv")
def export_artwork_csv(
    artwork_id: int,
    version_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
):
    artwork = (
        db.query(Artwork)
        .options(joinedload(Artwork.versions))
        .filter(Artwork.id == artwork_id)
        .first()
    )
    if not artwork:
        raise HTTPException(status_code=404, detail="Artwork not found.")
    versions = sorted(artwork.versions, key=lambda v: v.version_number)
    target = versions[-1]
    if version_id is not None:
        matched = [v for v in versions if v.id == version_id]
        if matched:
            target = matched[0]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=["artwork", "error_type", "detail"])
    writer.writeheader()
    label = f"{artwork.code}_v{target.version_number}" if target.version_number > 1 else artwork.code
    findings = target.check_findings or []
    if not findings:
        writer.writerow(
            {
                "artwork": label,
                "error_type": "NONE",
                "detail": "All mandatory declarations, legibility, and claims checks passed",
            }
        )
    else:
        for f in findings:
            writer.writerow(
                {
                    "artwork": label,
                    "error_type": f.get("error_type", "UNKNOWN"),
                    "detail": f.get("detail", ""),
                }
            )
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{label}_check_report.csv"'},
    )


@app.post("/api/demo/reset")
def reset_demo_data(db: Session = Depends(get_db)):
    seed_database(db, force_reset=True)
    return {"status": "ok", "message": "Demo data reset and audit chain re-initialized."}
