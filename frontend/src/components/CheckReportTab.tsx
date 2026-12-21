"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { ALL_CHECK_RULES, buildPreflightSummary } from "@/lib/rules";
import type { ArtworkVersion, Finding } from "@/lib/types";

export function CheckReportTab({
  artworkId,
  version,
  selectedFindingIdx,
  onSelectFinding,
}: {
  artworkId: number;
  version: ArtworkVersion;
  selectedFindingIdx: number | null;
  onSelectFinding: (idx: number | null) => void;
}) {
  const [passedOpen, setPassedOpen] = useState(false);
  const cardRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const findings = version.check_findings || [];
  const leg = version.legibility_metrics || {};
  const summary = buildPreflightSummary(version);

  const blocking = findings
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => f.severity === "CRITICAL");
  const advisory = findings
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => f.severity !== "CRITICAL");

  const failedRuleIds = new Set(findings.map((f) => f.rule_id.trim()));
  const passedRules = ALL_CHECK_RULES.filter((r) => !failedRuleIds.has(r.id));

  useEffect(() => {
    if (selectedFindingIdx == null) return;
    const el = cardRefs.current[selectedFindingIdx];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedFindingIdx]);

  const renderRow = ({ f, idx }: { f: Finding; idx: number }) => {
    const isSelected = selectedFindingIdx === idx;
    const isBlocking = f.severity === "CRITICAL";
    const color = isBlocking ? "var(--vermilion)" : "var(--ochre)";
    const tint = isBlocking ? "var(--vermilion-soft)" : "var(--ochre-soft)";
    const num = String(idx + 1).padStart(2, "0");

    return (
      <button
        key={`${f.error_type}-${idx}`}
        ref={(node) => {
          cardRefs.current[idx] = node;
        }}
        type="button"
        onClick={() => onSelectFinding(isSelected ? null : idx)}
        style={{
          backgroundColor: isSelected ? tint : undefined,
        }}
        className={`w-full min-w-0 border-b border-rule px-4 py-3.5 text-left transition-colors hover:bg-mat/50 focus:outline-none ${
          isSelected ? "border-l-2" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="flex h-[18px] min-w-[21px] items-center justify-center rounded-[1px] px-1 font-mono text-[9px] font-medium text-surface"
              style={{ backgroundColor: color }}
            >
              {num}
            </span>
            <span
              className="font-mono text-[10px] font-medium uppercase tracking-[0.06em]"
              style={{ color }}
            >
              {f.rule_id}
            </span>
            <span className="truncate font-mono text-[10px] text-ink-muted">
              {f.error_type}
            </span>
          </div>
          {f.bbox && (
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
              {isSelected ? "Selected" : "Locate"}
            </span>
          )}
        </div>

        <p className="mt-2 text-[13px] leading-relaxed text-ink break-words">
          {f.detail}
        </p>

        <div className="mt-3 grid grid-cols-1 gap-1.5 rounded-[3px] border border-rule bg-elevated p-2.5 font-mono text-[11px] sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <div className="min-w-0">
            <span className="block text-[9px] uppercase tracking-[0.08em] text-ink-faint">
              Expected
            </span>
            <span style={{ color: "var(--botanical)" }} className="break-words font-medium">
              {f.expected}
            </span>
          </div>
          <span className="hidden text-gold sm:inline">→</span>
          <div className="min-w-0 border-t border-rule pt-1.5 sm:border-t-0 sm:pt-0 sm:text-right">
            <span className="block text-[9px] uppercase tracking-[0.08em] text-ink-faint">
              Found on Pack
            </span>
            <span style={{ color }} className="break-words font-medium">
              {f.found}
            </span>
          </div>
        </div>
      </button>
    );
  };

  const noteBorderColor =
    summary.tone === "pass"
      ? "var(--botanical)"
      : summary.tone === "danger"
      ? "var(--vermilion)"
      : "var(--ochre)";

  return (
    <div className="min-w-0 divide-y divide-rule">
      {/* Calm Editorial Preflight Note */}
      <div className="px-4 py-4">
        <div
          className="border-l-2 pl-3"
          style={{ borderColor: noteBorderColor }}
        >
          <p className="font-serif text-[16px] font-medium leading-snug text-ink">
            {summary.headline}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary">
            {summary.body}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>Automated check assists reviewers — human sign-off required.</span>
          <a
            href={`${API_BASE_URL}/api/artworks/${artworkId}/export-csv?version_id=${version.id}`}
            className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink underline decoration-rule underline-offset-4 hover:decoration-ink whitespace-nowrap"
          >
            Export Check Report (CSV)
          </a>
        </div>
      </div>

      {/* Blocking Group */}
      {blocking.length > 0 && (
        <div>
          <div className="flex items-center justify-between bg-mat/60 px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-secondary">
            <span style={{ color: "var(--vermilion)" }}>
              Blocking ({blocking.length})
            </span>
            <span>Must resolve before press</span>
          </div>
          <div className="border-t border-rule">{blocking.map(renderRow)}</div>
        </div>
      )}

      {/* Advisory Group */}
      {advisory.length > 0 && (
        <div>
          <div className="flex items-center justify-between bg-mat/60 px-4 py-2 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-secondary">
            <span style={{ color: "var(--ochre)" }}>
              Advisory ({advisory.length})
            </span>
            <span>Reviewer attention</span>
          </div>
          <div className="border-t border-rule">{advisory.map(renderRow)}</div>
        </div>
      )}

      {/* Compact Legibility Spec Strip */}
      <div className="px-4 py-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          <span>Type Legibility · Rule 2.1</span>
          <span>Min {(leg.threshold ?? 0.8).toFixed(2)}×</span>
        </div>
        <div className="grid grid-cols-3 divide-x divide-rule border border-rule bg-surface">
          {[
            { label: "Ingredients", px: leg.ingredients_px, sub: "Baseline", bad: false },
            {
              label: "MRP",
              px: leg.mrp_px,
              sub: leg.mrp_ratio != null ? `${leg.mrp_ratio.toFixed(2)}×` : "—",
              bad: Boolean(leg.mrp_too_small),
            },
            {
              label: "Net Qty",
              px: leg.net_qty_px,
              sub: leg.net_qty_ratio != null ? `${leg.net_qty_ratio.toFixed(2)}×` : "—",
              bad: Boolean(leg.net_qty_too_small),
            },
          ].map((m) => (
            <div
              key={m.label}
              className="p-2.5"
              style={m.bad ? { backgroundColor: "var(--vermilion-soft)" } : undefined}
            >
              <div className="font-mono text-[9px] uppercase tracking-[0.08em] text-ink-muted">
                {m.label}
              </div>
              <div
                className="mt-1 font-serif text-[18px] font-medium leading-none tabular-nums text-ink"
                style={m.bad ? { color: "var(--vermilion)" } : undefined}
              >
                {m.px != null ? `${m.px}px` : "—"}
              </div>
              <div
                className="mt-1 font-mono text-[10px] tabular-nums"
                style={{ color: m.bad ? "var(--vermilion)" : "var(--botanical)" }}
              >
                {m.sub}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible Passed Checks */}
      <div>
        <button
          type="button"
          onClick={() => setPassedOpen((o) => !o)}
          className="flex min-h-[42px] w-full items-center justify-between px-4 py-2.5 text-left text-[12px] font-medium text-ink hover:bg-mat/50"
        >
          <span>
            Passed Checks{" "}
            <span className="font-mono text-[11px] tabular-nums text-ink-muted">
              ({passedRules.length}/{ALL_CHECK_RULES.length})
            </span>
          </span>
          <span className="font-mono text-xs text-ink-muted">
            {passedOpen ? "−" : "+"}
          </span>
        </button>
        {passedOpen && (
          <ul className="divide-y divide-rule border-t border-rule bg-mat/25">
            {passedRules.map((rule) => (
              <li
                key={rule.id}
                className="flex items-baseline gap-3 px-4 py-2 text-[12px]"
              >
                <span className="font-mono text-[10px] text-ink-muted whitespace-nowrap">
                  {rule.id}
                </span>
                <span className="text-ink-secondary">{rule.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
