"""End-to-end verification tests for PackGuard backend."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

import main
from database import DEFAULT_DB_PATH, SessionLocal
from models import Artwork, ArtworkVersion, User


def run_tests() -> None:
    with TestClient(main.app) as client:
        # Reset first for clean run
        assert client.post("/api/demo/reset").status_code == 200

        # 1. Bootstrap & initial seeded state
        r = client.get("/api/bootstrap")
        assert r.status_code == 200, r.text
        data = r.json()
        users = {u["role"]: u for u in data["users"]}
        assert len(data["artworks"]) == 12
        assert data["audit_status"]["valid"] is True
        assert data["audit_summary"]["valid"] is True
        assert "stats" in data and "users" in data and "artworks" in data and "audit_summary" in data

        # Verify Cache-Control header on artwork images
        img_resp = client.get("/static/artworks/A01_Red_Vine_Face_Serum.png")
        assert img_resp.status_code == 200
        assert "max-age=3600" in img_resp.headers.get("cache-control", ""), img_resp.headers
        print("[PASS] 1b. Static artwork Cache-Control header verified (public, max-age=3600)")

        a01 = next(a for a in data["artworks"] if a["code"] == "A01")
        a02 = next(a for a in data["artworks"] if a["code"] == "A02")
        a03 = next(a for a in data["artworks"] if a["code"] == "A03")
        a05 = next(a for a in data["artworks"] if a["code"] == "A05")
        assert a01["workflow_status"] == "READY_TO_PRINT"
        assert a02["latest_version_number"] == 2
        assert a02["workflow_status"] == "PENDING_BRAND_MANAGER"
        print("[PASS] 1. Bootstrap & seeded state verified (12 artworks, valid genesis hash chain)")

        # 2. SQLite append-only immutability triggers
        conn = sqlite3.connect(str(DEFAULT_DB_PATH))
        try:
            conn.execute("UPDATE audit_logs SET comment='TAMPERED' WHERE seq=1")
            raise AssertionError("UPDATE trigger did not block!")
        except sqlite3.IntegrityError as exc:
            assert "immutable" in str(exc).lower()
            print(f"[PASS] 2a. SQLite BEFORE UPDATE trigger blocked raw SQL tamper: {exc}")
        try:
            conn.execute("DELETE FROM audit_logs WHERE seq=1")
            raise AssertionError("DELETE trigger did not block!")
        except sqlite3.IntegrityError as exc:
            assert "immutable" in str(exc).lower()
            print(f"[PASS] 2b. SQLite BEFORE DELETE trigger blocked raw SQL delete: {exc}")
        conn.close()

        # 3. Role gating (403)
        r_wrong = client.post(
            f"/api/versions/{a02['active_version_id']}/approve",
            json={"comment": "wrong role"},
            headers={"X-User-Id": str(users["DESIGNER"]["id"])},
        )
        assert r_wrong.status_code == 403
        print(f"[PASS] 3. Role gate blocked DESIGNER on Step 2 (403): {r_wrong.json()['detail']}")

        # 4. Empty comment rejection (400)
        r_empty = client.post(
            f"/api/versions/{a02['active_version_id']}/reject",
            json={"comment": "   "},
            headers={"X-User-Id": str(users["BRAND_MANAGER"]["id"])},
        )
        assert r_empty.status_code == 400
        print(f"[PASS] 4. Empty comment rejection blocked (400): {r_empty.json()['detail']}")

        # 5. Self-approval guard (403)
        db = SessionLocal()
        a03_row = db.query(Artwork).filter_by(code="A03").first()
        lead = db.query(User).filter_by(role="DESIGN_LEAD").first()
        tv = ArtworkVersion(
            artwork_id=a03_row.id,
            version_number=2,
            filename="temp_v2.png",
            image_url="/static/artworks/A03_10pct_Niacinamide_Face_Serum.png",
            uploaded_by=lead.id,
            auto_check_status="AUTO_PASS",
            check_findings=[],
            legibility_metrics={},
            extracted_data={},
            workflow_status="PENDING_DESIGN_LEAD",
            current_step=1,
        )
        db.add(tv)
        db.commit()
        tv_id = tv.id
        db.close()

        r_self = client.post(
            f"/api/versions/{tv_id}/approve",
            json={"comment": "Approving my own upload"},
            headers={"X-User-Id": str(users["DESIGN_LEAD"]["id"])},
        )
        assert r_self.status_code == 403
        assert "Uploader cannot approve their own artwork version" in r_self.json()["detail"]
        print(f"[PASS] 5. Self-approval blocked (403): {r_self.json()['detail']}")

        # 6. Missing GEMINI_API_KEY on unseen upload returns clear 503
        png_bytes = (BACKEND_DIR.parent / "data" / "artworks" / "A01_Red_Vine_Face_Serum.png").read_bytes()
        r_up = client.post(
            "/api/artworks/upload",
            files={"file": ("unseen_test.png", png_bytes, "image/png")},
            headers={"X-User-Id": str(users["DESIGNER"]["id"])},
        )
        assert r_up.status_code == 503
        print(f"[PASS] 6. Unseen upload without GEMINI_API_KEY cleanly reports 503: {r_up.json()['detail'][:72]}...")

        # 7. Reject with comment -> CHANGES_REQUESTED
        r_rej = client.post(
            f"/api/versions/{a05['active_version_id']}/reject",
            json={"comment": "Missing Ascorbyl Glucoside per master CSV"},
            headers={"X-User-Id": str(users["DESIGN_LEAD"]["id"])},
        )
        assert r_rej.status_code == 200
        assert r_rej.json()["workflow_status"] == "CHANGES_REQUESTED"
        print("[PASS] 7. Rejection with comment transitioned A05 v1 -> CHANGES_REQUESTED")

        # 8. Complete A02 v2 approvals -> READY_TO_PRINT
        for role in ["BRAND_MANAGER", "REGULATORY", "QUALITY", "PRINT_VENDOR"]:
            rr = client.post(
                f"/api/versions/{a02['active_version_id']}/approve",
                json={"comment": f"Approved by {role}"},
                headers={"X-User-Id": str(users[role]["id"])},
            )
            assert rr.status_code == 200, (role, rr.text)
        assert rr.json()["workflow_status"] == "READY_TO_PRINT"
        print("[PASS] 8. Sequential approvals pushed A02 v2 -> READY_TO_PRINT")

        # 9. Single active READY_TO_PRINT invariant (A01 v1 -> SUPERSEDED, v2 -> READY_TO_PRINT)
        db = SessionLocal()
        a01_row = db.query(Artwork).filter_by(code="A01").first()
        designer = db.query(User).filter_by(role="DESIGNER").first()
        v2 = ArtworkVersion(
            artwork_id=a01_row.id,
            version_number=2,
            filename="a01_v2.png",
            image_url="/static/artworks/A01_Red_Vine_Face_Serum.png",
            uploaded_by=designer.id,
            auto_check_status="AUTO_PASS",
            check_findings=[],
            legibility_metrics={},
            extracted_data={},
            workflow_status="PENDING_DESIGN_LEAD",
            current_step=1,
        )
        db.add(v2)
        db.commit()
        v2_id = v2.id
        db.close()

        for role in ["DESIGN_LEAD", "BRAND_MANAGER", "REGULATORY", "QUALITY", "PRINT_VENDOR"]:
            rr = client.post(
                f"/api/versions/{v2_id}/approve",
                json={"comment": f"v2 approved by {role}"},
                headers={"X-User-Id": str(users[role]["id"])},
            )
            assert rr.status_code == 200, rr.text
        a01_det = client.get(f"/api/artworks/{a01['id']}").json()
        statuses = {v["version_number"]: v["workflow_status"] for v in a01_det["versions"]}
        assert statuses == {1: "SUPERSEDED", 2: "READY_TO_PRINT"}, statuses
        print(f"[PASS] 9. Single READY_TO_PRINT invariant enforced: {statuses}")

        # 10. CSV exports
        csv_batch = client.get("/api/export/batch-csv")
        assert csv_batch.status_code == 200 and "artwork,error_type,detail" in csv_batch.text
        print("[PASS] 10. Batch CSV export endpoint verified")

        # 11. Audit chain verification
        av = client.get("/api/audit/verify").json()
        assert av["valid"] is True, av
        print(f"[PASS] 11. Audit hash chain valid ({av['total_entries']} entries, head={av['latest_hash'][:16]}...)")

        # 12. Extractor & legibility hardening unit tests
        from PIL import Image
        from checker.extractor import (
            BoundingBoxes,
            ExtractionResult,
            _build_declaration_crop,
            _call_with_retry,
            _sanitize_bboxes,
        )
        from checker.legibility import measure_legibility

        sample_png = BACKEND_DIR.parent / "data" / "artworks" / "A11_Red_Vine_Face_Serum.png"
        with Image.open(sample_png) as im:
            crop = _build_declaration_crop(im.convert("RGB"))
            assert crop.size[0] > 1000 and crop.size[1] > 600, crop.size
        print(f"[PASS] 12a. 2x upscaled declaration crop generated cleanly: {crop.size}")

        attempts = {"n": 0}
        def _flaky():
            attempts["n"] += 1
            if attempts["n"] == 1:
                raise RuntimeError("503 Service Unavailable")
            return "ok"
        assert _call_with_retry(_flaky, retries=1, backoff_seconds=0.05) == "ok"
        assert attempts["n"] == 2
        print("[PASS] 12b. Transient Gemini error retried once with backoff")

        dirty = ExtractionResult(
            bboxes=BoundingBoxes(mrp_line=[-5, 500, 1200, 999], net_qty_line=[400, 400, 300, 200])
        )
        sanitized = _sanitize_bboxes(dirty)
        assert sanitized.bboxes.mrp_line == [0, 500, 1000, 999]
        assert sanitized.bboxes.net_qty_line is None
        print("[PASS] 12c. Bbox sanitization clamped out-of-range coordinates safely")

        # Degenerate missing image should not crash legibility
        fallback = measure_legibility(BACKEND_DIR / "does_not_exist.png", {}, has_mrp=True, has_net_qty=True)
        assert fallback.method == "image_load_fallback"
        print("[PASS] 12d. Legibility checker gracefully handles unusual/unreadable layouts")

        # CORS preflight check allowing X-User-Id
        preflight = client.options(
            "/api/versions/1/approve",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-User-Id,Content-Type",
            },
        )
        assert preflight.status_code == 200
        allow_hdrs = preflight.headers.get("access-control-allow-headers", "").lower()
        assert "x-user-id" in allow_hdrs or "*" in allow_hdrs, allow_hdrs
        print(f"[PASS] 12e. CORS preflight allows X-User-Id ({preflight.headers.get('access-control-allow-headers')})")

        # 13. Reset back to clean demo state
        assert client.post("/api/demo/reset").status_code == 200
        print("[PASS] 13. /api/demo/reset restored clean seeded demo state!")


if __name__ == "__main__":
    run_tests()
