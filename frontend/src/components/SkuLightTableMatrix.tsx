"use client";

import Link from "next/link";
import { useState } from "react";
import { formatRoleLabel } from "@/lib/format";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import { preloadArtwork } from "@/lib/usePackGuardData";
import type { ArtworkSummary } from "@/lib/types";

const MICRO_PILLARS: { key: RuleFamilyKey; label: string }[] = [
  { key: "master", label: "Master" },
  { key: "declarations", label: "Legal" },
  { key: "spelling_claims", label: "Copy" },
  { key: "legibility", label: "Font" },
];

export function SkuLightTableMatrix({
  artworks,
}: {
  artworks: ArtworkSummary[];
}) {
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  if (artworks.length === 0) return null;

  return (
    <section className="rounded-2xl border border-hairline bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3.5">
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            SKU Light-Table Matrix
          </span>
          <span className="font-mono text-[10px] tabular-nums text-caption">
            {artworks.length} SKUs · Master / Legal / Copy / Font
          </span>
        </div>
        <div className="hidden items-center gap-3 text-[10px] text-muted sm:flex">
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: "var(--pass)" }} />
            Pass
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: "var(--danger)" }} />
            Flagged
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {artworks.map((a) => {
          const isHovered = hoveredId === a.id;
          const gateColor =
            a.workflow_status === "READY_TO_PRINT"
              ? "var(--pass)"
              : a.workflow_status === "CHANGES_REQUESTED"
              ? "var(--warn)"
              : "var(--info)";

          return (
            <div
              key={a.id}
              className="relative min-w-0"
              onMouseEnter={() => {
                setHoveredId(a.id);
                preloadArtwork(a.id);
              }}
              onMouseLeave={() => setHoveredId(null)}
            >
              <Link
                href={`/artworks/${a.id}`}
                data-matrix-sku={a.code}
                className="block rounded-lg border border-hairline bg-subtle/40 p-2.5 transition-all hover:border-accent/60 hover:bg-surface hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-semibold text-primary">
                    {a.code}
                  </span>
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: gateColor }}
                    title={
                      a.waiting_on_role
                        ? formatRoleLabel(a.waiting_on_role)
                        : a.workflow_status === "READY_TO_PRINT"
                        ? "Ready to Print"
                        : a.workflow_status
                    }
                  />
                </div>

                {/* 4 Pillar Micro-Bars */}
                <div className="mt-2 grid grid-cols-4 gap-1">
                  {MICRO_PILLARS.map((mp) => {
                    const failed = artworkMatchesFamily(a, mp.key);
                    return (
                      <span
                        key={mp.key}
                        title={`${mp.label}: ${failed ? "Flagged" : "Pass"}`}
                        className="h-1.5 rounded-full"
                        style={{
                          backgroundColor: failed
                            ? "var(--danger)"
                            : "var(--pass)",
                          opacity: failed ? 1 : 0.72,
                        }}
                      />
                    );
                  })}
                </div>
              </Link>

              {/* Floating Hover Preview Card (desktop only) */}
              {isHovered && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-52 -translate-x-1/2 rounded-xl border border-hairline bg-surface p-3 shadow-float lg:block">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold text-primary">
                      {a.code} · v{a.latest_version_number}
                    </span>
                    <span
                      className="font-mono text-[10px] font-medium"
                      style={{
                        color:
                          a.issue_count === 0
                            ? "var(--pass)"
                            : "var(--danger)",
                      }}
                    >
                      {a.issue_count === 0 ? "Clean" : `${a.issue_count} err`}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[12px] font-medium leading-snug text-primary">
                    {a.product_name}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted">
                    {a.workflow_status === "READY_TO_PRINT"
                      ? "Ready to Print"
                      : a.waiting_on_role
                      ? `Gate · ${formatRoleLabel(a.waiting_on_role)}`
                      : a.workflow_status}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
