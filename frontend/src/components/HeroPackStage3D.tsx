"use client";

import { useMemo, useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import type { ArtworkSummary, DashboardStats, User } from "@/lib/types";

interface SpatialPin {
  id: string;
  label: string;
  family: RuleFamilyKey;
  top: string;
  side: "left" | "right";
  face: "front" | "back";
}

const SPATIAL_PINS: SpatialPin[] = [
  {
    id: "master",
    label: "Product Master",
    family: "master",
    top: "18%",
    side: "left",
    face: "front",
  },
  {
    id: "spelling",
    label: "Spelling & Claims",
    family: "spelling_claims",
    top: "66%",
    side: "left",
    face: "front",
  },
  {
    id: "legibility",
    label: "MRP & Net Vol",
    family: "legibility",
    top: "26%",
    side: "right",
    face: "back",
  },
  {
    id: "declarations",
    label: "Legal / BIS",
    family: "declarations",
    top: "74%",
    side: "right",
    face: "back",
  },
];

export function HeroPackStage3D({
  artworks,
  stats,
  activeUser,
  myActionCount,
  myActionActive,
  familyFilter,
  onToggleMyAction,
  onSelectFamily,
  onFilterKpi,
  activeChip,
  isLoading,
}: {
  artworks: ArtworkSummary[];
  stats?: DashboardStats;
  activeUser: User | null;
  myActionCount: number;
  myActionActive: boolean;
  familyFilter: RuleFamilyKey | null;
  onToggleMyAction: () => void;
  onSelectFamily: (family: RuleFamilyKey) => void;
  onFilterKpi: (chip: "ready" | "errors" | "in_review" | "all") => void;
  activeChip: string;
  isLoading: boolean;
}) {
  // Prefer spotlighting visually interesting SKUs: A01, A02, A07, A11
  const spotlightCandidates = useMemo(() => {
    const preferred = ["A01", "A02", "A07", "A11"];
    const picked: ArtworkSummary[] = [];
    for (const code of preferred) {
      const found = artworks.find((a) => a.code === code);
      if (found) picked.push(found);
    }
    if (picked.length < 4) {
      for (const a of artworks) {
        if (!picked.some((p) => p.id === a.id)) picked.push(a);
        if (picked.length >= 4) break;
      }
    }
    return picked;
  }, [artworks]);

  const [selectedCode, setSelectedCode] = useState<string>("A01");
  const [flipped, setFlipped] = useState(false);
  const [tilt, setTilt] = useState({ rx: 4, ry: -14 });
  const dragRef = useRef<{ active: boolean; x: number; y: number; rx: number; ry: number }>({
    active: false,
    x: 0,
    y: 0,
    rx: 4,
    ry: -14,
  });

  const activeArtwork =
    spotlightCandidates.find((a) => a.code === selectedCode) ||
    spotlightCandidates[0] ||
    null;

  const readinessPct = useMemo(() => {
    if (artworks.length === 0) return 0;
    const clean = artworks.filter((a) => a.issue_count === 0).length;
    return Math.round((clean / artworks.length) * 100);
  }, [artworks]);

  const inReviewCount = artworks.filter((a) =>
    a.workflow_status.startsWith("PENDING_")
  ).length;
  const readyCount = stats?.ready_to_print ?? artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length;
  const blockedCount = stats?.failed_checks ?? artworks.filter((a) => a.auto_check_status === "AUTO_FAIL").length;

  const familyCounts = useMemo(() => {
    const map: Record<RuleFamilyKey, number> = {
      master: 0,
      declarations: 0,
      spelling_claims: 0,
      legibility: 0,
    };
    for (const a of artworks) {
      for (const k of Object.keys(map) as RuleFamilyKey[]) {
        if (artworkMatchesFamily(a, k)) map[k] += 1;
      }
    }
    return map;
  }, [artworks]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      setTilt({
        rx: Math.max(-20, Math.min(20, dragRef.current.rx - dy * 0.18)),
        ry: Math.max(-180, Math.min(180, dragRef.current.ry + dx * 0.35)),
      });
      return;
    }
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    const baseY = flipped ? 180 : 0;
    setTilt({
      rx: Math.max(-12, Math.min(12, -ny * 18)),
      ry: baseY + nx * 24 - (flipped ? -14 : 14),
    });
  };

  const handlePointerLeave = () => {
    dragRef.current.active = false;
    setTilt({ rx: 4, ry: flipped ? 166 : -14 });
  };

  const handleFlip = () => {
    setFlipped((prev) => {
      const next = !prev;
      setTilt({ rx: 4, ry: next ? 166 : -14 });
      return next;
    });
  };

  const actionText = !activeUser
    ? "Loading reviewer context…"
    : activeUser.role === "DESIGNER"
    ? `${myActionCount} ${myActionCount === 1 ? "pack requires" : "packs require"} defect resolution or v2 upload.`
    : myActionCount > 0
    ? `${myActionCount} ${myActionCount === 1 ? "pack is" : "packs are"} awaiting ${activeUser.step_label}.`
    : `All gates clear for ${activeUser.step_label}.`;

  // Box dimensions (desktop/mobile safe)
  const faceW = 196;
  const faceH = 264;
  const depth = 46;

  return (
    <section className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Editorial Column */}
        <div className="flex min-w-0 flex-col justify-between gap-6 p-6 sm:p-8 lg:col-span-6 lg:border-r lg:border-hairline lg:p-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                Pilgrim Quality Studio
              </span>
              <span className="h-3 w-px bg-hairline" />
              <span className="font-mono text-[11px] tabular-nums text-accent">
                {isLoading ? "—" : `${readinessPct}% Clean Batch`}
              </span>
            </div>

            <h1 className="mt-4 text-3xl font-semibold leading-[1.1] tracking-[-0.03em] text-primary sm:text-4xl lg:text-[42px]">
              Print-Ready Packaging Intelligence
            </h1>

            <p className="mt-3 max-w-lg text-[14px] leading-relaxed text-secondary">
              Automated vision inspection, pixel-accurate legibility verification,
              and tamper-evident five-stage release sign-offs for every cosmetic SKU.
            </p>

            {/* Plain-text Role Action Queue Prompt */}
            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-caption">
                  Queue · {activeUser?.name || "Reviewer"}
                </div>
                <p className="mt-0.5 text-[13px] font-medium text-primary">
                  {actionText}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleMyAction}
                className={`min-h-[38px] shrink-0 rounded-full px-4 text-[12px] font-semibold transition-colors ${
                  myActionActive
                    ? "bg-accent text-accent-fg"
                    : "border border-hairline bg-subtle text-primary hover:bg-accent-soft hover:text-accent"
                }`}
              >
                {myActionActive ? "Showing My Queue" : "Filter My Queue"}
              </button>
            </div>
          </div>

          {/* 4 Ultra-Clean Inline Hairline KPIs (Zero Icons) */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-hairline pt-6 sm:grid-cols-4">
            {[
              {
                id: "ready" as const,
                label: "Ready to Print",
                value: isLoading ? "—" : readyCount,
                color: "var(--pass)",
                active: activeChip === "ready",
              },
              {
                id: "errors" as const,
                label: "Blocked SKUs",
                value: isLoading ? "—" : blockedCount,
                color: "var(--danger)",
                active: activeChip === "errors",
              },
              {
                id: "in_review" as const,
                label: "In Pipeline",
                value: isLoading ? "—" : inReviewCount,
                color: "var(--info)",
                active: activeChip === "in_review",
              },
              {
                id: "all" as const,
                label: "Avg Turnaround",
                value: stats ? formatDuration(stats.avg_turnaround_seconds) : "—",
                color: "var(--text-primary)",
                active: false,
              },
            ].map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={() => onFilterKpi(kpi.id)}
                className={`group min-w-0 text-left focus:outline-none ${
                  kpi.active ? "opacity-100" : "opacity-90 hover:opacity-100"
                }`}
              >
                <div
                  className="text-2xl font-semibold tracking-[-0.02em] tabular-nums transition-colors"
                  style={{ color: kpi.active ? kpi.color : "var(--text-primary)" }}
                >
                  {kpi.value}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-muted group-hover:text-primary">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: kpi.color }}
                  />
                  <span className="truncate">{kpi.label}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Interactive 3D Carton Stage */}
        <div
          className="studio-hero-spotlight relative flex min-w-0 flex-col items-center justify-between gap-4 bg-subtle/40 px-4 py-6 sm:px-6 lg:col-span-6 lg:py-7"
        >
          {/* Top Stage Caption + Flip Control */}
          <div className="flex w-full items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-mono font-semibold text-primary">
                {activeArtwork?.code || "—"}
              </span>
              <span className="truncate text-muted">
                {activeArtwork?.product_name || "3D Inspection Stage"}
              </span>
            </div>
            <button
              type="button"
              onClick={handleFlip}
              className="min-h-[32px] shrink-0 rounded-full border border-hairline bg-surface px-3 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-secondary transition-colors hover:bg-subtle hover:text-primary"
            >
              {flipped ? "Flip to Front" : "Flip to Back"}
            </button>
          </div>

          {/* 3D Perspective Viewport (bounded, zero mobile overflow) */}
          <div
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest("button")) return;
              dragRef.current = {
                active: true,
                x: e.clientX,
                y: e.clientY,
                rx: tilt.rx,
                ry: tilt.ry,
              };
            }}
            onPointerUp={() => {
              dragRef.current.active = false;
            }}
            className="relative flex h-[320px] w-full max-w-[460px] items-center justify-center select-none touch-none sm:h-[340px]"
            style={{ perspective: "1100px" }}
          >
            {/* Floating Spatial Callout Pins (kept safely inside stage bounds) */}
            {SPATIAL_PINS.map((pin) => {
              const count = familyCounts[pin.family];
              const isActive = familyFilter === pin.family;
              const isWarning = count > 0;
              return (
                <button
                  key={pin.id}
                  type="button"
                  data-3d-pin={pin.id}
                  onClick={() => onSelectFamily(pin.family)}
                  style={{ top: pin.top }}
                  className={`absolute z-20 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium shadow-card backdrop-blur-md transition-all focus:outline-none ${
                    pin.side === "left" ? "left-0 sm:left-1" : "right-0 sm:right-1"
                  } ${
                    isActive
                      ? "border-accent bg-accent text-accent-fg scale-105"
                      : "border-hairline bg-surface/90 text-primary hover:border-accent/60"
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: isActive
                        ? "var(--accent-fg)"
                        : isWarning
                        ? "var(--danger)"
                        : "var(--pass)",
                    }}
                  />
                  <span className="hidden whitespace-nowrap sm:inline">{pin.label}</span>
                  <span className="whitespace-nowrap sm:hidden">
                    {pin.label.split(" ")[0]}
                  </span>
                  <span className="font-mono tabular-nums opacity-75">
                    {count}
                  </span>
                </button>
              );
            })}

            {/* 3D Carton Group */}
            <div className="carton-idle-float relative mx-auto scale-[0.84] sm:scale-100">
              <div
                style={{
                  width: `${faceW}px`,
                  height: `${faceH}px`,
                  transformStyle: "preserve-3d",
                  transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                  transition: dragRef.current.active
                    ? "none"
                    : "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
                className="relative"
              >
                {/* Front Face (left half of flat pack PNG) */}
                <div
                  style={{
                    width: `${faceW}px`,
                    height: `${faceH}px`,
                    transform: `translateZ(${depth / 2}px)`,
                    backfaceVisibility: "hidden",
                  }}
                  className="absolute inset-0 overflow-hidden rounded-[6px] border border-hairline bg-surface shadow-card"
                >
                  {activeArtwork ? (
                    <img
                      src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                      alt={`${activeArtwork.code} front panel`}
                      draggable={false}
                      className="h-full w-full object-cover object-left"
                    />
                  ) : (
                    <div className="skeleton-shimmer h-full w-full" />
                  )}
                  {/* Optical laser scan sweep */}
                  <div className="optical-scan-beam pointer-events-none absolute inset-x-0 top-0 h-[10%]">
                    <div
                      className="h-[2px] w-full"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent, var(--accent), transparent)",
                        boxShadow: "0 0 14px var(--accent)",
                      }}
                    />
                    <div
                      className="h-full w-full opacity-15"
                      style={{
                        background:
                          "linear-gradient(180deg, var(--accent), transparent)",
                      }}
                    />
                  </div>
                </div>

                {/* Back Face (right half of flat pack PNG) */}
                <div
                  style={{
                    width: `${faceW}px`,
                    height: `${faceH}px`,
                    transform: `rotateY(180deg) translateZ(${depth / 2}px)`,
                    backfaceVisibility: "hidden",
                  }}
                  className="absolute inset-0 overflow-hidden rounded-[6px] border border-hairline bg-surface shadow-card"
                >
                  {activeArtwork ? (
                    <img
                      src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                      alt={`${activeArtwork.code} back panel`}
                      draggable={false}
                      className="h-full w-full object-cover object-right"
                    />
                  ) : (
                    <div className="skeleton-shimmer h-full w-full" />
                  )}
                  <div className="optical-scan-beam pointer-events-none absolute inset-x-0 top-0 h-[10%]">
                    <div
                      className="h-[2px] w-full"
                      style={{
                        background:
                          "linear-gradient(90deg, transparent, var(--accent), transparent)",
                        boxShadow: "0 0 14px var(--accent)",
                      }}
                    />
                  </div>
                </div>

                {/* Right Spine */}
                <div
                  style={{
                    width: `${depth}px`,
                    height: `${faceH}px`,
                    left: `${faceW / 2 - depth / 2}px`,
                    transform: `rotateY(90deg) translateZ(${faceW / 2}px)`,
                    backgroundColor: "var(--carton-side)",
                  }}
                  className="absolute top-0 flex items-center justify-center border border-hairline"
                >
                  <span
                    className="font-mono text-[9px] uppercase tracking-[0.22em] text-muted whitespace-nowrap"
                    style={{ writingMode: "vertical-rl" }}
                  >
                    {activeArtwork ? `${activeArtwork.code} · v${activeArtwork.latest_version_number} · PILGRIM` : "PILGRIM"}
                  </span>
                </div>

                {/* Left Spine */}
                <div
                  style={{
                    width: `${depth}px`,
                    height: `${faceH}px`,
                    left: `${faceW / 2 - depth / 2}px`,
                    transform: `rotateY(-90deg) translateZ(${faceW / 2}px)`,
                    backgroundColor: "var(--carton-side)",
                  }}
                  className="absolute top-0 flex items-center justify-center border border-hairline"
                >
                  <span
                    className="font-mono text-[9px] uppercase tracking-[0.22em] text-muted whitespace-nowrap"
                    style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                  >
                    {activeArtwork ? `PACKGUARD · ${activeArtwork.product_code || activeArtwork.code}` : "PACKGUARD"}
                  </span>
                </div>

                {/* Top Flap */}
                <div
                  style={{
                    width: `${faceW}px`,
                    height: `${depth}px`,
                    top: `${faceH / 2 - depth / 2}px`,
                    transform: `rotateX(90deg) translateZ(${faceH / 2}px)`,
                    backgroundColor: "var(--carton-top)",
                  }}
                  className="absolute left-0 border border-hairline"
                />
              </div>

              {/* Soft Studio Floor Shadow */}
              <div
                className="mx-auto mt-4 h-4 w-[170px] rounded-full blur-xl"
                style={{ backgroundColor: "var(--carton-shadow)" }}
              />
            </div>
          </div>

          {/* Spotlight SKU Selector Strip */}
          <div className="flex w-full max-w-[420px] items-center justify-center gap-2 overflow-x-auto pb-0.5">
            {spotlightCandidates.map((item) => {
              const selected = activeArtwork?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-stage-sku={item.code}
                  onClick={() => setSelectedCode(item.code)}
                  className={`flex min-h-[42px] shrink-0 items-center gap-2 rounded-lg border px-2 py-1 text-left transition-all ${
                    selected
                      ? "border-accent bg-surface shadow-card"
                      : "border-hairline bg-surface/60 opacity-75 hover:opacity-100"
                  }`}
                >
                  <img
                    src={resolveAssetUrl(item.thumbnail_url)}
                    alt={item.code}
                    className="h-7 w-9 rounded-[3px] object-cover bg-subtle"
                  />
                  <div className="leading-tight">
                    <div className="font-mono text-[10px] font-semibold text-primary">
                      {item.code}
                    </div>
                    <div className="font-mono text-[9px] text-muted">
                      {item.issue_count === 0 ? "Clean" : `${item.issue_count} err`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
