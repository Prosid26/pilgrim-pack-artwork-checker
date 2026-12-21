"use client";

import Link from "next/link";
import { useState } from "react";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import { preloadArtwork } from "@/lib/usePackGuardData";
import type { ArtworkSummary } from "@/lib/types";

const MICRO_TICKS: { key: RuleFamilyKey; label: string }[] = [
  { key: "master", label: "Master" },
  { key: "declarations", label: "Legal" },
  { key: "spelling_claims", label: "Copy" },
  { key: "legibility", label: "Font" },
];

export function PortfolioContactStrip({
  artworks,
}: {
  artworks: ArtworkSummary[];
}) {
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  if (artworks.length === 0) return null;

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-gold">
            Portfolio Index
          </span>
          <span className="font-mono text-[10px] text-ink-muted">
            {artworks.length} Active SKUs
          </span>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
          Master · Legal · Copy · Font
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {artworks.map((a) => {
          const isHovered = hoveredId === a.id;
          const statusWord =
            a.workflow_status === "READY_TO_PRINT"
              ? "Cleared"
              : a.issue_count > 0
              ? `${a.issue_count} ${a.issue_count === 1 ? "Flag" : "Flags"}`
              : `Gate 0${Math.min(5, Math.max(1, a.current_step))}`;
          const statusColor =
            a.workflow_status === "READY_TO_PRINT"
              ? "var(--botanical)"
              : a.issue_count > 0
              ? "var(--vermilion)"
              : "var(--pressblue)";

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
                data-contact-sku={a.code}
                className="group/tile block rounded-[3px] border border-rule bg-surface px-3 py-2.5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-gold/70 hover:bg-elevated focus:outline-none"
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-mono text-[11px] font-medium text-ink">
                    {a.code}
                  </span>
                  <span
                    className="font-mono text-[9px] uppercase tracking-[0.05em]"
                    style={{ color: statusColor }}
                  >
                    {statusWord}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1">
                  {MICRO_TICKS.map((t) => {
                    const flagged = artworkMatchesFamily(a, t.key);
                    return (
                      <span
                        key={t.key}
                        title={`${t.label}: ${flagged ? "Flagged" : "OK"}`}
                        className="h-[3.5px] rounded-[1px] transition-transform duration-150 ease-out group-hover/tile:scale-y-[1.4]"
                        style={{
                          backgroundColor: flagged
                            ? "var(--vermilion)"
                            : "var(--botanical)",
                          opacity: flagged ? 1 : 0.65,
                        }}
                      />
                    );
                  })}
                </div>
              </Link>

              {isHovered && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-56 -translate-x-1/2 rounded-[3px] border border-gold/50 bg-elevated p-3 shadow-atelier lg:block">
                  <div className="flex items-baseline justify-between gap-2 font-mono text-[10px] text-ink-muted">
                    <span>{a.code} · v{a.latest_version_number}</span>
                    <span style={{ color: statusColor }}>{statusWord}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 font-serif text-[14px] leading-snug text-ink">
                    {a.product_name}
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
