"use client";

import { useMemo, useState } from "react";
import {
  RULE_FAMILIES,
  artworkMatchesFamily,
  type RuleFamilyKey,
} from "@/lib/rules";
import type { ArtworkSummary } from "@/lib/types";

export function ComplianceRadialGauge({
  artworks,
  familyFilter,
  onSelectFamily,
}: {
  artworks: ArtworkSummary[];
  familyFilter: RuleFamilyKey | null;
  onSelectFamily: (family: RuleFamilyKey | null) => void;
}) {
  const [hoveredKey, setHoveredKey] = useState<RuleFamilyKey | null>(null);

  const total = Math.max(artworks.length, 1);

  const rings = useMemo(() => {
    const radii = [92, 76, 60, 44];
    return RULE_FAMILIES.map((rf, idx) => {
      const affected = artworks.filter((a) => artworkMatchesFamily(a, rf.key)).length;
      const clean = Math.max(0, artworks.length - affected);
      const passPct = artworks.length > 0 ? Math.round((clean / total) * 100) : 100;
      const r = radii[idx];
      const circ = 2 * Math.PI * r;
      const dashOffset = circ * (1 - passPct / 100);
      return { ...rf, r, circ, dashOffset, affected, clean, passPct };
    });
  }, [artworks, total]);

  const portfolioReadyPct = useMemo(() => {
    if (artworks.length === 0) return 0;
    const clean = artworks.filter((a) => a.issue_count === 0).length;
    return Math.round((clean / artworks.length) * 100);
  }, [artworks]);

  const focusedRing =
    rings.find((r) => r.key === (hoveredKey || familyFilter)) || null;

  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-2xl border border-hairline bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            Compliance Pillars
          </div>
          <h2 className="mt-1 text-base font-semibold tracking-[-0.02em] text-primary">
            Print-Readiness Gauge
          </h2>
        </div>
        {familyFilter && (
          <button
            type="button"
            onClick={() => onSelectFamily(null)}
            className="text-[11px] font-medium text-accent hover:underline"
          >
            Reset pillar
          </button>
        )}
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-between">
        {/* Concentric Multi-Ring SVG Radial Gauge */}
        <div className="relative h-[220px] w-[220px] shrink-0">
          <svg
            viewBox="0 0 220 220"
            className="h-full w-full -rotate-90"
            aria-label="Concentric print-readiness radial gauge"
          >
            {rings.map((ring) => {
              const isFocus =
                hoveredKey === ring.key || familyFilter === ring.key;
              const isDim =
                (hoveredKey !== null || familyFilter !== null) && !isFocus;
              return (
                <g
                  key={ring.key}
                  onMouseEnter={() => setHoveredKey(ring.key)}
                  onMouseLeave={() => setHoveredKey(null)}
                  onClick={() =>
                    onSelectFamily(familyFilter === ring.key ? null : ring.key)
                  }
                  className="cursor-pointer"
                >
                  {/* Track */}
                  <circle
                    cx="110"
                    cy="110"
                    r={ring.r}
                    fill="none"
                    stroke="var(--border-hairline)"
                    strokeWidth="9"
                    opacity={isDim ? 0.35 : 0.65}
                  />
                  {/* Arc */}
                  <circle
                    cx="110"
                    cy="110"
                    r={ring.r}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth={isFocus ? 11 : 9}
                    strokeLinecap="round"
                    strokeDasharray={ring.circ}
                    strokeDashoffset={ring.dashOffset}
                    opacity={isDim ? 0.25 : 1}
                    style={{
                      transition:
                        "stroke-dashoffset 550ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease, stroke-width 200ms ease",
                    }}
                  />
                </g>
              );
            })}
          </svg>

          {/* Center Dynamic Readout */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-2xl font-semibold tracking-[-0.03em] tabular-nums text-primary">
              {focusedRing ? `${focusedRing.passPct}%` : `${portfolioReadyPct}%`}
            </span>
            <span className="mt-0.5 max-w-[76px] text-[10px] font-medium uppercase leading-tight tracking-[0.08em] text-muted">
              {focusedRing ? focusedRing.shortLabel : "Clean"}
            </span>
            {focusedRing && (
              <span className="mt-0.5 font-mono text-[9px] tabular-nums text-caption">
                {focusedRing.affected} flagged
              </span>
            )}
          </div>
        </div>

        {/* Minimal Typographic Legend Rows */}
        <div className="w-full min-w-0 flex-1 space-y-1.5">
          {rings.map((ring) => {
            const active = familyFilter === ring.key;
            const hovered = hoveredKey === ring.key;
            return (
              <button
                key={ring.key}
                type="button"
                data-gauge-pillar={ring.key}
                onMouseEnter={() => setHoveredKey(ring.key)}
                onMouseLeave={() => setHoveredKey(null)}
                onClick={() =>
                  onSelectFamily(familyFilter === ring.key ? null : ring.key)
                }
                className={`flex min-h-[42px] w-full min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                  active
                    ? "border-accent bg-accent-soft"
                    : hovered
                    ? "border-hairline bg-subtle/80"
                    : "border-transparent hover:bg-subtle/50"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: ring.color }}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-primary">
                      {ring.label}
                    </div>
                    <div className="truncate font-mono text-[10px] tabular-nums text-muted">
                      {ring.passPct}% pass · {ring.clean}/{artworks.length}
                    </div>
                  </div>
                </div>
                <span
                  className="shrink-0 font-mono text-[12px] font-semibold tabular-nums"
                  style={{
                    color: ring.affected > 0 ? "var(--danger)" : "var(--pass)",
                  }}
                >
                  {ring.affected}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
