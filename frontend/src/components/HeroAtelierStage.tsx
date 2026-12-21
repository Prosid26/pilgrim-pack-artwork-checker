"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { formatDuration } from "@/lib/format";
import { useArtworkDetail } from "@/lib/usePackGuardData";
import { useCountUp } from "@/lib/useCountUp";
import type { ArtworkSummary } from "@/lib/types";

const LOUPE_SIZE = 152;
const LOUPE_ZOOM = 2.2;

interface InspectStop {
  id: string;
  xPct: number;
  yPct: number;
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
    xPct: 24,
    yPct: 27,
    bbox: [228, 52, 320, 430],
    ruleId: "Rule 1.1",
    label: "Product Name",
    found: "Front panel copy",
    expected: "Matches product master",
    tone: "botanical",
  },
  {
    id: "zone-ingredients",
    xPct: 72,
    yPct: 19,
    bbox: [174, 544, 212, 912],
    ruleId: "Rule 1.11",
    label: "Ingredients",
    found: "INCI sequence",
    expected: "Exact ordered list",
    tone: "botanical",
  },
  {
    id: "zone-decl",
    xPct: 68,
    yPct: 37,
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
  // Always prioritize defective SKUs first so live defect callouts appear immediately on load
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
  const [carouselPaused, setCarouselPaused] = useState(false);
  // Explicitly ON by default on initial mount
  const [loupeEnabled, setLoupeEnabled] = useState(true);
  const [autoInspect, setAutoInspect] = useState(true);
  const [pointerActive, setPointerActive] = useState(false);
  const [stopIdx, setStopIdx] = useState(0);
  const [tapZoomed, setTapZoomed] = useState(false);
  const [sheetSize, setSheetSize] = useState({ w: 0, h: 0 });

  const lensRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const [lensSize, setLensSize] = useState(LOUPE_SIZE);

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

  // Auto-advance spotlight carousel every 7s (pauses on hover/pointer)
  useEffect(() => {
    if (carouselPaused || pointerActive || tapZoomed || filmstrip.length <= 1) {
      return;
    }
    const id = window.setInterval(() => {
      setSelectedCode((curr) => {
        const idx = filmstrip.findIndex((a) => a.code === curr);
        const next = filmstrip[(idx + 1) % filmstrip.length];
        return next?.code || curr;
      });
    }, 7000);
    return () => window.clearInterval(id);
  }, [carouselPaused, pointerActive, tapZoomed, filmstrip]);

  const { data: activeDetail } = useArtworkDetail(activeArtwork?.id ?? null);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setSheetSize({ w: r.width, h: r.height });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeArtwork?.id]);

  const inspectStops = useMemo<InspectStop[]>(() => {
    const versions = activeDetail?.versions || [];
    const latest = versions[versions.length - 1];
    const findings = latest?.check_findings || [];
    if (findings.length === 0) return DEFAULT_STOPS;

    const real: InspectStop[] = [];
    findings.forEach((f, idx) => {
      if (!f.bbox || f.bbox.length !== 4) return;
      const [ymin, xmin, ymax, xmax] = f.bbox;
      real.push({
        id: `${f.error_type}-${idx}`,
        xPct: Math.max(12, Math.min(88, (xmin + xmax) / 20)),
        yPct: Math.max(12, Math.min(88, (ymin + ymax) / 20)),
        bbox: f.bbox,
        ruleId: f.rule_id,
        label: f.location || f.error_type.replace(/_/g, " "),
        found: f.found && f.found !== "(missing)" ? f.found : "Missing on pack",
        expected: f.expected || f.detail,
        tone: f.severity === "CRITICAL" ? "vermilion" : "ochre",
      });
    });
    return real.length > 0 ? real : DEFAULT_STOPS;
  }, [activeDetail]);

  useEffect(() => {
    setStopIdx(0);
  }, [activeArtwork?.id]);

  const autoRunning =
    loupeEnabled && autoInspect && !pointerActive && !tapZoomed;

  // Smooth 2.2s dwell per defect stop
  useEffect(() => {
    if (!autoRunning || inspectStops.length <= 1) return;
    const id = window.setInterval(() => {
      setStopIdx((i) => (i + 1) % inspectStops.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, [autoRunning, inspectStops.length]);

  const currentStop =
    inspectStops[stopIdx % inspectStops.length] || DEFAULT_STOPS[0];

  const applyLensCoords = useCallback(
    (x: number, y: number, w: number, h: number, smooth: boolean) => {
      const lens = lensRef.current;
      if (!lens || w <= 0 || h <= 0) return;

      const pad = smooth ? lensSize * 0.52 : 0;
      const cx = Math.max(pad, Math.min(w - pad, x));
      const cy = Math.max(pad, Math.min(h - pad, y));

      const tx = cx - lensSize / 2;
      const ty = cy - lensSize / 2;
      const bgX = -(x * LOUPE_ZOOM - lensSize / 2);
      const bgY = -(y * LOUPE_ZOOM - lensSize / 2);
      lens.style.transition = smooth
        ? "transform 780ms cubic-bezier(0.22, 1, 0.36, 1), background-position 780ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease"
        : "opacity 120ms ease";
      lens.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      lens.style.backgroundSize = `${w * LOUPE_ZOOM}px ${h * LOUPE_ZOOM}px`;
      lens.style.backgroundPosition = `${bgX}px ${bgY}px`;
    },
    [lensSize]
  );

  useEffect(() => {
    if (!autoRunning || sheetSize.w <= 0 || sheetSize.h <= 0) return;
    const x = (currentStop.xPct / 100) * sheetSize.w;
    const y = (currentStop.yPct / 100) * sheetSize.h;
    applyLensCoords(x, y, sheetSize.w, sheetSize.h, true);
  }, [autoRunning, currentStop, sheetSize, applyLensCoords]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const handleMouseMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loupeEnabled || e.pointerType !== "mouse") return;
    const sheet = sheetRef.current;
    if (!sheet || !activeArtwork) return;

    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }

    const r = sheet.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (x < 0 || y < 0 || x > r.width || y > r.height) return;

    if (!pointerActive) setPointerActive(true);
    applyLensCoords(x, y, r.width, r.height, false);
  };

  const handlePointerLeave = () => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    if (!autoInspect) {
      setPointerActive(false);
      return;
    }
    resumeTimerRef.current = window.setTimeout(() => {
      setPointerActive(false);
    }, 2200);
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

  const showLens = loupeEnabled && (pointerActive || autoRunning);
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
            {/* Eyebrow */}
            <div className="mb-5 inline-flex items-center gap-2.5 rounded-full border border-rule bg-surface/80 px-3.5 py-1.5 backdrop-blur-sm">
              <span
                className="live-square-breathe h-[6px] w-[6px] rounded-full"
                style={{ backgroundColor: "var(--gold)" }}
              />
              <span className="font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink-secondary">
                Pilgrim · Live Pre-Press Studio
              </span>
            </div>

            {/* Oversized Editorial Serif Headline */}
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

            {/* Luxury Editorial CTAs */}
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

            {/* Compact 4-Stat Luxury Metric Bar */}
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

          {/* RIGHT: Always-Active Live Inspection Stage */}
          <div
            className="min-w-0 lg:col-span-7"
            onMouseEnter={() => setCarouselPaused(true)}
            onMouseLeave={() => setCarouselPaused(false)}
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
                  {activeArtwork && (
                    <span className="hidden truncate sm:inline">
                      · {activeArtwork.issue_count === 0
                        ? "0 Defects"
                        : `${activeArtwork.issue_count} ${
                            activeArtwork.issue_count === 1 ? "Defect" : "Defects"
                          }`}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {loupeEnabled && (
                    <button
                      type="button"
                      data-autoinspect-toggle="true"
                      onClick={() => setAutoInspect((v) => !v)}
                      className={`min-h-[28px] rounded-[2px] border px-2.5 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors ${
                        autoInspect
                          ? "border-gold/60 bg-gold-soft text-ink"
                          : "border-rule bg-elevated text-ink-muted hover:text-ink"
                      }`}
                    >
                      {autoInspect ? "Auto-Inspect" : "Manual"}
                    </button>
                  )}
                  <button
                    type="button"
                    data-loupe-toggle="true"
                    onClick={() => {
                      setLoupeEnabled((v) => {
                        const next = !v;
                        if (!next) {
                          setPointerActive(false);
                          setTapZoomed(false);
                        }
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

              {/* Studio-Lit Artwork Stage with Archival Cream Paper Frame */}
              <div className="relative overflow-hidden bg-mat/70 px-4 pt-5 pb-4 sm:px-7 sm:pt-7 sm:pb-5">
                <div className="crop-marks paper-proof-frame mx-auto max-w-[660px] rounded-[2px] p-1.5 sm:p-2">
                  <div
                    ref={sheetRef}
                    onPointerMove={handleMouseMove}
                    onPointerLeave={handlePointerLeave}
                    onClick={() => {
                      if (!loupeEnabled) return;
                      if (typeof window !== "undefined" && window.innerWidth < 1024) {
                        setTapZoomed((z) => !z);
                      }
                    }}
                    className={`relative border border-black/10 bg-paper ${
                      loupeEnabled
                        ? "cursor-zoom-in lg:cursor-none"
                        : "cursor-default"
                    }`}
                  >
                    <div className="overflow-hidden">
                      {activeArtwork ? (
                        <img
                          key={activeArtwork.id}
                          src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                          alt={`${activeArtwork.code} ${activeArtwork.product_name} proof`}
                          draggable={false}
                          className={`curtain-sheet-reveal block h-auto w-full select-none transition-transform duration-300 ${
                            tapZoomed ? "scale-[1.7] cursor-zoom-out" : "scale-100"
                          }`}
                        />
                      ) : (
                        <div className="skeleton-shimmer aspect-[1204/956] w-full" />
                      )}
                    </div>

                    {/* Active Corner-Bracket Reticle on Inspected Defect */}
                    {activeArtwork && autoRunning && currentStop.bbox && (
                      <div
                        key={`target-${currentStop.id}`}
                        aria-hidden="true"
                        data-target-frame="true"
                        className="bracket-tighten pointer-events-none absolute border border-dashed transition-all duration-500"
                        style={{
                          top: `${currentStop.bbox[0] / 10}%`,
                          left: `${currentStop.bbox[1] / 10}%`,
                          width: `${Math.max((currentStop.bbox[3] - currentStop.bbox[1]) / 10, 4.5)}%`,
                          height: `${Math.max((currentStop.bbox[2] - currentStop.bbox[0]) / 10, 3)}%`,
                          borderColor: toneColor,
                          backgroundColor:
                            currentStop.tone === "botanical"
                              ? "rgba(30, 97, 70, 0.12)"
                              : currentStop.tone === "ochre"
                              ? "rgba(227, 170, 77, 0.14)"
                              : "rgba(238, 108, 93, 0.16)",
                          boxShadow: `0 0 0 1px ${toneColor}40`,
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
                    )}

                    {/* Double-Ring Brass Optical Print Loupe (2.2x) */}
                    {activeArtwork && loupeEnabled && (
                      <div
                        ref={lensRef}
                        aria-hidden="true"
                        data-optical-loupe="true"
                        className={`pointer-events-none absolute left-0 top-0 z-20 rounded-full ${
                          showLens ? "opacity-100" : "opacity-0"
                        }`}
                        style={{
                          width: `${lensSize}px`,
                          height: `${lensSize}px`,
                          border: "2.5px solid var(--loupe-rim)",
                          backgroundColor: "var(--paper-frame)",
                          backgroundImage: `url(${resolveAssetUrl(activeArtwork.thumbnail_url)})`,
                          backgroundRepeat: "no-repeat",
                          boxShadow:
                            "0 0 0 3px #C8A96E, inset 0 0 0 1px rgba(23,21,18,0.22), 0 14px 32px rgba(0,0,0,0.28)",
                          willChange: "transform, background-position",
                        }}
                      >
                        {!pointerActive && (
                          <>
                            <span
                              className="absolute left-1/2 top-1/2 h-px w-8 -translate-x-1/2 -translate-y-1/2"
                              style={{ backgroundColor: toneColor }}
                            />
                            <span
                              className="absolute left-1/2 top-1/2 h-8 w-px -translate-x-1/2 -translate-y-1/2"
                              style={{ backgroundColor: toneColor }}
                            />
                          </>
                        )}
                        <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-[1px] bg-[#171512] px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#F5F1E8]">
                          2.2×
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Floating Frosted Defect Callout Card (Synced to Active Loupe Stop) */}
                <div
                  data-defect-callout="true"
                  className="relative mt-4 overflow-hidden rounded-[3px] border border-rule bg-surface/92 px-3.5 py-2.5 shadow-atelier backdrop-blur-md"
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
                  {autoRunning && (
                    <span
                      key={`stopbar-${currentStop.id}`}
                      aria-hidden="true"
                      className="stop-progress-bar pointer-events-none absolute right-0 bottom-0 left-0 h-[2px]"
                      style={{ backgroundColor: toneColor }}
                    />
                  )}
                </div>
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
                        {selected && !carouselPaused && !pointerActive && (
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

                {activeArtwork && (
                  <Link
                    href={`/artworks/${activeArtwork.id}`}
                    className="shrink-0 self-start font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-ink underline decoration-gold underline-offset-4 transition-colors hover:text-gold sm:self-center whitespace-nowrap"
                  >
                    Open Preflight →
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
