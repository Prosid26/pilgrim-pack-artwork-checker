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
    if (artworks.length === 0) return [];
    const list: TickerEvent[] = [];

    const cleared = artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length;
    list.push({
      id: "batch-status",
      label: `Batch Status · ${cleared} of ${artworks.length} proofs cleared for press`,
      tone: "botanical",
    });

    if (auditStatus) {
      list.push({
        id: "audit-status",
        label: auditStatus.valid
          ? `Audit Ledger · ${auditStatus.total_entries} SHA-256 entries verified intact`
          : `Audit Ledger · Chain alert at entry #${auditStatus.broken_at_seq}`,
        action: "audit",
        tone: auditStatus.valid ? "botanical" : "vermilion",
      });
    }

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
          label: `${a.code} · MRP font legibility & tax line flagged for revision`,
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
    return list;
  }, [artworks, auditStatus]);

  useEffect(() => {
    if (paused || events.length <= 1) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;

    const id = window.setInterval(() => {
      setIndex((i) => (i + 1) % events.length);
    }, 3500);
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
      className="border-b border-rule bg-surface/70"
    >
      <div className="mx-auto flex h-9 max-w-[1440px] items-center justify-between gap-3 overflow-hidden px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3 overflow-hidden">
          <div className="flex shrink-0 items-center gap-2 font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink-muted">
            <span
              className="live-square-breathe h-[5px] w-[5px] shrink-0"
              style={{ backgroundColor: "var(--botanical)" }}
            />
            <span className="hidden sm:inline">Live Pre-Press</span>
            <span className="sm:hidden">Live</span>
          </div>

          <span className="h-3 w-px shrink-0 bg-rule" />

          <button
            key={active.id}
            type="button"
            onClick={() => {
              if (active.action === "audit") onOpenAuditModal();
              else if (active.href) router.push(active.href);
            }}
            className="ticker-slide-in flex min-w-0 items-center gap-2 truncate text-left font-mono text-[11px] text-ink-secondary transition-colors hover:text-ink"
          >
            <span
              className="hidden h-1 w-1 shrink-0 sm:inline-block"
              style={{ backgroundColor: colorMap[active.tone] }}
            />
            <span className="truncate">{active.label}</span>
          </button>
        </div>

        <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-ink-faint sm:inline">
          {String((index % events.length) + 1).padStart(2, "0")}/
          {String(events.length).padStart(2, "0")}
        </span>
      </div>
    </div>
  );
}
