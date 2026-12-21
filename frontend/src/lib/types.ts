export interface User {
  id: number;
  name: string;
  email: string;
  role: string;
  step_label: string;
}

export interface Finding {
  rule_id: string;
  error_type: string;
  severity: "CRITICAL" | "MAJOR" | "MINOR" | string;
  panel: string;
  location: string;
  bbox: [number, number, number, number] | null;
  expected: string;
  found: string;
  detail: string;
}

export interface LegibilityMetrics {
  ingredients_px?: number | null;
  mrp_px?: number | null;
  net_qty_px?: number | null;
  mrp_ratio?: number | null;
  net_qty_ratio?: number | null;
  mrp_too_small?: boolean;
  net_qty_too_small?: boolean;
  threshold?: number;
  method?: string;
}

export interface ReviewAction {
  id: number;
  version_id: number;
  step_number: number;
  step_role: string;
  reviewer_id: number;
  reviewer_name: string;
  decision: "APPROVED" | "REJECTED";
  comment: string | null;
  step_started_at: string;
  decided_at: string;
  duration_seconds: number;
}

export interface AuditLogEntry {
  id: number;
  seq: number;
  artwork_id: number | null;
  version_id: number | null;
  version_number?: number | null;
  actor_id: number | null;
  actor_name: string;
  actor_role: string;
  action: string;
  comment: string;
  duration_seconds: number | null;
  timestamp_iso: string;
  prev_hash: string;
  entry_hash: string;
}

export interface ArtworkVersion {
  id: number;
  artwork_id: number;
  version_number: number;
  filename: string;
  image_url: string;
  uploaded_by: number;
  uploader_name: string;
  uploader_role: string;
  auto_check_status: "AUTO_PASS" | "AUTO_FAIL" | string;
  extraction_source: string | null;
  matched_product_code: string | null;
  sku_match_confidence: number | null;
  check_findings: Finding[];
  legibility_metrics: LegibilityMetrics;
  extracted_data: Record<string, unknown>;
  workflow_status: string;
  current_step: number;
  waiting_on_role: string | null;
  waiting_seconds: number;
  created_at: string;
  current_step_started_at: string;
  reviews: ReviewAction[];
}

export interface ArtworkSummary {
  id: number;
  code: string;
  product_code: string | null;
  product_name: string;
  latest_version_number: number;
  active_version_id: number;
  ready_version_number: number | null;
  thumbnail_url: string;
  auto_check_status: string;
  issue_count: number;
  critical_count?: number;
  finding_error_types?: string[];
  finding_rule_ids?: string[];
  workflow_status: string;
  current_step: number;
  waiting_on_role: string | null;
  waiting_seconds: number;
  version_count: number;
  completed_steps: number;
  updated_at: string;
}

export interface ArtworkDetail {
  id: number;
  code: string;
  product_code: string | null;
  product_name: string;
  created_at: string;
  versions: ArtworkVersion[];
  audit_logs: AuditLogEntry[];
}

export interface AuditVerifyResult {
  valid: boolean;
  total_entries: number;
  latest_hash: string;
  broken_at_seq: number | null;
  message: string;
}

export interface ProductMaster {
  product_code: string;
  product_name: string;
  variant: string;
  net_quantity: string;
  mrp_inr: number;
  ingredients_in_order: string[];
  approved_claims: string[];
}

export interface DashboardStats {
  total_artworks: number;
  ready_to_print: number;
  failed_checks: number;
  changes_requested: number;
  avg_turnaround_seconds: number;
  gemini_configured: boolean;
}

export interface BootstrapPayload {
  users: User[];
  artworks: ArtworkSummary[];
  stats: DashboardStats;
  audit_status: AuditVerifyResult;
  audit_summary?: AuditVerifyResult;
  products: ProductMaster[];
}
