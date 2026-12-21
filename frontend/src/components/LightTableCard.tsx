"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { formatDuration, formatRoleLabel } from "@/lib/format";
import { preloadArtwork } from "@/lib/usePackGuardData";
import type { ArtworkSummary } from "@/lib/types";
import { StepDots } from "@/components/StatusBadge";

export function LightTableCard({
  item,
  highlight,
}: {
  item: ArtworkSummary;
  highlight: boolean;
}) {
  const cardRef = useRef<HTMLAnchorElement>(null);
  const [styleState, setStyleState] = useState({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
    hover: false,
  });

  const handleMove = (e: React.PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    setStyleState({
      rx: (0.5 - py) * 7, // max ~3.5deg
      ry: (px - 0.5) * 8, // max ~4deg
      gx: px * 100,
      gy: py * 100,
      hover: true,
    });
  };

  const handleLeave = () => {
    setStyleState((s) => ({ ...s, rx: 0, ry: 0, hover: false }));
  };

  const statusDotColor =
    item.workflow_status === "READY_TO_PRINT"
      ? "var(--pass)"
      : item.workflow_status === "CHANGES_REQUESTED"
      ? "var(--warn)"
      : item.issue_count > 0
      ? "var(--danger)"
      : "var(--info)";

  const statusLabel =
    item.workflow_status === "READY_TO_PRINT"
      ? "Ready to Print"
      : item.issue_count > 0
      ? `${item.issue_count} ${item.issue_count === 1 ? "Defect" : "Defects"}`
      : item.waiting_on_role
      ? `${formatRoleLabel(item.waiting_on_role)}`
      : "Clean";

  return (
    <Link
      ref={cardRef}
      href={`/artworks/${item.id}`}
      onMouseEnter={() => preloadArtwork(item.id)}
      onFocus={() => preloadArtwork(item.id)}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transform: `perspective(900px) rotateX(${styleState.rx}deg) rotateY(${styleState.ry}deg) translateZ(0)`,
        transition: styleState.hover
          ? "transform 90ms linear, box-shadow 180ms ease"
          : "transform 320ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease",
        willChange: "transform",
      }}
      className={`group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-surface shadow-card hover:shadow-float focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
        highlight ? "border-info/50" : "border-hairline hover:border-muted/40"
      }`}
    >
      {/* Subtle cursor-tracking studio specular sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        style={{
          opacity: styleState.hover ? 1 : 0,
          background: `radial-gradient(280px circle at ${styleState.gx}% ${styleState.gy}%, var(--sheen-color), transparent 65%)`,
        }}
      />

      {/* Full-bleed matte artwork preview */}
      <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-hairline bg-subtle/75 p-3">
        <img
          src={resolveAssetUrl(item.thumbnail_url)}
          alt={`${item.code} ${item.product_name}`}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span className="rounded border border-hairline bg-surface/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary backdrop-blur-sm">
            {item.code}
          </span>
          <span className="rounded border border-hairline bg-surface/95 px-1.5 py-0.5 font-mono text-[10px] text-muted backdrop-blur-sm">
            v{item.latest_version_number}
          </span>
        </div>
      </div>

      {/* Editorial footer (Zero decorative icons) */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
        <div className="min-w-0">
          <h3 className="line-clamp-2 text-[14px] font-semibold leading-snug tracking-[-0.01em] text-primary group-hover:text-accent">
            {item.product_name}
          </h3>
          <p className="mt-1 truncate font-mono text-[10px] tabular-nums text-muted">
            {item.waiting_on_role
              ? `Wait · ${formatRoleLabel(item.waiting_on_role)} · ${formatDuration(item.waiting_seconds)}`
              : item.workflow_status === "READY_TO_PRINT"
              ? "Press-released"
              : "—"}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-secondary">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: statusDotColor }}
            />
            <span className="truncate">{statusLabel}</span>
          </span>
          <StepDots
            completedSteps={item.completed_steps}
            workflowStatus={item.workflow_status}
            showCount={false}
            variant="bars"
          />
        </div>
      </div>
    </Link>
  );
}
