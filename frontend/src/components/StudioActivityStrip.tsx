"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { formatRoleLabel } from "@/lib/format";
import type { ArtworkSummary, AuditVerifyResult } from "@/lib/types";

interface MarqueeItem {
  id: string;
  text: string;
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

  const items = useMemo<MarqueeItem[]>(() => {
    const list: MarqueeItem[] = [];

    if (artworks.length > 0) {
      const cleared = artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length;
      const held = artworks.filter((a) => a.issue_count > 0).length;
      list.push({
        id: "batch-summary",
        text: `BATCH · ${cleared} CLEARED / ${held} HELD OF ${artworks.length} PROOFS`,
        tone: "botanical",
      });
    }

    if (auditStatus) {
      list.push({
        id: "audit-ledger",
        text: auditStatus.valid
          ? `AUDIT LEDGER · ${auditStatus.total_entries} SHA-256 ENTRIES VERIFIED`
          : `AUDIT LEDGER · ALERT AT ENTRY #${auditStatus.broken_at_seq}`,
        action: "audit",
        tone: auditStatus.valid ? "botanical" : "vermilion",
      });
    }

    for (const a of artworks) {
      if (a.issue_count > 0) {
        list.push({
          id: `flag-${a.id}`,
          text: `${a.code} · ${a.issue_count} ${a.issue_count === 1 ? "FLAG" : "FLAGS"} · ${a.product_name.toUpperCase()}`,
          href: `/artworks/${a.id}`,
          tone: "vermilion",
        });
      } else if (a.latest_version_number > 1) {
        list.push({
          id: `rev-${a.id}`,
          text: `${a.code} v${a.latest_version_number} · AWAITING ${formatRoleLabel(a.waiting_on_role).toUpperCase()}`,
          href: `/artworks/${a.id}`,
          tone: "pressblue",
        });
      } else if (a.workflow_status === "READY_TO_PRINT") {
        list.push({
          id: `ok-${a.id}`,
          text: `${a.code} · CLEARED FOR PRESS · ${a.product_name.toUpperCase()}`,
          href: `/artworks/${a.id}`,
          tone: "botanical",
        });
      } else {
        list.push({
          id: `gate-${a.id}`,
          text: `${a.code} · ${formatRoleLabel(a.waiting_on_role).toUpperCase()} · ${a.product_name.toUpperCase()}`,
          href: `/artworks/${a.id}`,
          tone: "pressblue",
        });
      }
    }

    return list;
  }, [artworks, auditStatus]);

  if (items.length === 0) return null;

  const colorMap: Record<MarqueeItem["tone"], string> = {
    botanical: "var(--botanical)",
    vermilion: "var(--vermilion)",
    pressblue: "var(--pressblue)",
    ochre: "var(--ochre)",
  };

  const renderTrack = (prefix: string) =>
    items.map((item) => (
      <span key={`${prefix}-${item.id}`} className="inline-flex items-center">
        <button
          type="button"
          onClick={() => {
            if (item.action === "audit") onOpenAuditModal();
            else if (item.href) router.push(item.href);
          }}
          className="inline-flex items-center gap-2 whitespace-nowrap px-4 font-mono text-[10px] font-medium tracking-[0.1em] text-ink-secondary transition-colors hover:text-ink"
        >
          <span
            className="h-[5px] w-[5px] shrink-0"
            style={{ backgroundColor: colorMap[item.tone] }}
          />
          <span>{item.text}</span>
        </button>
        <span aria-hidden="true" className="text-ink-faint">
          —
        </span>
      </span>
    ));

  return (
    <div
      data-live-marquee="true"
      className="marquee-wrap relative flex h-9 items-center overflow-hidden border-b border-rule bg-surface"
    >
      {/* Left Fixed Label */}
      <div className="z-10 flex h-full shrink-0 items-center gap-2 border-r border-rule bg-surface px-3 font-mono text-[9px] font-medium uppercase tracking-[0.14em] text-ink sm:px-5">
        <span
          className="live-square-breathe h-[5px] w-[5px] shrink-0"
          style={{ backgroundColor: "var(--botanical)" }}
        />
        <span className="hidden sm:inline">Live Press Wire</span>
        <span className="sm:hidden">Live</span>
      </div>

      {/* Seamless Infinite Dual Track */}
      <div className="min-w-0 flex-1 overflow-hidden">
        <div className="marquee-track" data-marquee-track="true">
          <div className="flex shrink-0 items-center">{renderTrack("a")}</div>
          <div className="flex shrink-0 items-center" aria-hidden="true">
            {renderTrack("b")}
          </div>
        </div>
      </div>
    </div>
  );
}
