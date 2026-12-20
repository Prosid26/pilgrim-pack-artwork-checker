"""Automated Headless Chromium E2E Verification for PackGuard (Playwright).

Runs directly against http://127.0.0.1:3000 (Next.js) and http://127.0.0.1:8000 (FastAPI)
using Playwright's bundled headless Chromium — no Chrome remote debugging required.
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from playwright.sync_api import sync_playwright

from audit import append_audit_event
from database import SessionLocal
from models import Artwork, ArtworkVersion, User

FRONTEND_URL = "http://127.0.0.1:3000"
BACKEND_URL = "http://127.0.0.1:8000"


_LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def _post_json(path: str, payload: dict | None = None, headers: dict | None = None):
    data = json.dumps(payload or {}).encode("utf-8")
    req = urllib.request.Request(
        f"{BACKEND_URL}{path}",
        data=data,
        headers={"Content-Type": "application/json", **(headers or {})},
        method="POST",
    )
    with _LOCAL_OPENER.open(req, timeout=10) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def _get_json(path: str):
    with _LOCAL_OPENER.open(f"{BACKEND_URL}{path}", timeout=10) as resp:
        return resp.status, json.loads(resp.read().decode("utf-8"))


def _create_version(artwork_code: str, uploader_role: str, filename: str, image_url: str, findings=None) -> tuple[int, int]:
    """Helper to attach a test version when GEMINI_API_KEY is unset (for UI lifecycle verification)."""
    db = SessionLocal()
    try:
        artwork = db.query(Artwork).filter_by(code=artwork_code).first()
        uploader = db.query(User).filter_by(role=uploader_role).first()
        max_ver = max((v.version_number for v in artwork.versions), default=0)
        findings_list = findings or []
        v = ArtworkVersion(
            artwork_id=artwork.id,
            version_number=max_ver + 1,
            filename=filename,
            image_url=image_url,
            uploaded_by=uploader.id,
            auto_check_status="AUTO_PASS" if not findings_list else "AUTO_FAIL",
            extraction_source="cached_extraction",
            matched_product_code=artwork.product_code,
            sku_match_confidence=1.0,
            check_findings=findings_list,
            legibility_metrics={"ingredients_px": 13.0, "mrp_px": 13.0, "net_qty_px": 13.0, "mrp_ratio": 1.0, "net_qty_ratio": 1.0, "threshold": 0.8},
            extracted_data={},
            workflow_status="PENDING_DESIGN_LEAD",
            current_step=1,
        )
        db.add(v)
        db.flush()
        append_audit_event(
            db,
            artwork_id=artwork.id,
            version_id=v.id,
            actor=uploader,
            action="UPLOADED",
            comment=f"Uploaded {artwork.code} v{v.version_number} ({filename}). Restarted at Step 1.",
        )
        db.commit()
        return artwork.id, v.version_number
    finally:
        db.close()


def _switch_role(page, role_substring: str) -> None:
    select = page.locator("#role-switcher")
    options = select.locator("option").all()
    for opt in options:
        text = opt.inner_text()
        if role_substring in text:
            val = opt.get_attribute("value")
            select.select_option(value=val)
            page.wait_for_timeout(150)
            return
    raise AssertionError(f"Role option containing '{role_substring}' not found")


def main() -> None:
    # Reset DB to clean seeded state before E2E run
    code, _ = _post_json("/api/demo/reset")
    assert code == 200
    _, boot = _get_json("/api/bootstrap")
    artworks_by_code = {a["code"]: a for a in boot["artworks"]}
    a01_id = artworks_by_code["A01"]["id"]
    a02_id = artworks_by_code["A02"]["id"]
    a03_id = artworks_by_code["A03"]["id"]
    a05_id = artworks_by_code["A05"]["id"]
    a11_id = artworks_by_code["A11"]["id"]

    console_errors: list[str] = []
    failed_requests: list[str] = []
    expected_test_statuses = {400, 403}  # intentionally triggered guard tests

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)

        def on_response(resp):
            if resp.status >= 400:
                if resp.status in expected_test_statuses and ("/approve" in resp.url or "/reject" in resp.url):
                    return
                failed_requests.append(f"{resp.status} {resp.url}")

        page.on("response", on_response)

        # 1. Dashboard loads cleanly with KPI strip, 12 artworks, role switcher updates Waiting on Me
        page.goto(FRONTEND_URL, wait_until="networkidle")
        body_text = page.locator("body").inner_text()
        assert "Artwork Review Queue" in body_text
        assert "Audit Chain Verified" in body_text
        for code_str in [f"A{i:02d}" for i in range(1, 13)]:
            assert code_str in body_text, f"Missing {code_str} on dashboard"
        assert page.locator("tbody tr").count() == 12, "Expected 12 artwork rows"
        # Check no broken images on dashboard
        broken_imgs = page.evaluate(
            "() => [...document.querySelectorAll('img')].filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src)"
        )
        assert not broken_imgs, f"Broken images on dashboard: {broken_imgs}"

        # Test Waiting on Me updates on role switch
        page.get_by_role("button", name="Waiting on Me").click()
        page.wait_for_timeout(200)
        bm_rows = page.locator("tbody tr").count()
        assert bm_rows == 1, f"Brand Manager should have 1 waiting item (A02 v2), got {bm_rows}"
        assert "A02" in page.locator("tbody").inner_text()

        _switch_role(page, "Regulatory")
        reg_rows = page.locator("tbody tr").count()
        assert reg_rows == 1 and "A08" in page.locator("tbody").inner_text(), f"Regulatory should see A08, got {reg_rows}"
        print("[PASS] E2E-1: Dashboard renders KPIs, 12 artworks, 0 broken images, Waiting on Me updates by role")

        # 2. /artworks/11 overlays, Rule 1.4 & Rule 2.1, Export Check Report (CSV)
        page.goto(f"{FRONTEND_URL}/artworks/{a11_id}", wait_until="networkidle")
        a11_text = page.locator("body").inner_text()
        assert "MISSING_TAX_INCLUSIVE_TEXT" in a11_text
        assert "MRP_FONT_TOO_SMALL" in a11_text
        assert "Rule 1.4" in a11_text
        assert "Rule 2.1" in a11_text
        # Click MRP_FONT_TOO_SMALL finding to highlight overlay
        page.locator("text=MRP_FONT_TOO_SMALL").first.click()
        page.wait_for_timeout(150)
        # Verify red bounding-box overlay buttons exist inside artwork canvas
        overlay_btns = page.locator("button[title*='Rule 2.1']")
        assert overlay_btns.count() >= 1, "Expected Rule 2.1 red bounding box overlay"
        # Verify Export Check Report (CSV) link returns valid CSV
        csv_link = page.get_by_role("link", name="Export Check Report (CSV)")
        csv_href = csv_link.get_attribute("href")
        assert csv_href and "/export-csv" in csv_href
        with _LOCAL_OPENER.open(csv_href, timeout=10) as r:
            csv_body = r.read().decode("utf-8")
            assert r.status == 200
            assert csv_body.startswith("artwork,error_type,detail")
            assert "MRP_FONT_TOO_SMALL" in csv_body
        print("[PASS] E2E-2: /artworks/11 overlays, Rule 1.4 & Rule 2.1, and Export Check Report (CSV) verified")

        # 3. /artworks/2 Compare vs v1 side-by-side diff
        page.goto(f"{FRONTEND_URL}/artworks/{a02_id}", wait_until="networkidle")
        page.get_by_role("button", name="Compare vs v1").click()
        page.wait_for_timeout(200)
        cmp_text = page.locator("body").inner_text()
        assert "diff summary: v1 → v2" in cmp_text.lower(), cmp_text
        assert "MRP_MISMATCH" in cmp_text
        assert "MRP Rs 499.00 → MRP Rs 449.00" in cmp_text
        print("[PASS] E2E-3: /artworks/2 Compare vs v1 shows side-by-side diff (MRP Rs 499.00 → MRP Rs 449.00)")

        # 4. Self-approval guard (403) when Rohan (Design Lead) tries to approve own upload
        a03_art_id, a03_vnum = _create_version(
            "A03", "DESIGN_LEAD", "rohan_self_test.png", "/static/artworks/A03_10pct_Niacinamide_Face_Serum.png"
        )
        page.goto(f"{FRONTEND_URL}/artworks/{a03_art_id}", wait_until="networkidle")
        _switch_role(page, "Rohan (Design Lead)")
        page.get_by_role("button", name="Workflow").click()
        page.wait_for_timeout(200)
        with page.expect_response(lambda r: "/approve" in r.url) as resp_info:
            page.get_by_role("button", name="Test Guard: Try Approve").click()
        assert resp_info.value.status == 403, f"Expected 403, got {resp_info.value.status}"
        wf_text = page.locator("body").inner_text()
        assert "Uploader cannot approve their own artwork version" in wf_text
        print(f"[PASS] E2E-4: Self-approval guard blocked Rohan on A03 v{a03_vnum} (HTTP 403 + UI block message)")

        # 5. Full review lifecycle: empty comment (400) -> reject with comment -> v2 restart -> 5-step approve -> SUPERSEDED
        page.goto(f"{FRONTEND_URL}/artworks/{a05_id}", wait_until="networkidle")
        page.get_by_role("button", name="Workflow").click()
        page.wait_for_timeout(150)
        # Empty comment reject -> 400
        with page.expect_response(lambda r: "/reject" in r.url) as r400:
            page.get_by_role("button", name="Reject & Return to Design").click()
        assert r400.value.status == 400, f"Expected 400 on empty reject, got {r400.value.status}"
        # Reject with comment -> CHANGES_REQUESTED
        page.locator("#review-comment").fill("Missing Ascorbyl Glucoside — fix ingredient list.")
        with page.expect_response(lambda r: "/reject" in r.url) as r_rej:
            page.get_by_role("button", name="Reject & Return to Design").click()
        assert r_rej.value.status == 200
        page.wait_for_timeout(300)
        assert "Changes Requested" in page.locator("body").inner_text()

        # Upload A01 v2 (restarts at Step 1) and approve through all 5 roles -> A01 v1 becomes SUPERSEDED
        _, a01_v2_num = _create_version(
            "A01", "DESIGNER", "A01_v2_refresh.png", "/static/artworks/A01_Red_Vine_Face_Serum.png"
        )
        page.goto(f"{FRONTEND_URL}/artworks/{a01_id}", wait_until="networkidle")
        page.get_by_role("button", name="Workflow").click()
        page.wait_for_timeout(200)
        assert "Waiting on: Design Lead" in page.locator("body").inner_text()

        for role_label, step_num in [
            ("Rohan (Design Lead)", 1),
            ("Meera (Brand Manager)", 2),
            ("Dr. Vikram (Regulatory)", 3),
            ("Karan (Quality)", 4),
            ("Suresh (Print Vendor)", 5),
        ]:
            _switch_role(page, role_label)
            page.wait_for_timeout(150)
            page.locator("#review-comment").fill(f"Verified step {step_num} by {role_label}")
            with page.expect_response(lambda r: "/approve" in r.url) as r_app:
                page.get_by_role("button", name=f"Approve Step {step_num}").click()
            assert r_app.value.status == 200, f"Step {step_num} failed: {r_app.value.status}"
            page.wait_for_timeout(350)

        a01_body = page.locator("body").inner_text()
        assert "FINAL / READY TO PRINT" in a01_body
        assert "Turnaround:" in a01_body
        assert "Superseded" in a01_body, "Previous READY_TO_PRINT v1 should be marked SUPERSEDED"
        print(f"[PASS] E2E-5: Full lifecycle verified (400 empty reject, reject->CHANGES_REQUESTED, A01 v{a01_v2_num} 5-step->READY_TO_PRINT, v1->SUPERSEDED)")

        # 6. Audit Chain modal & GET /api/audit/verify
        with page.expect_response(lambda r: "/api/audit/verify" in r.url) as r_ver:
            page.get_by_role("button", name="Audit Chain Verified").click()
            page.wait_for_timeout(150)
            page.get_by_role("button", name="Verify Integrity Now").click()
        verify_json = r_ver.value.json()
        assert verify_json["valid"] is True and verify_json["broken_at_seq"] is None
        assert "Cryptographic Integrity Verified" in page.locator("body").inner_text()
        page.get_by_role("button", name="Close").click()
        print(f"[PASS] E2E-6: Audit Chain Verified modal confirmed valid={verify_json['valid']} ({verify_json['total_entries']} entries)")

        # Filter out expected intentional 400/403 console error logs from browser fetch
        unexpected_console = [
            e for e in console_errors
            if "403 (Forbidden)" not in e and "400 (Bad Request)" not in e
        ]
        assert not unexpected_console, f"Unexpected browser console errors: {unexpected_console}"
        assert not failed_requests, f"Unexpected failed HTTP requests: {failed_requests}"
        print("[PASS] E2E-7: Zero unexpected console errors and zero failed HTTP requests!")

        browser.close()

    # 7. Reset DB back to clean demo state
    code, _ = _post_json("/api/demo/reset")
    assert code == 200
    print("[PASS] E2E-8: POST /api/demo/reset restored clean demo state!")


if __name__ == "__main__":
    main()
