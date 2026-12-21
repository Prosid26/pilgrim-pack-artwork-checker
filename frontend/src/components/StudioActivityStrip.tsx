"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatRoleLabel } from "@/lib/format";
import type { ArtworkSummary, AuditVerifyResult } from "@/lib/types";

interface TickerEvent {
  id: string;
  label: string;
  href?: string;
  action?: "audit";
  tone: "botanical" | "vermilion" | "pressblue" | "ochre";
}

export function StudioActivityStrip({
  artworks,
  auditStatus,
  onOpenAuditModal,
}: {
  artworks: ArtworkSummary[];
  auditStatus?: AuditVerifyResult | null;
  onOpenAuditModal: () => void;
}) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const events = useMemo<TickerEvent[]>(() => {
    const list: TickerEvent[] = [];

    if (auditStatus) {
      list.push({
        id: "audit-status",
        label: auditStatus.valid
          ? `Audit Ledger · ${auditStatus.total_entries} SHA-256 entries verified intact`
          : `Audit Ledger · Integrity alert at entry #${auditStatus.broken_at_seq}`,
        action: "audit",
        tone: auditStatus.valid ? "botanical" : "vermilion",
      });
    }

    if (artworks.length > 0) {
      const cleared = artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length;
      const held = artworks.filter((a) => a.issue_count > 0).length;
      list.push({
        id: "batch-status",
        label: `Batch Status · ${cleared} cleared for press · ${held} held for revision`,
        tone: "botanical",
      });

      for (const a of artworks) {
        if (a.code === "A07" && a.issue_count > 0) {
          list.push({
            id: "a07",
            label: `${a.code} · ${a.issue_count} preflight spelling defects flagged (${a.product_name})`,
            href: `/artworks/${a.id}`,
            tone: "vermilion",
          });
        } else if (a.latest_version_number > 1) {
          list.push({
            id: `rev-${a.id}`,
            label: `${a.code} v${a.latest_version_number} · Revised proof awaiting ${formatRoleLabel(a.waiting_on_role)}`,
            href: `/artworks/${a.id}`,
            tone: "pressblue",
          });
        } else if (a.code === "A11" && a.issue_count > 0) {
          list.push({
            id: "a11",
            label: `${a.code} · MRP type legibility & tax line flagged`,
            href: `/artworks/${a.id}`,
            tone: "vermilion",
          });
        } else if (a.workflow_status === "PENDING_REGULATORY") {
          list.push({
            id: `reg-${a.id}`,
            label: `${a.code} · Awaiting Regulatory sign-off (${a.product_name})`,
            href: `/artworks/${a.id}`,
            tone: "pressblue",
          });
        } else if (a.workflow_status === "PENDING_QUALITY") {
          list.push({
            id: `qa-${a.id}`,
            label: `${a.code} · Awaiting Quality sign-off (${a.product_name})`,
            href: `/artworks/${a.id}`,
            tone: "pressblue",
          });
        }
      }
    }

    return list;
  }, [artworks, auditStatus]);

  useEffect(() => {
    if (paused || events.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % events.length);
    }, 3000);
    return () => window.clearInterval(id);
  }, [paused, events.length]);

  if (events.length === 0) return null;

  const active = events[index % events.length];
  const colorMap: Record<TickerEvent["tone"], string> = {
    botanical: "var(--botanical)",
    vermilion: "var(--vermilion)",
    pressblue: "var(--pressblue)",
    ochre: "var(--ochre)",
  };

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="relative border-b border-rule bg-surface"
    >
      <div className="mx-auto flex h-9 max-w-[1440px] items-center justify-between gap-3 overflow-hidden px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3 overflow-hidden">
          <div className="flex shrink-0 items-center gap-2 font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink">
            <span
              className="live-square-breathe h-[6px] w-[6px] shrink-0"
              style={{ backgroundColor: "var(--botanical)" }}
            />
            <span className="hidden sm:inline">Live Pre-Press</span>
            <span className="sm:hidden">Live</span>
          </div>

          <span className="h-3 w-px shrink-0 bg-rule" />

          <button
            key={active.id}
            type="button"
            data-activity-event="true"
            onClick={() => {
              if (active.action === "audit") onOpenAuditModal();
              else if (active.href) router.push(active.href);
            }}
            className="ticker-slide-in flex min-w-0 items-center gap-2 truncate text-left font-mono text-[11px] font-medium text-ink transition-colors hover:underline underline-offset-4"
          >
            <span
              className="hidden h-1.5 w-1.5 shrink-0 sm:inline-block"
              style={{ backgroundColor: colorMap[active.tone] }}
            />
            <span className="truncate">{active.label}</span>
          </button>
        </div>

        <div className="hidden shrink-0 items-center gap-3 font-mono text-[10px] tabular-nums text-ink-muted sm:flex">
          {(active.href || active.action) && (
            <button
              type="button"
              onClick={() => {
                if (active.action === "audit") onOpenAuditModal();
                else if (active.href) router.push(active.href);
              }}
              className="uppercase tracking-[0.06em] text-ink underline decoration-rule underline-offset-2 hover:decoration-ink"
            >
              {active.action === "audit" ? "Verify →" : "Inspect →"}
            </button>
          )}
          <span>
            {String((index % events.length) + 1).padStart(2, "0")}/
            {String(events.length).padStart(2, "0")}
          </span>
        </div>
      </div>

      {/* Live 3.0s progress rule along bottom edge */}
      {!paused && events.length > 1 && (
        <div
          key={`prog-${index}`}
          aria-hidden="true"
          className="ticker-progress-bar pointer-events-none absolute bottom-0 left-0 h-[1.5px] w-full"
          style={{ backgroundColor: colorMap[active.tone], opacity: 0.65 }}
        />
      )}
    </div>
  );
}
