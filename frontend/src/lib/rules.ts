import type { ArtworkSummary, ArtworkVersion, Finding } from "@/lib/types";

export type RuleFamilyKey =
  | "master"
  | "declarations"
  | "spelling_claims"
  | "legibility";

export interface RuleFamilyMeta {
  key: RuleFamilyKey;
  label: string;
  shortLabel: string;
  description: string;
  color: string;
}

export const RULE_FAMILIES: RuleFamilyMeta[] = [
  {
    key: "master",
    label: "Product Master",
    shortLabel: "Master",
    description: "Name, MRP, net quantity & ingredients vs. SKU catalog",
    color: "var(--pressblue)",
  },
  {
    key: "declarations",
    label: "Legal & BIS",
    shortLabel: "Legal",
    description: "Tax line, batch, mfg/expiry dates, manufacturer, licence & care",
    color: "var(--vermilion)",
  },
  {
    key: "spelling_claims",
    label: "Copy & Claims",
    shortLabel: "Copy",
    description: "Typos, medical/absolute & unapproved front-panel claims",
    color: "var(--ochre)",
  },
  {
    key: "legibility",
    label: "Font Legibility",
    shortLabel: "Font",
    description: "OpenCV pixel height ratio (MRP & Net Qty vs. Ingredients)",
    color: "var(--botanical)",
  },
];

export function classifyErrorFamily(errorType: string): RuleFamilyKey {
  const et = errorType.toUpperCase();
  if (et.includes("FONT_TOO_SMALL")) return "legibility";
  if (et.includes("SPELLING") || et.includes("CLAIM")) return "spelling_claims";
  if (
    et.includes("TAX_INCLUSIVE") ||
    et.includes("BATCH") ||
    et.includes("MFG_DATE") ||
    et.includes("EXPIRY") ||
    et.includes("MANUFACTURER") ||
    et.includes("LICENCE") ||
    et.includes("CUSTOMER_CARE") ||
    et.includes("DIRECTIONS") ||
    et.includes("CAUTION")
  ) {
    return "declarations";
  }
  return "master";
}

export function artworkMatchesFamily(
  artwork: ArtworkSummary,
  family: RuleFamilyKey
): boolean {
  const types = artwork.finding_error_types || [];
  if (types.length > 0) {
    return types.some((et) => classifyErrorFamily(et) === family);
  }
  return false;
}

export function buildPreflightSummary(version: ArtworkVersion): {
  tone: "pass" | "danger" | "warn";
  headline: string;
  body: string;
} {
  const findings: Finding[] = version.check_findings || [];
  if (findings.length === 0) {
    if (version.workflow_status === "READY_TO_PRINT") {
      return {
        tone: "pass",
        headline: "Cleared for press — all preflight and sign-off checks complete.",
        body: "No compliance defects across Rules 1.1–3.3. All five sequential approvals are recorded in the immutable audit log.",
      };
    }
    return {
      tone: "pass",
      headline: "Preflight clean — awaiting sequential human sign-off.",
      body: "No missing declarations, spelling errors, prohibited claims, or legibility defects were found. Human approvals are required before release to print.",
    };
  }

  const critical = findings.filter((f) => f.severity === "CRITICAL").length;
  const advisory = findings.length - critical;
  const groups = Array.from(
    new Set(findings.map((f) => classifyErrorFamily(f.error_type)))
  ).map((k) => RULE_FAMILIES.find((rf) => rf.key === k)?.label || k);

  const parts: string[] = [];
  if (critical > 0) parts.push(`${critical} blocking`);
  if (advisory > 0) parts.push(`${advisory} advisory`);

  return {
    tone: critical > 0 ? "danger" : "warn",
    headline: `Held from press — ${parts.join(", ")} preflight ${
      findings.length === 1 ? "finding" : "findings"
    }.`,
    body: `Affected sections: ${groups.join(", ")}. Revise the artwork and upload a new version to restart the sign-off ledger from Gate 01.`,
  };
}

export const ALL_CHECK_RULES = [
  { id: "Rule 1.1", label: "Product name matches product master" },
  { id: "Rule 1.2", label: "Net quantity present, valid unit & matches master" },
  { id: "Rule 1.3", label: "MRP format & value match product master" },
  { id: "Rule 1.4", label: '"Inclusive of all taxes" printed next to MRP' },
  { id: "Rule 1.5", label: "Batch number labelled and present" },
  { id: "Rule 1.6", label: "Manufacturing date (month & year) present" },
  { id: "Rule 1.7", label: "Expiry / Use before date valid & after mfg date" },
  { id: "Rule 1.8", label: "Manufacturer name, full address & 6-digit PIN" },
  { id: "Rule 1.9", label: "Manufacturing licence number present" },
  { id: "Rule 1.10", label: "Customer care email or phone present" },
  { id: "Rule 1.11", label: "Full ingredient list present in exact master order" },
  { id: "Rule 1.12", label: "Directions for use and caution text present" },
  { id: "Rule 2.1", label: "MRP & Net Qty text height ≥ 0.80× ingredients text" },
  { id: "Rule 2.2", label: "Spelling of product name, headings & ingredients" },
  { id: "Rule 3.1", label: "Front claims match approved claims (exact/semantic)" },
  { id: "Rule 3.2", label: "No prohibited medical or therapeutic claim words" },
  { id: "Rule 3.3", label: "No prohibited absolute or guarantee claim words" },
] as const;
