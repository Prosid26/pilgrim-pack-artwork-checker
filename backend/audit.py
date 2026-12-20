"""Tamper-evident append-only SHA-256 hash chain for audit logs."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from models import AuditLog, User

GENESIS_HASH = "0" * 64


def compute_entry_hash(
    prev_hash: str,
    seq: int,
    artwork_id: Optional[int],
    version_id: Optional[int],
    actor_id: Optional[int],
    actor_role: str,
    action: str,
    comment: str,
    timestamp_iso: str,
) -> str:
    payload = (
        f"{prev_hash}|{seq}|{artwork_id}|{version_id}|{actor_id}|"
        f"{actor_role}|{action}|{comment}|{timestamp_iso}"
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def append_audit_event(
    db: Session,
    *,
    artwork_id: Optional[int],
    version_id: Optional[int],
    actor: Optional[User],
    actor_name: Optional[str] = None,
    actor_role: Optional[str] = None,
    action: str,
    comment: str = "",
    duration_seconds: Optional[int] = None,
    timestamp: Optional[datetime] = None,
) -> AuditLog:
    """Append a single tamper-evident record chained to the previous entry hash."""
    last = db.query(AuditLog).order_by(AuditLog.seq.desc()).first()
    seq = 1 if last is None else last.seq + 1
    prev_hash = GENESIS_HASH if last is None else last.entry_hash

    ts_dt = timestamp or datetime.now(timezone.utc)
    if ts_dt.tzinfo is None:
        ts_dt = ts_dt.replace(tzinfo=timezone.utc)
    timestamp_iso = ts_dt.isoformat()

    resolved_actor_id = actor.id if actor else None
    resolved_actor_name = actor.name if actor else (actor_name or "PackGuard Checker")
    resolved_actor_role = actor.role if actor else (actor_role or "SYSTEM")
    clean_comment = comment or ""

    entry_hash = compute_entry_hash(
        prev_hash=prev_hash,
        seq=seq,
        artwork_id=artwork_id,
        version_id=version_id,
        actor_id=resolved_actor_id,
        actor_role=resolved_actor_role,
        action=action,
        comment=clean_comment,
        timestamp_iso=timestamp_iso,
    )

    row = AuditLog(
        seq=seq,
        artwork_id=artwork_id,
        version_id=version_id,
        actor_id=resolved_actor_id,
        actor_name=resolved_actor_name,
        actor_role=resolved_actor_role,
        action=action,
        comment=clean_comment,
        duration_seconds=duration_seconds,
        timestamp_iso=timestamp_iso,
        prev_hash=prev_hash,
        entry_hash=entry_hash,
    )
    db.add(row)
    db.flush()
    return row


def verify_audit_chain(db: Session) -> Dict[str, Any]:
    """Recompute the entire SHA-256 chain from genesis hash and report integrity."""
    entries = db.query(AuditLog).order_by(AuditLog.seq.asc()).all()
    if not entries:
        return {
            "valid": True,
            "total_entries": 0,
            "latest_hash": GENESIS_HASH,
            "broken_at_seq": None,
            "message": "Audit chain is empty (genesis state).",
        }

    expected_prev = GENESIS_HASH
    for idx, entry in enumerate(entries, start=1):
        if entry.seq != idx or entry.prev_hash != expected_prev:
            return {
                "valid": False,
                "total_entries": len(entries),
                "latest_hash": entries[-1].entry_hash,
                "broken_at_seq": entry.seq,
                "message": f"Chain linkage mismatch at seq {entry.seq}.",
            }
        recomputed = compute_entry_hash(
            prev_hash=entry.prev_hash,
            seq=entry.seq,
            artwork_id=entry.artwork_id,
            version_id=entry.version_id,
            actor_id=entry.actor_id,
            actor_role=entry.actor_role,
            action=entry.action,
            comment=entry.comment or "",
            timestamp_iso=entry.timestamp_iso,
        )
        if recomputed != entry.entry_hash:
            return {
                "valid": False,
                "total_entries": len(entries),
                "latest_hash": entries[-1].entry_hash,
                "broken_at_seq": entry.seq,
                "message": f"Hash tamper detected at seq {entry.seq}.",
            }
        expected_prev = entry.entry_hash

    return {
        "valid": True,
        "total_entries": len(entries),
        "latest_hash": entries[-1].entry_hash,
        "broken_at_seq": None,
        "message": f"All {len(entries)} entries cryptographically verified from genesis hash.",
    }
