"""Pydantic API schemas for PackGuard."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    role: str
    step_label: str


class ReviewActionOut(BaseModel):
    id: int
    version_id: int
    step_number: int
    step_role: str
    reviewer_id: int
    reviewer_name: str
    decision: str
    comment: Optional[str]
    step_started_at: str
    decided_at: str
    duration_seconds: int


class AuditLogOut(BaseModel):
    id: int
    seq: int
    artwork_id: Optional[int]
    version_id: Optional[int]
    version_number: Optional[int] = None
    actor_id: Optional[int]
    actor_name: str
    actor_role: str
    action: str
    comment: str
    duration_seconds: Optional[int]
    timestamp_iso: str
    prev_hash: str
    entry_hash: str


class ArtworkVersionOut(BaseModel):
    id: int
    artwork_id: int
    version_number: int
    filename: str
    image_url: str
    uploaded_by: int
    uploader_name: str
    uploader_role: str
    auto_check_status: str
    extraction_source: Optional[str]
    matched_product_code: Optional[str]
    sku_match_confidence: Optional[float]
    check_findings: List[Dict[str, Any]]
    legibility_metrics: Dict[str, Any]
    extracted_data: Dict[str, Any]
    workflow_status: str
    current_step: int
    waiting_on_role: Optional[str]
    waiting_seconds: int
    created_at: str
    current_step_started_at: str
    reviews: List[ReviewActionOut] = Field(default_factory=list)


class ArtworkSummaryOut(BaseModel):
    id: int
    code: str
    product_code: Optional[str]
    product_name: str
    latest_version_number: int
    active_version_id: int
    ready_version_number: Optional[int]
    thumbnail_url: str
    auto_check_status: str
    issue_count: int
    critical_count: int = 0
    finding_error_types: List[str] = Field(default_factory=list)
    finding_rule_ids: List[str] = Field(default_factory=list)
    workflow_status: str
    current_step: int
    waiting_on_role: Optional[str]
    waiting_seconds: int
    version_count: int
    completed_steps: int
    updated_at: str


class ArtworkDetailOut(BaseModel):
    id: int
    code: str
    product_code: Optional[str]
    product_name: str
    created_at: str
    versions: List[ArtworkVersionOut]
    audit_logs: List[AuditLogOut]


class ReviewDecisionIn(BaseModel):
    comment: Optional[str] = ""


class AuditVerifyOut(BaseModel):
    valid: bool
    total_entries: int
    latest_hash: str
    broken_at_seq: Optional[int]
    message: str


class ProductMasterOut(BaseModel):
    product_code: str
    product_name: str
    variant: str
    net_quantity: str
    mrp_inr: float
    ingredients_in_order: List[str]
    approved_claims: List[str]
