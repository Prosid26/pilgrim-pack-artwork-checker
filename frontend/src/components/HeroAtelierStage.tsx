"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useArtworkDetail } from "@/lib/usePackGuardData";
import { useCountUp } from "@/lib/useCountUp";
import type { ArtworkSummary } from "@/lib/types";

const LOUPE_SIZE = 148;
const LOUPE_ZOOM = 2.2;

type PanelSide = "front" | "back";

interface InspectStop {
  id: string;
  panel: PanelSide;
  bbox: [number, number, number, number] | null;
  ruleId: string;
  label: string;
  found: string;
  expected: string;
  tone: "vermilion" | "ochre" | "botanical";
}

const DEFAULT_STOPS: InspectStop[] = [
  {
    id: "zone-title",
    panel: "front",
    bbox: [228, 52, 320, 430],
    ruleId: "Rule 1.1",
    label: "Product Name",
    found: "Front panel copy",
    expected: "Matches product master",
    tone: "botanical",
  },
  {
    id: "zone-ingredients",
    panel: "back",
    bbox: [174, 544, 212, 912],
    ruleId: "Rule 1.11",
    label: "Ingredients",
    found: "INCI sequence",
    expected: "Exact ordered list",
    tone: "botanical",
  },
  {
    id: "zone-decl",
    panel: "back",
    bbox: [309, 546, 441, 941],
    ruleId: "Rule 2.1",
    label: "MRP & Net Qty",
    found: "Declaration block",
    expected: "Font ratio ≥ 0.80×",
    tone: "botanical",
  },
];

export function HeroAtelierStage({
  artworks,
  isLoading,
  statsAvgSeconds,
  roleNotice,
  activeMetricTab,
  onSelectMetric,
  onUploadProof,
  onInspectDefective,
}: {
  artworks: ArtworkSummary[];
  isLoading: boolean;
  statsAvgSeconds: number | null;
  roleNotice: string;
  activeMetricTab: "all" | "my_queue" | "held" | "in_signoff" | "cleared";
  onSelectMetric: (tab: "all" | "held" | "in_signoff" | "cleared") => void;
  onUploadProof: () => void;
  onInspectDefective: () => void;
}) {
  // Always prioritize defective SKUs first so real defect callouts show immediately
  const filmstrip = useMemo(() => {
    const preferred = ["A07", "A11", "A02", "A01"];
    const picked: ArtworkSummary[] = [];
    for (const code of preferred) {
      const f = artworks.find((a) => a.code === code);
      if (f) picked.push(f);
    }
    if (picked.length < 4) {
      for (const a of artworks) {
        if (!picked.some((p) => p.id === a.id)) picked.push(a);
        if (picked.length >= 4) break;
      }
    }
    return picked;
  }, [artworks]);

  const [selectedCode, setSelectedCode] = useState("A07");
  const [flipped, setFlipped] = useState(false);
  const [manualFlipPaused, setManualFlipPaused] = useState(false);
  const [stageHovered, setStageHovered] = useState(false);
  // Optional 2.2x optical loupe — strictly OFF by default
  const [loupeEnabled, setLoupeEnabled] = useState(false);
  const [pointerActive, setPointerActive] = useState(false);
  const [tapZoomed, setTapZoomed] = useState(false);
  const [stopIdx, setStopIdx] = useState(0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [lensSize, setLensSize] = useState(LOUPE_SIZE);

  const stageRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncSize = () => {
      setLensSize(window.innerWidth < 640 ? 96 : LOUPE_SIZE);
    };
    syncSize();
    window.addEventListener("resize", syncSize);
    return () => window.removeEventListener("resize", syncSize);
  }, []);

  const activeArtwork =
    filmstrip.find((a) => a.code === selectedCode) || filmstrip[0] || null;

  const { data: activeDetail } = useArtworkDetail(activeArtwork?.id ?? null);

  const inspectStops = useMemo<InspectStop[]>(() => {
    const versions = activeDetail?.versions || [];
    const latest = versions[versions.length - 1];
    const findings = latest?.check_findings || [];
    if (findings.length === 0) return DEFAULT_STOPS;

    const real: InspectStop[] = [];
    findings.forEach((f, idx) => {
      if (!f.bbox || f.bbox.length !== 4) return;
      const [ymin, xmin, ymax, xmax] = f.bbox;
      const centerX = (xmin + xmax) / 2;
      const panel: PanelSide = centerX >= 500 ? "back" : "front";
      real.push({
        id: `${f.error_type}-${idx}`,
        panel,
        bbox: [ymin, xmin, ymax, xmax],
        ruleId: f.rule_id,
        label: f.location || f.error_type.replace(/_/g, " "),
        found: f.found && f.found !== "(missing)" ? f.found : "Missing on pack",
        expected: f.expected || f.detail,
        tone: f.severity === "CRITICAL" ? "vermilion" : "ochre",
      });
    });
    return real.length > 0 ? real : DEFAULT_STOPS;
  }, [activeDetail]);

  const currentStop =
    inspectStops[stopIdx % inspectStops.length] || DEFAULT_STOPS[0];

  const autoCycleRunning =
    !stageHovered && !manualFlipPaused && !loupeEnabled && !tapZoomed;

  // Reset stop when switching SKU
  useEffect(() => {
    setStopIdx(0);
    setTapZoomed(false);
  }, [activeArtwork?.id]);

  // Auto-advance spotlight carousel every 7s when not paused
  useEffect(() => {
    if (!autoCycleRunning || filmstrip.length <= 1) return;
    const id = window.setInterval(() => {
      setSelectedCode((curr) => {
        const idx = filmstrip.findIndex((a) => a.code === curr);
        const next = filmstrip[(idx + 1) % filmstrip.length];
        return next?.code || curr;
      });
    }, 7000);
    return () => window.clearInterval(id);
  }, [autoCycleRunning, filmstrip]);

  // Auto-cycle defect reticle every 2.4s & auto-flip Front <-> Back to reveal opposite-panel defects
  useEffect(() => {
    if (!autoCycleRunning || inspectStops.length <= 1) return;
    const id = window.setInterval(() => {
      setStopIdx((i) => (i + 1) % inspectStops.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [autoCycleRunning, inspectStops.length]);

  // Follow the active defect's panel while auto-cycling
  useEffect(() => {
    if (!autoCycleRunning) return;
    setFlipped(currentStop.panel === "back");
  }, [autoCycleRunning, currentStop]);

  const handleManualFlip = () => {
    setManualFlipPaused(true);
    setTapZoomed(false);
    setFlipped((f) => !f);
  };

  const handleCalloutClick = () => {
    const targetBack = currentStop.panel === "back";
    if (flipped !== targetBack) {
      setFlipped(targetBack);
    }
    setManualFlipPaused(true);
  };

  const applyLens = useCallback(
    (x: number, y: number, w: number, h: number, face: PanelSide) => {
      const lens = lensRef.current;
      if (!lens || w <= 0 || h <= 0) return;

      const pad = Math.min(lensSize * 0.45, 56);
      const cx = Math.max(pad, Math.min(w - pad, x));
      const cy = Math.max(pad, Math.min(h - pad, y));

      const tx = cx - lensSize / 2;
      const ty = cy - lensSize / 2;

      // Full image is 2× wider than one panel face; shift left by w when viewing back face
      const fullW = w * 2;
      const fullX = face === "back" ? x + w : x;
      const bgX = -(fullX * LOUPE_ZOOM - lensSize / 2);
      const bgY = -(y * LOUPE_ZOOM - lensSize / 2);

      lens.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      lens.style.backgroundSize = `${fullW * LOUPE_ZOOM}px ${h * LOUPE_ZOOM}px`;
      lens.style.backgroundPosition = `${bgX}px ${bgY}px`;
    },
    [lensSize]
  );

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;

    // Gentle ±5.5deg desktop drag-to-tilt feel when Loupe is off
    if (!loupeEnabled) {
      const nx = (x / Math.max(r.width, 1) - 0.5) * 2;
      const ny = (y / Math.max(r.height, 1) - 0.5) * 2;
      setTilt({
        ry: Math.round(nx * 5.5 * 10) / 10,
        rx: Math.round(-ny * 4.5 * 10) / 10,
      });
      return;
    }

    if (x < 0 || y < 0 || x > r.width || y > r.height) return;
    if (!pointerActive) setPointerActive(true);
    applyLens(x, y, r.width, r.height, flipped ? "back" : "front");
  };

  const handleStagePointerLeave = () => {
    setTilt({ rx: 0, ry: 0 });
    setPointerActive(false);
  };

  const handleCardClick = () => {
    if (loupeEnabled) {
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setTapZoomed((z) => !z);
      }
      return;
    }
    handleManualFlip();
  };

  const renderPanelReticle = (panel: PanelSide) => {
    if (loupeEnabled || !currentStop.bbox || currentStop.panel !== panel) {
      return null;
    }
    const [ymin, xmin, ymax, xmax] = currentStop.bbox;
    const localXMin = panel === "back" ? xmin - 500 : xmin;
    const localXMax = panel === "back" ? xmax - 500 : xmax;
    const leftPct = Math.max(0, localXMin / 5);
    const widthPct = Math.max(6, (localXMax - localXMin) / 5);
    const topPct = Math.max(0, ymin / 10);
    const heightPct = Math.max(3, (ymax - ymin) / 10);

    const toneColor =
      currentStop.tone === "vermilion"
        ? "var(--vermilion)"
        : currentStop.tone === "ochre"
        ? "var(--ochre)"
        : "var(--botanical)";

    return (
      <div
        key={`reticle-${panel}-${currentStop.id}`}
        aria-hidden="true"
        data-target-frame="true"
        className="bracket-tighten pointer-events-none absolute border border-dashed"
        style={{
          top: `${topPct}%`,
          left: `${leftPct}%`,
          width: `${Math.min(100 - leftPct, widthPct)}%`,
          height: `${Math.min(100 - topPct, heightPct)}%`,
          borderColor: toneColor,
          backgroundColor:
            currentStop.tone === "botanical"
              ? "rgba(30, 97, 70, 0.12)"
              : currentStop.tone === "ochre"
              ? "rgba(227, 170, 77, 0.14)"
              : "rgba(238, 108, 93, 0.16)",
        }}
      >
        <span
          className="absolute -inset-[4px]"
          style={{
            background:
              `linear-gradient(${toneColor}, ${toneColor}) left top / 9px 2px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) left top / 2px 9px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) right top / 9px 2px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) right top / 2px 9px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) left bottom / 9px 2px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) left bottom / 2px 9px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) right bottom / 9px 2px no-repeat, ` +
              `linear-gradient(${toneColor}, ${toneColor}) right bottom / 2px 9px no-repeat`,
          }}
        />
      </div>
    );
  };

  // Hero counts
  const clearedCount = artworks.filter(
    (a) => a.workflow_status === "READY_TO_PRINT"
  ).length;
  const heldCount = artworks.filter(
    (a) =>
      a.auto_check_status === "AUTO_FAIL" ||
      a.workflow_status === "CHANGES_REQUESTED"
  ).length;
  const inSignOffCount = artworks.filter((a) =>
    a.workflow_status.startsWith("PENDING_")
  ).length;

  const clearedDisplay = useCountUp(clearedCount, 600, !isLoading);
  const heldDisplay = useCountUp(heldCount, 600, !isLoading);
  const signOffDisplay = useCountUp(inSignOffCount, 600, !isLoading);

  const toneColor =
    currentStop.tone === "vermilion"
      ? "var(--vermilion)"
      : currentStop.tone === "ochre"
      ? "var(--ochre)"
      : "var(--botanical)";

  return (
    <section className="relative overflow-hidden border-b border-rule">
      {/* Drifting warm champagne & botanical studio spotlight */}
      <div
        aria-hidden="true"
        className="studio-ambient-glow pointer-events-none absolute -inset-16"
      />

      <div className="relative mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* LEFT: Editorial Story, CTAs & Compact Metric Bar */}
          <div className="min-w-0 lg:col-span-5">
            <div className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-rule bg-surface/80 px-3.5 py-1.5 backdrop-blur-sm">
              <span
                className="live-square-breathe h-[6px] w-[6px] rounded-full"
                style={{ backgroundColor: "var(--gold)" }}
              />
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-secondary">
                Pilgrim · Live Pre-Press Studio
              </span>
            </div>

            <h1 className="font-serif text-[40px] font-medium leading-[1.03] tracking-[-0.025em] text-ink sm:text-[50px] lg:text-[56px] xl:text-[62px]">
              <span className="block overflow-hidden">
                <span className="mask-reveal-line">Packaging Proofs,</span>
              </span>
              <span className="block overflow-hidden">
                <span
                  className="mask-reveal-line italic"
                  style={{
                    animationDelay: "110ms",
                    color: "var(--gold)",
                  }}
                >
                  Cleared for Press.
                </span>
              </span>
            </h1>

            <p className="mt-5 max-w-md text-[14px] leading-relaxed text-ink-secondary sm:text-[15px]">
              Hybrid Vision, OpenCV legibility, and deterministic compliance
              verification backed by a 5-gate sign-off ledger.{" "}
              {roleNotice && (
                <span className="font-medium text-ink">{roleNotice}.</span>
              )}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onUploadProof}
                className="btn-editorial inline-flex min-h-[44px] items-center rounded-[2px] bg-action px-6 text-[13px] font-medium tracking-[0.01em] text-action-fg shadow-atelier transition-colors hover:bg-action-hover"
              >
                <span className="btn-label-wrap">
                  <span className="btn-label-primary">Upload Proof</span>
                  <span className="btn-label-hover" aria-hidden="true">
                    Upload Proof
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={onInspectDefective}
                className="inline-flex min-h-[44px] items-center rounded-[2px] border border-rule bg-surface/85 px-5 text-[13px] font-medium text-ink backdrop-blur-sm transition-all hover:border-gold hover:text-gold"
              >
                Inspect Defective Queue →
              </button>
            </div>

            <div className="mt-9 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-rule pt-6 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
              {[
                {
                  id: "cleared" as const,
                  label: "Cleared",
                  value: isLoading ? "—" : clearedDisplay,
                  color: "var(--botanical)",
                },
                {
                  id: "held" as const,
                  label: "Held",
                  value: isLoading ? "—" : heldDisplay,
                  color: "var(--vermilion)",
                },
                {
                  id: "in_signoff" as const,
                  label: "In Sign-Off",
                  value: isLoading ? "—" : signOffDisplay,
                  color: "var(--pressblue)",
                },
                {
                  id: "all" as const,
                  label: "Avg Time",
                  value:
                    statsAvgSeconds != null
                      ? formatDuration(statsAvgSeconds)
                      : "—",
                  color: "var(--gold)",
                },
              ].map((m) => {
                const active = m.id !== "all" && activeMetricTab === m.id;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => onSelectMetric(m.id)}
                    className="group min-w-0 text-left focus:outline-none"
                  >
                    <div className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-muted transition-colors group-hover:text-ink">
                      {m.label}
                    </div>
                    <div className="mt-1 font-serif text-[30px] font-medium leading-none tabular-nums text-ink sm:text-[34px]">
                      {m.value}
                    </div>
                    <span
                      className="mt-2 block h-[2px] w-full origin-left transition-transform duration-300"
                      style={{
                        backgroundColor: active ? "var(--gold)" : m.color,
                        transform: active ? "scaleX(1)" : "scaleX(0.28)",
                        opacity: active ? 1 : 0.65,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* RIGHT: Interactive 3D Front/Back Panel Flip Stage + Optional Loupe (OFF by Default) */}
          <div
            className="min-w-0 lg:col-span-7"
            onMouseEnter={() => setStageHovered(true)}
            onMouseLeave={() => {
              setStageHovered(false);
              handleStagePointerLeave();
            }}
          >
            <div className="overflow-hidden rounded-[4px] border border-rule bg-surface/90 shadow-atelier backdrop-blur-sm">
              {/* Top Studio Controls Bar */}
              <div className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-surface px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                  <span
                    className="live-square-breathe h-[6px] w-[6px] shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        activeArtwork && activeArtwork.issue_count > 0
                          ? "var(--vermilion)"
                          : "var(--botanical)",
                    }}
                  />
                  <span className="font-medium text-ink">
                    {activeArtwork
                      ? `${activeArtwork.code} · v${activeArtwork.latest_version_number}`
                      : "Loading"}
                  </span>
                  <span className="hidden truncate sm:inline">
                    · {flipped ? "Back Panel" : "Front Panel"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-flip-button="true"
                    onClick={handleManualFlip}
                    className="min-h-[28px] rounded-[2px] border border-gold/60 bg-gold-soft px-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-ink transition-colors hover:border-gold hover:bg-gold hover:text-[#12110e]"
                  >
                    Flip {flipped ? "Front" : "Back"} ↻
                  </button>
                  <button
                    type="button"
                    data-loupe-toggle="true"
                    onClick={() => {
                      setLoupeEnabled((v) => {
                        const next = !v;
                        setPointerActive(false);
                        setTapZoomed(false);
                        if (next) setTilt({ rx: 0, ry: 0 });
                        return next;
                      });
                    }}
                    className={`min-h-[28px] rounded-[2px] border px-2.5 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors ${
                      loupeEnabled
                        ? "border-ink bg-ink text-surface"
                        : "border-rule bg-elevated text-ink-muted hover:text-ink"
                    }`}
                  >
                    Loupe: {loupeEnabled ? "On" : "Off"}
                  </button>
                </div>
              </div>

              {/* Studio-Lit Stage w/ Interactive 3D Front/Back Flip Card */}
              <div className="relative overflow-hidden bg-mat/70 px-4 pt-6 pb-4 sm:px-8 sm:pt-7 sm:pb-5">
                <div className="mb-3 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-ink-muted">
                  <span>
                    {flipped
                      ? "Back Panel · Legal & INCI"
                      : "Front Panel · Display Face"}
                  </span>
                  <span>
                    {loupeEnabled
                      ? "Hover to magnify · 2.2×"
                      : "Click proof to flip"}
                  </span>
                </div>

                {/* 3D Perspective Container */}
                <div
                  className="mx-auto flex justify-center py-1"
                  style={{ perspective: "1400px" }}
                >
                  {/* Subtle pointer-tilt wrapper */}
                  <div
                    className="w-full max-w-[270px] sm:max-w-[300px]"
                    style={{
                      transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                      transition:
                        tilt.rx === 0 && tilt.ry === 0
                          ? "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)"
                          : "transform 140ms ease-out",
                      transformStyle: "preserve-3d",
                    }}
                  >
                    {/* Active Flip Card (rotateY 0deg <-> 180deg) */}
                    <div
                      ref={stageRef}
                      data-flip-stage="true"
                      data-flipped={flipped ? "true" : "false"}
                      onClick={handleCardClick}
                      onPointerMove={handleStagePointerMove}
                      onPointerLeave={handleStagePointerLeave}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleManualFlip();
                        }
                      }}
                      aria-label={
                        loupeEnabled
                          ? "Inspect panel with optical loupe"
                          : `Flip proof to ${flipped ? "front" : "back"} panel`
                      }
                      className={`crop-marks relative aspect-[602/956] w-full select-none focus:outline-none ${
                        loupeEnabled ? "cursor-zoom-in lg:cursor-none" : "cursor-pointer"
                      }`}
                      style={{
                        transformStyle: "preserve-3d",
                        transform: `rotateY(${flipped ? 180 : 0}deg)`,
                        transition: "transform 700ms cubic-bezier(0.22, 1, 0.36, 1)",
                      }}
                    >
                      {/* FRONT FACE */}
                      <div
                        className="paper-proof-frame absolute inset-0 overflow-hidden rounded-[3px] p-1.5"
                        style={{
                          backfaceVisibility: "hidden",
                          WebkitBackfaceVisibility: "hidden",
                        }}
                      >
                        <div className="relative h-full w-full overflow-hidden border border-black/10 bg-paper">
                          {activeArtwork ? (
                            <img
                              key={`front-${activeArtwork.id}`}
                              src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                              alt={`${activeArtwork.code} front panel`}
                              draggable={false}
                              className={`h-full w-[200%] max-w-none select-none transition-transform duration-300 ${
                                tapZoomed && !flipped ? "scale-[1.7] origin-center" : ""
                              }`}
                              style={{ transform: tapZoomed && !flipped ? "scale(1.7)" : "translateX(0%)" }}
                            />
                          ) : (
                            <div className="skeleton-shimmer h-full w-full" />
                          )}
                          {renderPanelReticle("front")}
                        </div>
                      </div>

                      {/* BACK FACE */}
                      <div
                        className="paper-proof-frame absolute inset-0 overflow-hidden rounded-[3px] p-1.5"
                        style={{
                          transform: "rotateY(180deg)",
                          backfaceVisibility: "hidden",
                          WebkitBackfaceVisibility: "hidden",
                        }}
                      >
                        <div className="relative h-full w-full overflow-hidden border border-black/10 bg-paper">
                          {activeArtwork ? (
                            <img
                              key={`back-${activeArtwork.id}`}
                              src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                              alt={`${activeArtwork.code} back panel`}
                              draggable={false}
                              className="h-full w-[200%] max-w-none select-none transition-transform duration-300"
                              style={{
                                transform:
                                  tapZoomed && flipped
                                    ? "translateX(-50%) scale(1.7)"
                                    : "translateX(-50%)",
                                transformOrigin: "75% 50%",
                              }}
                            />
                          ) : (
                            <div className="skeleton-shimmer h-full w-full" />
                          )}
                          {renderPanelReticle("back")}
                        </div>
                      </div>
                    </div>

                    {/* Optional 2.2x Brass Optical Loupe — ONLY mounted when Loupe: On */}
                    {loupeEnabled && activeArtwork && (
                      <div
                        ref={lensRef}
                        aria-hidden="true"
                        data-optical-loupe="true"
                        className={`pointer-events-none absolute left-0 top-0 z-30 rounded-full transition-opacity duration-150 ${
                          pointerActive ? "opacity-100" : "opacity-0"
                        }`}
                        style={{
                          width: `${lensSize}px`,
                          height: `${lensSize}px`,
                          border: "2.5px solid var(--loupe-rim)",
                          backgroundColor: "var(--paper-frame)",
                          backgroundImage: `url(${resolveAssetUrl(activeArtwork.thumbnail_url)})`,
                          backgroundRepeat: "no-repeat",
                          boxShadow:
                            "0 0 0 3px #C8A96E, inset 0 0 0 1px rgba(23,21,18,0.22), 0 14px 32px rgba(0,0,0,0.3)",
                          willChange: "transform, background-position",
                        }}
                      >
                        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-[1px] bg-[#171512] px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#F5F1E8]">
                          2.2×
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Floating Frosted Defect Callout Card (Synced to Active Reticle Stop) */}
                <button
                  type="button"
                  data-defect-callout="true"
                  onClick={handleCalloutClick}
                  className="relative mt-5 block w-full overflow-hidden rounded-[3px] border border-rule bg-surface/95 px-3.5 py-2.5 text-left shadow-atelier backdrop-blur-md transition-colors hover:border-gold/70"
                >
                  <div
                    key={currentStop.id}
                    className="ticker-slide-in flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="live-square-breathe h-[7px] w-[7px] shrink-0 rounded-full"
                        style={{ backgroundColor: toneColor }}
                      />
                      <span
                        className="shrink-0 font-mono text-[10px] font-medium uppercase tracking-[0.08em]"
                        style={{ color: toneColor }}
                      >
                        {currentStop.ruleId}
                      </span>
                      <span className="truncate font-mono text-[10px] uppercase text-ink-faint">
                        {currentStop.panel}
                      </span>
                      <span className="truncate font-mono text-[11px] font-medium text-ink">
                        “{currentStop.found}”
                      </span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 pl-4 font-mono text-[10px] text-ink-muted sm:pl-0">
                      <span className="text-ink-faint">→</span>
                      <span
                        className="truncate font-medium"
                        style={{ color: "var(--botanical)" }}
                      >
                        {currentStop.expected}
                      </span>
                      <span className="shrink-0 text-ink-faint">
                        {String((stopIdx % inspectStops.length) + 1).padStart(2, "0")}/
                        {String(inspectStops.length).padStart(2, "0")}
                      </span>
                    </div>
                  </div>
                  {autoCycleRunning && (
                    <span
                      key={`stopbar-${currentStop.id}`}
                      aria-hidden="true"
                      className="stop-progress-bar pointer-events-none absolute right-0 bottom-0 left-0 h-[2px]"
                      style={{
                        backgroundColor: toneColor,
                        animationDuration: "2400ms",
                      }}
                    />
                  )}
                </button>
              </div>

              {/* SKU Filmstrip + Full Preflight Link */}
              <div className="flex flex-col gap-3 border-t border-rule bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
                  {filmstrip.map((item) => {
                    const selected = activeArtwork?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-desk-sku={item.code}
                        onClick={() => {
                          setSelectedCode(item.code);
                          setManualFlipPaused(false);
                          setTapZoomed(false);
                        }}
                        className={`relative flex min-h-[42px] shrink-0 items-center gap-2 overflow-hidden rounded-[2px] border px-2.5 py-1 transition-all ${
                          selected
                            ? "border-gold bg-elevated text-ink shadow-sm"
                            : "border-rule bg-canvas text-ink-muted hover:border-ink-muted hover:text-ink"
                        }`}
                      >
                        <div className="h-6 w-8 shrink-0 overflow-hidden rounded-[1px] border border-black/10 bg-paper p-[1px]">
                          <img
                            src={resolveAssetUrl(item.thumbnail_url)}
                            alt={item.code}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="text-left leading-tight">
                          <div className="font-mono text-[11px] font-medium text-ink">
                            {item.code}
                          </div>
                          <div
                            className="font-mono text-[9px]"
                            style={{
                              color:
                                item.issue_count === 0
                                  ? "var(--botanical)"
                                  : "var(--vermilion)",
                            }}
                          >
                            {item.issue_count === 0 ? "Clean" : `${item.issue_count} err`}
                          </div>
                        </div>
                        {selected && autoCycleRunning && (
                          <span
                            key={`cprog-${item.code}`}
                            data-carousel-progress="true"
                            aria-hidden="true"
                            className="carousel-progress-bar pointer-events-none absolute bottom-0 left-0 h-[2px] w-full"
                            style={{ backgroundColor: "var(--gold)" }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex shrink-0 items-center gap-3 self-start sm:self-center">
                  {manualFlipPaused && !loupeEnabled && (
                    <button
                      type="button"
                      onClick={() => setManualFlipPaused(false)}
                      className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted underline underline-offset-4 hover:text-gold whitespace-nowrap"
                    >
                      Resume Auto
                    </button>
                  )}
                  {activeArtwork && (
                    <Link
                      href={`/artworks/${activeArtwork.id}`}
                      className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink underline decoration-gold underline-offset-4 transition-colors hover:text-gold whitespace-nowrap"
                    >
                      Open Preflight →
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
