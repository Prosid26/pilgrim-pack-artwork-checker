"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { WORKFLOW_STEPS } from "@/lib/format";
import {
  RULE_FAMILIES,
  artworkMatchesFamily,
  type RuleFamilyKey,
} from "@/lib/rules";
import { useArtworkDetail } from "@/lib/usePackGuardData";
import type { ArtworkSummary } from "@/lib/types";

const LOUPE_SIZE = 152;
const LOUPE_ZOOM = 2.2;

interface InspectStop {
  id: string;
  xPct: number; // 0..100
  yPct: number; // 0..100
  label: string;
  detail: string;
  tone: "vermilion" | "ochre" | "botanical";
}

const CLEAN_STOPS: InspectStop[] = [
  {
    id: "clean-title",
    xPct: 24,
    yPct: 27,
    label: "PRODUCT NAME",
    detail: "Exact match against catalog",
    tone: "botanical",
  },
  {
    id: "clean-ingredients",
    xPct: 72,
    yPct: 19,
    label: "INGREDIENTS",
    detail: "Full INCI sequence verified",
    tone: "botanical",
  },
  {
    id: "clean-decl",
    xPct: 68,
    yPct: 37,
    label: "MRP & NET QTY",
    detail: "Declarations & type size OK",
    tone: "botanical",
  },
];

export function PressProofDesk({
  artworks,
  familyFilter,
  gateFilter,
  onSelectFamily,
  onSelectGate,
  onSelectReadiness,
}: {
  artworks: ArtworkSummary[];
  familyFilter: RuleFamilyKey | null;
  gateFilter: string | null;
  onSelectFamily: (family: RuleFamilyKey | null) => void;
  onSelectGate: (status: string | null) => void;
  onSelectReadiness: (chip: "ready" | "in_review" | "errors") => void;
}) {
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
  const [loupeEnabled, setLoupeEnabled] = useState(true);
  const [autoInspect, setAutoInspect] = useState(true);
  const [pointerActive, setPointerActive] = useState(false);
  const [stopIdx, setStopIdx] = useState(0);
  const [tapZoomed, setTapZoomed] = useState(false);
  const [sheetSize, setSheetSize] = useState({ w: 0, h: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  const lensRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const resumeTimerRef = useRef<number | null>(null);

  const activeArtwork =
    filmstrip.find((a) => a.code === selectedCode) || filmstrip[0] || null;

  // Fetch real defect bboxes for the spotlighted proof (cached via SWR)
  const { data: activeDetail } = useArtworkDetail(activeArtwork?.id ?? null);

  // Respect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Measure sheet dimensions for accurate auto-glide positioning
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

  // Build real inspection stops from active artwork findings
  const inspectStops = useMemo<InspectStop[]>(() => {
    const versions = activeDetail?.versions || [];
    const latest = versions[versions.length - 1];
    const findings = latest?.check_findings || [];
    if (findings.length === 0) return CLEAN_STOPS;

    const real: InspectStop[] = [];
    findings.forEach((f, idx) => {
      if (!f.bbox || f.bbox.length !== 4) return;
      const [ymin, xmin, ymax, xmax] = f.bbox;
      const cx = (xmin + xmax) / 20; // 0..100
      const cy = (ymin + ymax) / 20;
      const shortVal = f.found && f.found !== "(missing)" ? `“${f.found}”` : f.rule_id;
      real.push({
        id: `${f.error_type}-${idx}`,
        xPct: Math.max(12, Math.min(88, cx)),
        yPct: Math.max(12, Math.min(88, cy)),
        label: (f.location || f.error_type).toUpperCase(),
        detail: shortVal,
        tone: f.severity === "CRITICAL" ? "vermilion" : "ochre",
      });
    });
    return real.length > 0 ? real : CLEAN_STOPS;
  }, [activeDetail]);

  // Reset stop index on SKU switch
  useEffect(() => {
    setStopIdx(0);
  }, [activeArtwork?.id]);

  // Autonomous defect-inspection glide interval (pauses 2.2s per stop)
  const autoRunning =
    loupeEnabled && autoInspect && !pointerActive && !tapZoomed && !reducedMotion;

  useEffect(() => {
    if (!autoRunning || inspectStops.length <= 1) return;
    const id = window.setInterval(() => {
      setStopIdx((i) => (i + 1) % inspectStops.length);
    }, 2900); // ~700-900ms glide + ~2.1s pause
    return () => window.clearInterval(id);
  }, [autoRunning, inspectStops.length]);

  const currentStop = inspectStops[stopIdx % inspectStops.length] || CLEAN_STOPS[0];

  const applyLensCoords = useCallback(
    (x: number, y: number, w: number, h: number, smooth: boolean) => {
      const lens = lensRef.current;
      if (!lens || w <= 0 || h <= 0) return;
      const tx = x - LOUPE_SIZE / 2;
      const ty = y - LOUPE_SIZE / 2;
      const bgX = -(x * LOUPE_ZOOM - LOUPE_SIZE / 2);
      const bgY = -(y * LOUPE_ZOOM - LOUPE_SIZE / 2);
      lens.style.transition = smooth
        ? "transform 900ms cubic-bezier(0.22, 1, 0.36, 1), background-position 900ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease"
        : "opacity 120ms ease";
      lens.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      lens.style.backgroundSize = `${w * LOUPE_ZOOM}px ${h * LOUPE_ZOOM}px`;
      lens.style.backgroundPosition = `${bgX}px ${bgY}px`;
    },
    []
  );

  // Move lens to active stop when auto-gliding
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

    if (x < 0 || y < 0 || x > r.width || y > r.height) {
      return;
    }

    if (!pointerActive) setPointerActive(true);
    applyLensCoords(x, y, r.width, r.height, false);
  };

  const handlePointerLeave = () => {
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    if (!autoInspect) {
      setPointerActive(false);
      return;
    }
    // Resume auto-glide calmly 2.5s after pointer leaves
    resumeTimerRef.current = window.setTimeout(() => {
      setPointerActive(false);
    }, 2500);
  };

  // Readiness segments
  const total = Math.max(artworks.length, 1);
  const clearedCount = artworks.filter(
    (a) => a.workflow_status === "READY_TO_PRINT"
  ).length;
  const heldCount = artworks.filter(
    (a) =>
      a.auto_check_status === "AUTO_FAIL" ||
      a.workflow_status === "CHANGES_REQUESTED"
  ).length;
  const inSignOffCount = Math.max(0, artworks.length - clearedCount - heldCount);

  const clearedPct = Math.round((clearedCount / total) * 100);
  const heldPct = Math.round((heldCount / total) * 100);
  const inSignOffPct = Math.max(0, 100 - clearedPct - heldPct);

  const gates = useMemo(
    () =>
      WORKFLOW_STEPS.map((s) => ({
        code: `0${s.num}`,
        label: s.label,
        status: s.status as string,
        count: artworks.filter((a) => a.workflow_status === s.status).length,
      })),
    [artworks]
  );

  const maxPending = Math.max(0, ...gates.map((g) => g.count));
  const busiestStatus =
    maxPending > 0 ? gates.find((g) => g.count === maxPending)?.status || null : null;

  const ruleGroups = useMemo(
    () =>
      RULE_FAMILIES.map((rf) => ({
        ...rf,
        count: artworks.filter((a) => artworkMatchesFamily(a, rf.key)).length,
      })),
    [artworks]
  );

  const showLens = loupeEnabled && (pointerActive || autoRunning);
  const readoutToneColor =
    currentStop.tone === "vermilion"
      ? "var(--vermilion)"
      : currentStop.tone === "ochre"
      ? "var(--ochre)"
      : "var(--botanical)";

  return (
    <section className="grid grid-cols-1 border-b border-rule lg:grid-cols-12">
      {/* Left: Live Proof Mat with Autonomous + Manual 2.2x Optical Print Loupe */}
      <div className="min-w-0 py-6 lg:col-span-7 lg:border-r lg:border-rule lg:pr-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span>Proof Sheet</span>
            <span className="text-ink-faint">·</span>
            <span className="font-medium text-ink">
              {activeArtwork
                ? `${activeArtwork.code} · v${activeArtwork.latest_version_number}`
                : "—"}
            </span>
            {activeArtwork && (
              <>
                <span className="text-ink-faint">·</span>
                <span
                  style={{
                    color:
                      activeArtwork.issue_count === 0
                        ? "var(--botanical)"
                        : "var(--vermilion)",
                  }}
                >
                  {activeArtwork.issue_count === 0
                    ? "0 Flags"
                    : `${activeArtwork.issue_count} ${
                        activeArtwork.issue_count === 1 ? "Flag" : "Flags"
                      }`}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {loupeEnabled && (
              <button
                type="button"
                data-autoinspect-toggle="true"
                onClick={() => setAutoInspect((v) => !v)}
                className={`min-h-[28px] rounded-[2px] border px-2 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors ${
                  autoInspect
                    ? "border-ink-muted bg-mat text-ink"
                    : "border-rule bg-surface text-ink-muted hover:text-ink"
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
              className={`min-h-[28px] rounded-[2px] border px-2 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors ${
                loupeEnabled
                  ? "border-ink bg-ink text-surface"
                  : "border-rule bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              Loupe: {loupeEnabled ? "On" : "Off"}
            </button>
          </div>
        </div>

        {/* Stone Cutting-Mat Surface */}
        <div className="rounded-[2px] border border-rule bg-mat p-4 sm:p-6">
          <div className="crop-marks mx-auto max-w-[660px] bg-surface">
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
              className={`relative overflow-hidden border border-rule bg-surface ${
                loupeEnabled
                  ? "cursor-zoom-in lg:cursor-none"
                  : "cursor-default"
              }`}
            >
              {activeArtwork ? (
                <img
                  key={activeArtwork.id}
                  src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                  alt={`${activeArtwork.code} ${activeArtwork.product_name} proof sheet`}
                  draggable={false}
                  className={`proof-sheet-enter block h-auto w-full select-none transition-transform duration-200 ${
                    tapZoomed ? "scale-[1.75] cursor-zoom-out" : "scale-100"
                  }`}
                />
              ) : (
                <div className="skeleton-shimmer aspect-[1204/956] w-full" />
              )}

              {/* 2.2x Linen-Tester Optical Print Loupe (auto-glide + 1:1 pointer handover) */}
              {activeArtwork && loupeEnabled && (
                <div
                  ref={lensRef}
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-0 top-0 rounded-full border-2 ${
                    showLens ? "opacity-100" : "opacity-0"
                  }`}
                  style={{
                    width: `${LOUPE_SIZE}px`,
                    height: `${LOUPE_SIZE}px`,
                    borderColor: "var(--loupe-rim)",
                    backgroundColor: "var(--bg-surface)",
                    backgroundImage: `url(${resolveAssetUrl(activeArtwork.thumbnail_url)})`,
                    backgroundRepeat: "no-repeat",
                    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.4)",
                    willChange: "transform, background-position",
                  }}
                >
                  {/* Crisp hairline target crosshair */}
                  {!pointerActive && (
                    <>
                      <span
                        className="absolute left-1/2 top-1/2 h-px w-6 -translate-x-1/2 -translate-y-1/2 opacity-65"
                        style={{ backgroundColor: readoutToneColor }}
                      />
                      <span
                        className="absolute left-1/2 top-1/2 h-6 w-px -translate-x-1/2 -translate-y-1/2 opacity-65"
                        style={{ backgroundColor: readoutToneColor }}
                      />
                    </>
                  )}
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-[2px] bg-ink/85 px-1.5 py-0.5 font-mono text-[9px] text-surface">
                    2.2×
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Live Mono Inspection Readout Line */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 overflow-hidden font-mono text-[10px] text-ink-muted">
            {loupeEnabled && autoRunning ? (
              <div
                key={currentStop.id}
                className="ticker-slide-in flex min-w-0 items-center gap-2"
              >
                <span
                  className="h-[5px] w-[5px] shrink-0"
                  style={{ backgroundColor: readoutToneColor }}
                />
                <span className="truncate">
                  <strong className="font-medium text-ink">
                    INSPECTING {String((stopIdx % inspectStops.length) + 1).padStart(2, "0")}/
                    {String(inspectStops.length).padStart(2, "0")}
                  </strong>{" "}
                  · {currentStop.label} · {currentStop.detail}
                </span>
              </div>
            ) : (
              <span className="truncate">
                {pointerActive
                  ? "Manual loupe active · move pointer to inspect type"
                  : activeArtwork?.product_name || "Select a proof below"}
              </span>
            )}
            <span className="hidden shrink-0 sm:inline">
              {loupeEnabled ? "2.2× optical lens" : "Loupe off"}
            </span>
          </div>
        </div>

        {/* Minimal Filmstrip Selector + Open Full Preflight Link */}
        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
                  className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-[2px] border px-2.5 py-1 transition-colors ${
                    selected
                      ? "border-ink bg-surface text-ink"
                      : "border-rule bg-canvas text-ink-muted hover:border-ink-muted hover:text-ink"
                  }`}
                >
                  <img
                    src={resolveAssetUrl(item.thumbnail_url)}
                    alt={item.code}
                    className="h-6 w-8 border border-rule object-cover bg-surface"
                  />
                  <div className="text-left leading-tight">
                    <div className="font-mono text-[11px] font-medium text-ink">
                      {item.code}
                    </div>
                    <div className="font-mono text-[9px] text-ink-muted">
                      {item.issue_count === 0 ? "OK" : `${item.issue_count} err`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {activeArtwork && (
            <Link
              href={`/artworks/${activeArtwork.id}`}
              className="shrink-0 self-start font-sans text-[13px] font-medium text-ink underline decoration-rule underline-offset-4 transition-colors hover:decoration-ink sm:self-center whitespace-nowrap"
            >
              Open Full Preflight →
            </Link>
          )}
        </div>
      </div>

      {/* Right: Living Preflight & Sign-Off Ledger */}
      <div className="flex min-w-0 flex-col justify-between divide-y divide-rule py-6 lg:col-span-5 lg:pl-8">
        {/* Section 1: Animated Batch Readiness Bar */}
        <div className="pb-6">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
              Batch Readiness
            </h2>
            <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
              {artworks.length} SKUs total
            </span>
          </div>

          <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-none bg-mat">
            <button
              type="button"
              aria-label={`Cleared for press: ${clearedCount}`}
              onClick={() => onSelectReadiness("ready")}
              style={{
                width: `${(clearedCount / total) * 100}%`,
                backgroundColor: "var(--botanical)",
                animationDelay: "60ms",
              }}
              className="bar-draw-in h-full border-r border-surface last:border-r-0"
            />
            <button
              type="button"
              aria-label={`In sign-off: ${inSignOffCount}`}
              onClick={() => onSelectReadiness("in_review")}
              style={{
                width: `${(inSignOffCount / total) * 100}%`,
                backgroundColor: "var(--pressblue)",
                animationDelay: "140ms",
              }}
              className="bar-draw-in h-full border-r border-surface last:border-r-0"
            />
            <button
              type="button"
              aria-label={`Held for revision: ${heldCount}`}
              onClick={() => onSelectReadiness("errors")}
              style={{
                width: `${(heldCount / total) * 100}%`,
                backgroundColor: "var(--vermilion)",
                animationDelay: "220ms",
              }}
              className="bar-draw-in h-full"
            />
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[10px] tabular-nums">
            <button
              type="button"
              onClick={() => onSelectReadiness("ready")}
              className="text-left hover:underline"
              style={{ color: "var(--botanical)" }}
            >
              {clearedPct}% Cleared ({clearedCount})
            </button>
            <button
              type="button"
              onClick={() => onSelectReadiness("in_review")}
              className="text-center hover:underline"
              style={{ color: "var(--pressblue)" }}
            >
              {inSignOffPct}% Sign-Off ({inSignOffCount})
            </button>
            <button
              type="button"
              onClick={() => onSelectReadiness("errors")}
              className="text-right hover:underline"
              style={{ color: "var(--vermilion)" }}
            >
              {heldPct}% Held ({heldCount})
            </button>
          </div>
        </div>

        {/* Section 2: 5-Gate Sign-Off Ledger with Focus Dimming */}
        <div className="py-6">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
              Sign-Off Ledger
            </h2>
            {gateFilter && (
              <button
                type="button"
                onClick={() => onSelectGate(null)}
                className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink underline underline-offset-2"
              >
                Clear
              </button>
            )}
          </div>

          <div className="ledger-group divide-y divide-rule border-t border-b border-rule">
            {gates.map((g, idx) => {
              const active = gateFilter === g.status;
              const isBusiest = g.status === busiestStatus;
              const pct = Math.min(100, (g.count / total) * 100);
              return (
                <button
                  key={g.status}
                  type="button"
                  data-ledger-gate={g.status}
                  onClick={() => onSelectGate(active ? null : g.status)}
                  className={`ledger-row relative flex min-h-[42px] w-full items-center justify-between gap-3 px-1.5 py-2.5 text-left ${
                    active ? "bg-mat" : "hover:bg-mat/50"
                  }`}
                >
                  <div className="flex min-w-0 items-baseline gap-2.5">
                    <span className="font-mono text-[10px] text-ink-faint">
                      {g.code}
                    </span>
                    <span className="truncate text-[13px] font-medium text-ink">
                      {g.label}
                    </span>
                    {isBusiest && (
                      <span className="hidden font-serif text-[12px] italic text-ochre sm:inline">
                        Most Pending
                      </span>
                    )}
                  </div>
                  <span className="ledger-count shrink-0 font-mono text-[12px] font-medium tabular-nums text-ink">
                    {g.count}
                  </span>
                  <span
                    aria-hidden="true"
                    className="bar-draw-in pointer-events-none absolute bottom-0 left-0 h-[2px]"
                    style={{
                      width: `${pct}%`,
                      animationDelay: `${idx * 65}ms`,
                      backgroundColor: isBusiest
                        ? "var(--ochre)"
                        : "var(--pressblue)",
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 3: Findings by Rule Group with Focus Dimming */}
        <div className="pt-6">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-ink-muted">
              Findings by Rule Group
            </h2>
            {familyFilter && (
              <button
                type="button"
                onClick={() => onSelectFamily(null)}
                className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink underline underline-offset-2"
              >
                Clear
              </button>
            )}
          </div>

          <div className="ledger-group divide-y divide-rule border-t border-b border-rule">
            {ruleGroups.map((rf, idx) => {
              const active = familyFilter === rf.key;
              const pct = Math.min(100, (rf.count / total) * 100);
              return (
                <button
                  key={rf.key}
                  type="button"
                  data-rule-group={rf.key}
                  onClick={() => onSelectFamily(active ? null : rf.key)}
                  className={`ledger-row relative flex min-h-[42px] w-full items-center justify-between gap-3 px-1.5 py-2.5 text-left ${
                    active ? "bg-mat" : "hover:bg-mat/50"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-ink">
                      {rf.label}
                    </div>
                    <div className="truncate text-[11px] text-ink-muted">
                      {rf.description}
                    </div>
                  </div>
                  <span
                    className="ledger-count shrink-0 font-mono text-[12px] font-medium tabular-nums"
                    style={{
                      color:
                        rf.count > 0 ? "var(--vermilion)" : "var(--botanical)",
                    }}
                  >
                    {rf.count} {rf.count === 1 ? "SKU" : "SKUs"}
                  </span>
                  <span
                    aria-hidden="true"
                    className="bar-draw-in pointer-events-none absolute bottom-0 left-0 h-[2px]"
                    style={{
                      width: `${pct}%`,
                      animationDelay: `${120 + idx * 65}ms`,
                      backgroundColor: rf.color,
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
