"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { WORKFLOW_STEPS } from "@/lib/format";
import {
  RULE_FAMILIES,
  artworkMatchesFamily,
  type RuleFamilyKey,
} from "@/lib/rules";
import type { ArtworkSummary } from "@/lib/types";

export function ComplianceInfographics({
  artworks,
  familyFilter,
  gateFilter,
  onSelectFamily,
  onSelectGate,
}: {
  artworks: ArtworkSummary[];
  familyFilter: RuleFamilyKey | null;
  gateFilter: string | null;
  onSelectFamily: (family: RuleFamilyKey | null) => void;
  onSelectGate: (status: string | null) => void;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const [entered, setEntered] = useState(false);
  const [hoveredFamily, setHoveredFamily] = useState<RuleFamilyKey | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setEntered(true);
          obs.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const total = Math.max(artworks.length, 1);

  const cleanCount = useMemo(
    () => artworks.filter((a) => a.issue_count === 0).length,
    [artworks]
  );
  const heldCount = useMemo(
    () => artworks.filter((a) => a.issue_count > 0).length,
    [artworks]
  );

  const ruleGroups = useMemo(
    () =>
      RULE_FAMILIES.map((rf) => {
        const count = artworks.filter((a) => artworkMatchesFamily(a, rf.key)).length;
        const passPct = Math.round(((total - count) / total) * 100);
        return { ...rf, count, passPct };
      }),
    [artworks, total]
  );

  const gates = useMemo(
    () =>
      WORKFLOW_STEPS.map((s) => ({
        code: `0${s.num}`,
        label: s.label.replace(" Manager", ""),
        status: s.status as string,
        count: artworks.filter((a) => a.workflow_status === s.status).length,
      })),
    [artworks]
  );

  const maxPending = Math.max(0, ...gates.map((g) => g.count));
  const busiestStatus =
    maxPending > 0 ? gates.find((g) => g.count === maxPending)?.status || null : null;

  // SVG semi-circle arc math
  const radius = 84;
  const semiCircumference = Math.PI * radius;
  const overallPassPct = Math.round((cleanCount / total) * 100);
  const activeFam = hoveredFamily
    ? ruleGroups.find((r) => r.key === hoveredFamily) || null
    : null;
  const displayPct = activeFam ? activeFam.passPct : overallPassPct;
  const displayLabel = activeFam ? activeFam.label : "Batch Pass Rate";
  const displaySub = activeFam
    ? `${activeFam.count} flagged ${activeFam.count === 1 ? "SKU" : "SKUs"}`
    : `${cleanCount} clean · ${heldCount} with defects`;

  const arcColor = activeFam
    ? activeFam.count > 0
      ? "var(--vermilion)"
      : "var(--botanical)"
    : "var(--gold)";
  const dashOffset = entered
    ? semiCircumference * (1 - displayPct / 100)
    : semiCircumference;

  return (
    <section
      ref={sectionRef}
      className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT: Animated Semi-Circle Compliance Gauge & Rule Breakdown Pills */}
        <div
          data-compliance-gauge="true"
          className="flex min-w-0 flex-col rounded-[4px] border border-rule bg-surface p-5 shadow-atelier sm:p-6 lg:col-span-5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-gold">
                Preflight Telemetry
              </span>
              <h2 className="mt-1 font-serif text-[22px] font-medium leading-tight text-ink">
                Compliance Readiness
              </h2>
            </div>
            {familyFilter && (
              <button
                type="button"
                onClick={() => onSelectFamily(null)}
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-gold underline underline-offset-4"
              >
                Reset
              </button>
            )}
          </div>

          {/* Animated SVG Semi-Circle Arc */}
          <div className="relative mx-auto mt-3 flex w-full max-w-[260px] flex-col items-center">
            <svg
              viewBox="0 0 210 120"
              className="h-auto w-full overflow-visible"
              aria-label={`${displayLabel}: ${displayPct}%`}
            >
              {/* Track Arc */}
              <path
                d="M 21 104 A 84 84 0 0 1 189 104"
                fill="none"
                stroke="var(--border-rule)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Active Animated Arc */}
              <path
                d="M 21 104 A 84 84 0 0 1 189 104"
                fill="none"
                stroke={arcColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={semiCircumference}
                strokeDashoffset={dashOffset}
                style={{
                  transition:
                    "stroke-dashoffset 800ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease",
                }}
              />
              {/* Subtle Gold Reference Ticks */}
              <circle cx="21" cy="104" r="2.5" fill="var(--gold)" opacity="0.6" />
              <circle cx="189" cy="104" r="2.5" fill="var(--gold)" opacity="0.6" />
            </svg>

            <div className="-mt-12 text-center">
              <div className="font-serif text-[42px] font-medium leading-none tabular-nums text-ink">
                {displayPct}%
              </div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                {displayLabel}
              </div>
              <div className="mt-0.5 text-[11px] text-ink-secondary">
                {displaySub}
              </div>
            </div>
          </div>

          {/* 4 Tactile Interactive Rule-Family Progress Pills */}
          <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
            {ruleGroups.map((rf, idx) => {
              const active = familyFilter === rf.key;
              const widthPct = rf.count === 0 ? 0 : Math.max(12, Math.round((rf.count / total) * 100));
              return (
                <button
                  key={rf.key}
                  type="button"
                  data-rule-group={rf.key}
                  onMouseEnter={() => setHoveredFamily(rf.key)}
                  onMouseLeave={() => setHoveredFamily(null)}
                  onClick={() => onSelectFamily(active ? null : rf.key)}
                  className={`group min-w-0 rounded-[3px] border px-3.5 py-2.5 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                    active
                      ? "border-gold bg-gold-soft"
                      : "border-rule bg-elevated hover:border-gold/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] font-medium text-ink">
                      {rf.label}
                    </span>
                    <span
                      className="shrink-0 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums"
                      style={{
                        backgroundColor:
                          rf.count > 0 ? "var(--vermilion-soft)" : "var(--botanical-soft)",
                        color: rf.count > 0 ? "var(--vermilion)" : "var(--botanical)",
                      }}
                    >
                      {rf.count} {rf.count === 1 ? "SKU" : "SKUs"}
                    </span>
                  </div>
                  <div className="mt-2 h-[8px] w-full overflow-hidden rounded-[2px] bg-mat">
                    <div
                      className="h-full rounded-[2px] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        width: entered ? `${widthPct}%` : "0%",
                        transitionDelay: `${idx * 75}ms`,
                        backgroundColor: rf.count > 0 ? rf.color : "var(--botanical)",
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT: Interactive 5-Gate Release Pipeline Flow */}
        <div
          data-pipeline-flow="true"
          className="flex min-w-0 flex-col justify-between rounded-[4px] border border-rule bg-surface p-5 shadow-atelier sm:p-6 lg:col-span-7"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-gold">
                Sequential Sign-Off Flow
              </span>
              <h2 className="mt-1 font-serif text-[22px] font-medium leading-tight text-ink">
                5-Gate Release Pipeline
              </h2>
            </div>
            {gateFilter ? (
              <button
                type="button"
                onClick={() => onSelectGate(null)}
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-gold underline underline-offset-4"
              >
                Clear Gate Filter
              </button>
            ) : (
              <span className="font-mono text-[10px] text-ink-muted">
                Click any gate to filter proofs
              </span>
            )}
          </div>

          {/* Live Batch Proportion Bar */}
          <div className="mt-5 rounded-[3px] border border-rule bg-elevated p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              <span>Batch Distribution</span>
              <span className="tabular-nums text-ink">{artworks.length} Total Proofs</span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-[2px] bg-mat">
              <div
                className="h-full transition-all duration-700"
                style={{
                  width: entered ? `${Math.round(((artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length) / total) * 100)}%` : "0%",
                  backgroundColor: "var(--botanical)",
                }}
              />
              <div
                className="h-full transition-all duration-700"
                style={{
                  width: entered ? `${Math.round(((artworks.filter((a) => a.workflow_status.startsWith("PENDING_")).length) / total) * 100)}%` : "0%",
                  backgroundColor: "var(--gold)",
                }}
              />
              <div
                className="h-full transition-all duration-700"
                style={{
                  width: entered ? `${Math.round(((artworks.filter((a) => a.workflow_status === "CHANGES_REQUESTED").length) / total) * 100)}%` : "0%",
                  backgroundColor: "var(--vermilion)",
                }}
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[10px] tabular-nums text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: "var(--botanical)" }} />
                {artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length} Ready to Print
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: "var(--gold)" }} />
                {artworks.filter((a) => a.workflow_status.startsWith("PENDING_")).length} In Approval Queue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: "var(--vermilion)" }} />
                {artworks.filter((a) => a.workflow_status === "CHANGES_REQUESTED").length} Changes Requested
              </span>
            </div>
          </div>

          {/* Luminous Animated Flowing Track w/ 5 Gate Nodes */}
          <div className="relative mt-6 hidden items-center lg:flex">
            <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-mat">
              <div
                className="pipeline-flow-pulse absolute inset-y-0 w-1/3 rounded-full"
                style={{
                  background:
                    "linear-gradient(90deg, transparent 0%, var(--gold) 50%, transparent 100%)",
                }}
              />
            </div>
            <div className="pointer-events-none absolute inset-x-0 grid grid-cols-5">
              {gates.map((g) => (
                <div key={`node-${g.status}`} className="flex justify-center">
                  <span
                    className={`h-2.5 w-2.5 rounded-full border-2 border-surface ${
                      g.status === busiestStatus ? "live-square-breathe" : ""
                    }`}
                    style={{
                      backgroundColor:
                        g.status === busiestStatus
                          ? "var(--gold)"
                          : g.count > 0
                          ? "var(--pressblue)"
                          : "var(--botanical)",
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Interactive Station Cards */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:mt-4 lg:grid-cols-5">
            {gates.map((g, idx) => {
              const active = gateFilter === g.status;
              const isBusiest = g.status === busiestStatus;
              const pct = g.count === 0 ? 0 : Math.max(14, Math.round((g.count / total) * 100));

              return (
                <button
                  key={g.status}
                  type="button"
                  data-ledger-gate={g.status}
                  onClick={() => onSelectGate(active ? null : g.status)}
                  className={`group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-[3px] border p-3.5 text-left transition-all duration-200 hover:-translate-y-1 ${
                    active
                      ? "border-gold bg-gold-soft"
                      : isBusiest
                      ? "border-gold/70 bg-elevated"
                      : "border-rule bg-elevated hover:border-gold/50"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-medium text-ink-faint">
                        {g.code}
                      </span>
                      {isBusiest && (
                        <span
                          className="live-square-breathe h-[6px] w-[6px] shrink-0 rounded-full"
                          style={{ backgroundColor: "var(--gold)" }}
                          title="Most pending approvals"
                        />
                      )}
                    </div>
                    <div className="mt-3 font-serif text-[34px] font-medium leading-none tabular-nums text-ink">
                      {g.count}
                    </div>
                    <div className="mt-1.5 truncate text-[12px] font-medium text-ink-secondary">
                      {g.label}
                    </div>
                    <div
                      className="mt-1 min-h-[14px] font-mono text-[9px] uppercase tracking-[0.08em]"
                      style={{ color: isBusiest ? "var(--gold)" : "var(--ink-faint)" }}
                    >
                      {isBusiest ? "Most Pending" : g.count === 0 ? "Clear" : "Pending"}
                    </div>
                  </div>

                  {/* Animated Bottom Fill Meter */}
                  <div className="mt-4 h-[5px] w-full overflow-hidden rounded-[1px] bg-mat">
                    <div
                      className="h-full transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        width: entered ? `${pct}%` : "0%",
                        transitionDelay: `${100 + idx * 70}ms`,
                        backgroundColor: isBusiest
                          ? "var(--gold)"
                          : g.count > 0
                          ? "var(--pressblue)"
                          : "var(--botanical)",
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pipeline Footer Summary Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 text-[12px]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-2 text-ink-secondary">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--botanical)" }}
                />
                <span>
                  <strong className="font-mono text-ink">{cleanCount}</strong> clean proofs
                </span>
              </span>
              <span className="inline-flex items-center gap-2 text-ink-secondary">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--vermilion)" }}
                />
                <span>
                  <strong className="font-mono text-ink">{heldCount}</strong> with defects
                </span>
              </span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              No auto-approval bypass · Rule 4
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
