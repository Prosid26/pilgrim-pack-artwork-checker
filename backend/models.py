"""SQLAlchemy ORM models for PackGuard."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, nullable=False)
    role = Column(String(40), nullable=False, index=True)
    # Roles: DESIGNER, DESIGN_LEAD, BRAND_MANAGER, REGULATORY, QUALITY, PRINT_VENDOR


class Artwork(Base):
    __tablename__ = "artworks"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), unique=True, nullable=False, index=True)
    product_code = Column(String(20), nullable=True)
    product_name = Column(String(200), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    versions = relationship(
        "ArtworkVersion",
        back_populates="artwork",
        order_by="ArtworkVersion.version_number.asc()",
        cascade="all, delete-orphan",
    )


class ArtworkVersion(Base):
    __tablename__ = "artwork_versions"
    __table_args__ = (
        UniqueConstraint("artwork_id", "version_number", name="uq_artwork_version_num"),
    )

    id = Column(Integer, primary_key=True, index=True)
    artwork_id = Column(Integer, ForeignKey("artworks.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number = Column(Integer, nullable=False)
    filename = Column(String(255), nullable=False)
    image_url = Column(String(500), nullable=False)
    uploaded_by = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Automated check results
    auto_check_status = Column(String(30), nullable=False, default="PENDING")  # AUTO_PASS | AUTO_FAIL
    extraction_source = Column(String(40), nullable=True)  # gemini_vision | cached_extraction
    matched_product_code = Column(String(20), nullable=True)
    sku_match_confidence = Column(Float, nullable=True)
    check_findings = Column(JSON, nullable=False, default=list)
    legibility_metrics = Column(JSON, nullable=False, default=dict)
    extracted_data = Column(JSON, nullable=False, default=dict)

    # Approval workflow state
    # PENDING_DESIGN_LEAD | PENDING_BRAND_MANAGER | PENDING_REGULATORY |
    # PENDING_QUALITY | PENDING_PRINT_VENDOR | READY_TO_PRINT |
    # CHANGES_REQUESTED | SUPERSEDED
    workflow_status = Column(String(40), nullable=False, default="PENDING_DESIGN_LEAD", index=True)
    current_step = Column(Integer, nullable=False, default=1)  # 1..5, 6=done, 0=changes_requested

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    current_step_started_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    artwork = relationship("Artwork", back_populates="versions")
    uploader = relationship("User", foreign_keys=[uploaded_by])
    reviews = relationship(
        "ReviewAction",
        back_populates="version",
        order_by="ReviewAction.decided_at.asc()",
        cascade="all, delete-orphan",
    )


class ReviewAction(Base):
    __tablename__ = "review_actions"

    id = Column(Integer, primary_key=True, index=True)
    version_id = Column(Integer, ForeignKey("artwork_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    step_number = Column(Integer, nullable=False)  # 1..5
    step_role = Column(String(40), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    decision = Column(String(20), nullable=False)  # APPROVED | REJECTED
    comment = Column(Text, nullable=True)
    step_started_at = Column(DateTime(timezone=True), nullable=False)
    decided_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    duration_seconds = Column(Integer, nullable=False, default=0)

    version = relationship("ArtworkVersion", back_populates="reviews")
    reviewer = relationship("User", foreign_keys=[reviewer_id])


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    seq = Column(Integer, unique=True, nullable=False, index=True)
    artwork_id = Column(Integer, ForeignKey("artworks.id", ondelete="SET NULL"), nullable=True, index=True)
    version_id = Column(Integer, ForeignKey("artwork_versions.id", ondelete="SET NULL"), nullable=True, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    actor_name = Column(String(120), nullable=False)
    actor_role = Column(String(40), nullable=False)
    action = Column(String(60), nullable=False)
    # UPLOADED | AUTO_CHECK_COMPLETED | APPROVED | REJECTED | MARKED_READY_TO_PRINT | SUPERSEDED
    comment = Column(Text, nullable=False, default="")
    duration_seconds = Column(Integer, nullable=True)
    timestamp_iso = Column(String(64), nullable=False)
    prev_hash = Column(String(64), nullable=False)
    entry_hash = Column(String(64), nullable=False, unique=True)
