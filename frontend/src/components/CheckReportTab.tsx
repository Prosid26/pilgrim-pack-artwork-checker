"use client";

import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api";
import { ALL_CHECK_RULES, buildExecutiveVerdict } from "@/lib/rules";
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
  const verdict = buildExecutiveVerdict(version);

  const critical = findings
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => f.severity === "CRITICAL");
  const warnings = findings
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

  const renderFindingCard = ({ f, idx }: { f: Finding; idx: number }) => {
    const isSelected = selectedFindingIdx === idx;
    const isCritical = f.severity === "CRITICAL";
    const accentColor = isCritical ? "var(--danger)" : "var(--warn)";
    const softBg = isCritical ? "var(--danger-soft)" : "var(--warn-soft)";

    return (
      <button
        key={`${f.error_type}-${idx}`}
        ref={(node) => {
          cardRefs.current[idx] = node;
        }}
        type="button"
        onClick={() => onSelectFinding(isSelected ? null : idx)}
        style={{
          borderColor: isSelected ? accentColor : undefined,
          backgroundColor: isSelected ? softBg : undefined,
        }}
        className={`w-full min-w-0 rounded-xl border border-hairline bg-surface p-3.5 text-left transition-all hover:border-muted/50 focus:outline-none ${
          isSelected ? "shadow-card" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span
              style={{ backgroundColor: accentColor }}
              className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white"
            >
              {idx + 1}
            </span>
            <span
              className="rounded px-2 py-0.5 font-mono text-[10px] font-semibold"
              style={{ backgroundColor: softBg, color: accentColor }}
            >
              {f.rule_id}
            </span>
            <span className="truncate font-mono text-[10px] font-medium text-muted">
              {f.error_type}
            </span>
          </div>
          {f.bbox && (
            <span className="shrink-0 font-mono text-[10px] text-muted">
              {isSelected ? "Pinned" : "Locate"}
            </span>
          )}
        </div>

        <p className="mt-2 text-[13px] leading-relaxed text-primary break-words">
          {f.detail}
        </p>

        <div className="mt-2.5 grid grid-cols-1 gap-2 rounded-lg border border-hairline bg-subtle/60 p-2.5 text-[11px] sm:grid-cols-2">
          <div className="min-w-0">
            <span className="block text-[9px] font-medium uppercase tracking-[0.12em] text-caption">
              Expected
            </span>
            <span
              className="mt-0.5 block font-mono font-medium break-words"
              style={{ color: "var(--pass)" }}
            >
              {f.expected}
            </span>
          </div>
          <div className="min-w-0">
            <span className="block text-[9px] font-medium uppercase tracking-[0.12em] text-caption">
              Found on Pack
            </span>
            <span
              className="mt-0.5 block font-mono font-medium break-words"
              style={{ color: accentColor }}
            >
              {f.found}
            </span>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="min-w-0 space-y-3.5">
      {/* Executive Verdict Banner (Zero decorative icons) */}
      <div
        className="rounded-xl border p-4"
        style={{
          backgroundColor:
            verdict.tone === "pass"
              ? "var(--pass-soft)"
              : verdict.tone === "danger"
              ? "var(--danger-soft)"
              : "var(--warn-soft)",
          borderColor:
            verdict.tone === "pass"
              ? "var(--pass)"
              : verdict.tone === "danger"
              ? "var(--danger)"
              : "var(--warn)",
        }}
      >
        <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
          Executive Verdict
        </div>
        <p className="mt-1 text-[14px] font-semibold tracking-[-0.01em] text-primary">
          {verdict.headline}
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-secondary">
          {verdict.body}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-hairline/70 pt-2.5">
          <span className="text-[10px] text-muted">
            Automated checks assist reviewers — human sign-offs required for press.
          </span>
          <a
            href={`${API_BASE_URL}/api/artworks/${artworkId}/export-csv?version_id=${version.id}`}
            className="inline-flex min-h-[32px] items-center rounded-md border border-hairline bg-surface px-2.5 text-[11px] font-medium text-primary hover:bg-subtle whitespace-nowrap"
          >
            Export Check Report (CSV)
          </a>
        </div>
      </div>

      {/* Critical */}
      {critical.length > 0 && (
        <div className="space-y-2">
          <div
            className="flex items-center justify-between px-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--danger)" }}
          >
            <span>Critical Errors ({critical.length})</span>
            <span className="font-normal normal-case tracking-normal text-muted">
              Blocks print release
            </span>
          </div>
          {critical.map(renderFindingCard)}
        </div>
      )}

      {/* Warnings */}
      {warnings.length > 0 && (
        <div className="space-y-2">
          <div
            className="flex items-center justify-between px-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--warn)" }}
          >
            <span>Warnings ({warnings.length})</span>
            <span className="font-normal normal-case tracking-normal text-muted">
              Review required
            </span>
          </div>
          {warnings.map(renderFindingCard)}
        </div>
      )}

      {/* OpenCV Legibility Strip */}
      <div className="rounded-xl border border-hairline bg-surface p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
            OpenCV Legibility · Rule 2.1
          </span>
          <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted">
            min {(leg.threshold ?? 0.8).toFixed(2)}×
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {[
            { label: "Ingredients", px: leg.ingredients_px, sub: "Baseline", bad: false },
            {
              label: "MRP Line",
              px: leg.mrp_px,
              sub: leg.mrp_ratio != null ? `${leg.mrp_ratio.toFixed(2)}× base` : "N/A",
              bad: Boolean(leg.mrp_too_small),
            },
            {
              label: "Net Qty",
              px: leg.net_qty_px,
              sub: leg.net_qty_ratio != null ? `${leg.net_qty_ratio.toFixed(2)}× base` : "N/A",
              bad: Boolean(leg.net_qty_too_small),
            },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-lg border border-hairline bg-subtle/60 p-2.5"
              style={
                m.bad
                  ? { backgroundColor: "var(--danger-soft)", borderColor: "var(--danger)" }
                  : undefined
              }
            >
              <div className="text-[10px] text-muted">{m.label}</div>
              <div
                className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-primary"
                style={m.bad ? { color: "var(--danger)" } : undefined}
              >
                {m.px != null ? `${m.px} px` : "—"}
              </div>
              <div
                className="font-mono text-[10px] tabular-nums"
                style={{ color: m.bad ? "var(--danger)" : "var(--pass)" }}
              >
                {m.sub}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Collapsible Passed Rules */}
      <div className="overflow-hidden rounded-xl border border-hairline bg-surface">
        <button
          type="button"
          onClick={() => setPassedOpen((o) => !o)}
          className="flex min-h-[42px] w-full items-center justify-between px-3.5 py-2.5 text-left text-[12px] font-semibold text-primary hover:bg-subtle/60"
        >
          <span className="inline-flex items-center gap-2">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: "var(--pass)" }}
            />
            Passed Rules ({passedRules.length}/{ALL_CHECK_RULES.length})
          </span>
          <span className="font-mono text-xs text-muted">
            {passedOpen ? "−" : "+"}
          </span>
        </button>
        {passedOpen && (
          <ul className="divide-y divide-hairline border-t border-hairline">
            {passedRules.map((rule) => (
              <li
                key={rule.id}
                className="flex items-start gap-2.5 px-3.5 py-2 text-[12px]"
              >
                <span className="font-mono text-[10px] font-semibold text-muted whitespace-nowrap">
                  {rule.id}
                </span>
                <span className="text-secondary">{rule.label}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
