"""Idempotent database seeder for PackGuard."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Dict, List

from sqlalchemy.orm import Session

from audit import append_audit_event
from database import Base, drop_audit_immutability_triggers_for_reset, engine, install_audit_immutability_triggers
from models import Artwork, ArtworkVersion, ReviewAction, User

BACKEND_DIR = Path(__file__).resolve().parent
SEED_CHECKS_JSON = BACKEND_DIR / "data" / "seed_checks.json"

WORKFLOW_STEPS = [
    (1, "DESIGN_LEAD", "PENDING_DESIGN_LEAD", "Design Lead"),
    (2, "BRAND_MANAGER", "PENDING_BRAND_MANAGER", "Brand Manager"),
    (3, "REGULATORY", "PENDING_REGULATORY", "Regulatory"),
    (4, "QUALITY", "PENDING_QUALITY", "Quality"),
    (5, "PRINT_VENDOR", "PENDING_PRINT_VENDOR", "Print Vendor"),
]

STEP_BY_STATUS = {status: (num, role, label) for num, role, status, label in WORKFLOW_STEPS}
STEP_BY_NUM = {num: (role, status, label) for num, role, status, label in WORKFLOW_STEPS}

SEED_USERS = [
    {"name": "Ananya (Designer)", "email": "ananya@pilgrim.example", "role": "DESIGNER"},
    {"name": "Rohan (Design Lead)", "email": "rohan@pilgrim.example", "role": "DESIGN_LEAD"},
    {"name": "Meera (Brand Manager)", "email": "meera@pilgrim.example", "role": "BRAND_MANAGER"},
    {"name": "Dr. Vikram (Regulatory)", "email": "vikram@pilgrim.example", "role": "REGULATORY"},
    {"name": "Karan (Quality)", "email": "karan@pilgrim.example", "role": "QUALITY"},
    {"name": "Suresh (Print Vendor)", "email": "suresh@pilgrim.example", "role": "PRINT_VENDOR"},
]


def _load_seed_checks() -> Dict[str, Dict]:
    if not SEED_CHECKS_JSON.exists():
        raise FileNotFoundError(
            f"Missing {SEED_CHECKS_JSON}. Run `python backend/scripts/run_batch_check.py` first."
        )
    return json.loads(SEED_CHECKS_JSON.read_text(encoding="utf-8"))


def _approve_step(
    db: Session,
    artwork: Artwork,
    version: ArtworkVersion,
    reviewer: User,
    step_num: int,
    step_role: str,
    started_at: datetime,
    decided_at: datetime,
    comment: str,
    mark_ready: bool = False,
) -> None:
    duration = max(1, int((decided_at - started_at).total_seconds()))
    db.add(
        ReviewAction(
            version_id=version.id,
            step_number=step_num,
            step_role=step_role,
            reviewer_id=reviewer.id,
            decision="APPROVED",
            comment=comment,
            step_started_at=started_at,
            decided_at=decided_at,
            duration_seconds=duration,
        )
    )
    append_audit_event(
        db,
        artwork_id=artwork.id,
        version_id=version.id,
        actor=reviewer,
        action="APPROVED",
        comment=f"Step {step_num} ({step_role}) approved: {comment}" if comment else f"Step {step_num} ({step_role}) approved.",
        duration_seconds=duration,
        timestamp=decided_at,
    )
    if mark_ready:
        version.workflow_status = "READY_TO_PRINT"
        version.current_step = 6
        version.current_step_started_at = decided_at
        append_audit_event(
            db,
            artwork_id=artwork.id,
            version_id=version.id,
            actor=reviewer,
            action="MARKED_READY_TO_PRINT",
            comment="All 5 sequential human approvals completed. Artwork marked READY_TO_PRINT.",
            duration_seconds=None,
            timestamp=decided_at + timedelta(seconds=1),
        )
    else:
        next_role, next_status, _ = STEP_BY_NUM[step_num + 1]
        version.workflow_status = next_status
        version.current_step = step_num + 1
        version.current_step_started_at = decided_at


def _reject_step(
    db: Session,
    artwork: Artwork,
    version: ArtworkVersion,
    reviewer: User,
    step_num: int,
    step_role: str,
    started_at: datetime,
    decided_at: datetime,
    comment: str,
) -> None:
    duration = max(1, int((decided_at - started_at).total_seconds()))
    db.add(
        ReviewAction(
            version_id=version.id,
            step_number=step_num,
            step_role=step_role,
            reviewer_id=reviewer.id,
            decision="REJECTED",
            comment=comment,
            step_started_at=started_at,
            decided_at=decided_at,
            duration_seconds=duration,
        )
    )
    version.workflow_status = "CHANGES_REQUESTED"
    version.current_step = 0
    version.current_step_started_at = decided_at
    append_audit_event(
        db,
        artwork_id=artwork.id,
        version_id=version.id,
        actor=reviewer,
        action="REJECTED",
        comment=f"Step {step_num} ({step_role}) rejected: {comment}",
        duration_seconds=duration,
        timestamp=decided_at,
    )


def seed_database(db: Session, force_reset: bool = False) -> None:
    if force_reset:
        drop_audit_immutability_triggers_for_reset()
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
        install_audit_immutability_triggers()
    else:
        Base.metadata.create_all(bind=engine)
        install_audit_immutability_triggers()

    if db.query(User).count() > 0:
        return

    users_by_role: Dict[str, User] = {}
    for u in SEED_USERS:
        user = User(**u)
        db.add(user)
        db.flush()
        users_by_role[u["role"]] = user

    designer = users_by_role["DESIGNER"]
    design_lead = users_by_role["DESIGN_LEAD"]
    brand_mgr = users_by_role["BRAND_MANAGER"]
    regulatory = users_by_role["REGULATORY"]
    quality = users_by_role["QUALITY"]
    print_vendor = users_by_role["PRINT_VENDOR"]

    seed_checks = _load_seed_checks()
    now = datetime.now(timezone.utc)

    # Create A01..A12 artworks in order
    base_files = sorted(
        [k for k in seed_checks.keys() if re.match(r"^A\d{2}_(?!v2_)", k)]
    )
    a02_v2_file = "A02_v2_Rosemary_Hair_Growth_Oil.png"

    for idx, filename in enumerate(base_files):
        report = seed_checks[filename]
        code = report["artwork_code"]
        product_name = (
            report.get("matched_product_name")
            or report["extracted"].get("product_name")
            or code
        )
        created_at = now - timedelta(hours=72 - idx * 3)

        artwork = Artwork(
            code=code,
            product_code=report.get("matched_product_code"),
            product_name=product_name,
            created_at=created_at,
        )
        db.add(artwork)
        db.flush()

        v1 = ArtworkVersion(
            artwork_id=artwork.id,
            version_number=1,
            filename=filename,
            image_url=f"/static/artworks/{filename}",
            uploaded_by=designer.id,
            auto_check_status=report["status"],
            extraction_source=report.get("extraction_source", "cached_extraction"),
            matched_product_code=report.get("matched_product_code"),
            sku_match_confidence=report.get("sku_match_confidence"),
            check_findings=report["findings"],
            legibility_metrics=report["legibility"],
            extracted_data=report["extracted"],
            workflow_status="PENDING_DESIGN_LEAD",
            current_step=1,
            created_at=created_at,
            current_step_started_at=created_at,
        )
        db.add(v1)
        db.flush()

        append_audit_event(
            db,
            artwork_id=artwork.id,
            version_id=v1.id,
            actor=designer,
            action="UPLOADED",
            comment=f"Uploaded {code} v1 ({filename}).",
            timestamp=created_at,
        )
        issue_count = len(report["findings"])
        append_audit_event(
            db,
            artwork_id=artwork.id,
            version_id=v1.id,
            actor=None,
            actor_name="PackGuard Checker",
            actor_role="SYSTEM",
            action="AUTO_CHECK_COMPLETED",
            comment=(
                "Automated check passed (0 issues)."
                if issue_count == 0
                else f"Automated check flagged {issue_count} issue(s): "
                + ", ".join(f["error_type"] for f in report["findings"])
            ),
            timestamp=created_at + timedelta(seconds=12),
        )

        # Scenario 1: A01 v1 fully approved across all 5 steps -> READY_TO_PRINT
        if code == "A01":
            t0 = created_at + timedelta(seconds=12)
            t1 = t0 + timedelta(minutes=42)
            t2 = t1 + timedelta(hours=3, minutes=18)
            t3 = t2 + timedelta(hours=5, minutes=10)
            t4 = t3 + timedelta(hours=2, minutes=5)
            t5 = t4 + timedelta(hours=1, minutes=35)
            _approve_step(db, artwork, v1, design_lead, 1, "DESIGN_LEAD", t0, t1, "Layout, typography, and dieline margins look clean.")
            _approve_step(db, artwork, v1, brand_mgr, 2, "BRAND_MANAGER", t1, t2, "MRP Rs 649, claims, and brand palette confirmed.")
            _approve_step(db, artwork, v1, regulatory, 3, "REGULATORY", t2, t3, "All mandatory declarations and Rule 1.1–3.3 checks verified.")
            _approve_step(db, artwork, v1, quality, 4, "QUALITY", t3, t4, "INCI ingredient sequence matches batch formulation sheet.")
            _approve_step(db, artwork, v1, print_vendor, 5, "PRINT_VENDOR", t4, t5, "300 DPI CMYK artwork verified printable. Ready for press.", mark_ready=True)

        # Scenario 2: A02 v1 rejected by Brand Manager, A02 v2 uploaded & waiting on Brand Manager
        elif code == "A02" and a02_v2_file in seed_checks:
            t0 = created_at + timedelta(seconds=12)
            t1 = t0 + timedelta(minutes=28)
            t2 = t1 + timedelta(hours=2, minutes=14)
            _approve_step(db, artwork, v1, design_lead, 1, "DESIGN_LEAD", t0, t1, "Visual hierarchy and font alignment look good.")
            _reject_step(db, artwork, v1, brand_mgr, 2, "BRAND_MANAGER", t1, t2, "MRP shows Rs 499 instead of Rs 449 per product master")

            v2_report = seed_checks[a02_v2_file]
            v2_created = t2 + timedelta(hours=1, minutes=20)
            v2 = ArtworkVersion(
                artwork_id=artwork.id,
                version_number=2,
                filename=a02_v2_file,
                image_url=f"/static/artworks/{a02_v2_file}",
                uploaded_by=designer.id,
                auto_check_status=v2_report["status"],
                extraction_source=v2_report.get("extraction_source", "cached_extraction"),
                matched_product_code=v2_report.get("matched_product_code"),
                sku_match_confidence=v2_report.get("sku_match_confidence"),
                check_findings=v2_report["findings"],
                legibility_metrics=v2_report["legibility"],
                extracted_data=v2_report["extracted"],
                workflow_status="PENDING_DESIGN_LEAD",
                current_step=1,
                created_at=v2_created,
                current_step_started_at=v2_created,
            )
            db.add(v2)
            db.flush()
            append_audit_event(
                db,
                artwork_id=artwork.id,
                version_id=v2.id,
                actor=designer,
                action="UPLOADED",
                comment="Uploaded A02 v2 fixing MRP from Rs 499 to Rs 449.",
                timestamp=v2_created,
            )
            append_audit_event(
                db,
                artwork_id=artwork.id,
                version_id=v2.id,
                actor=None,
                actor_name="PackGuard Checker",
                actor_role="SYSTEM",
                action="AUTO_CHECK_COMPLETED",
                comment="Automated check passed (0 issues). Previous MRP mismatch resolved.",
                timestamp=v2_created + timedelta(seconds=9),
            )
            t2_lead = v2_created + timedelta(minutes=19)
            _approve_step(
                db,
                artwork,
                v2,
                design_lead,
                1,
                "DESIGN_LEAD",
                v2_created + timedelta(seconds=9),
                t2_lead,
                "Verified updated MRP Rs 449.00 on back panel. Routing to Brand Manager.",
            )

        # Scenario 3: A08 clean pack currently waiting on Regulatory (Step 3)
        elif code == "A08":
            t0 = created_at + timedelta(seconds=12)
            t1 = t0 + timedelta(minutes=35)
            t2 = t1 + timedelta(hours=1, minutes=48)
            _approve_step(db, artwork, v1, design_lead, 1, "DESIGN_LEAD", t0, t1, "Clean layout and kerning verified.")
            _approve_step(db, artwork, v1, brand_mgr, 2, "BRAND_MANAGER", t1, t2, "Claims and pricing match launch brief.")

        # Scenario 4: A12 clean pack currently waiting on Quality (Step 4)
        elif code == "A12":
            t0 = created_at + timedelta(seconds=12)
            t1 = t0 + timedelta(minutes=24)
            t2 = t1 + timedelta(hours=1, minutes=12)
            t3 = t2 + timedelta(hours=2, minutes=5)
            _approve_step(db, artwork, v1, design_lead, 1, "DESIGN_LEAD", t0, t1, "Artwork passes design QA.")
            _approve_step(db, artwork, v1, brand_mgr, 2, "BRAND_MANAGER", t1, t2, "Approved for Kakadu Plum Vitamin C campaign.")
            _approve_step(db, artwork, v1, regulatory, 3, "REGULATORY", t2, t3, "Ingredient list and declarations compliant.")

    db.commit()
