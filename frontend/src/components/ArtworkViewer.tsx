"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Minus } from "lucide-react";
import { resolveAssetUrl } from "@/lib/api";
import type { ArtworkVersion, Finding } from "@/lib/types";

type PanelFocus = "full" | "front" | "back";
type CompareStyle = "side-by-side" | "slider";

export function ArtworkViewer({
  version,
  previousVersion,
  compareOpen,
  selectedFindingIdx,
  onSelectFinding,
}: {
  version: ArtworkVersion;
  previousVersion: ArtworkVersion | null;
  compareOpen: boolean;
  selectedFindingIdx: number | null;
  onSelectFinding: (idx: number | null) => void;
}) {
  const [panelFocus, setPanelFocus] = useState<PanelFocus>("full");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panOrigin = useRef({ x: 0, y: 0, startX: 0, startY: 0 });
  const [showBoxes, setShowBoxes] = useState(true);
  const [compareStyle, setCompareStyle] = useState<CompareStyle>("side-by-side");
  const [sliderPct, setSliderPct] = useState(50);
  const sliderRef = useRef<HTMLDivElement>(null);
  const draggingSlider = useRef(false);
  const sweepCancelledRef = useRef(false);

  const findings = version.check_findings || [];

  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, [version.id, panelFocus]);

  // One-time gentle Curtain Wipe discovery sweep when switching to slider mode
  useEffect(() => {
    if (!compareOpen || compareStyle !== "slider") return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    sweepCancelledRef.current = false;
    let rafId = 0;
    const start = performance.now();
    const duration = 1400;
    const tick = (now: number) => {
      if (sweepCancelledRef.current || draggingSlider.current) return;
      const t = Math.min(1, (now - start) / duration);
      // Smooth sine keyframes: 50 -> 64 -> 42 -> 50
      let next = 50;
      if (t < 0.35) {
        const k = t / 0.35;
        next = 50 + 14 * Math.sin((k * Math.PI) / 2);
      } else if (t < 0.72) {
        const k = (t - 0.35) / 0.37;
        next = 64 - 22 * (0.5 - 0.5 * Math.cos(k * Math.PI));
      } else {
        const k = (t - 0.72) / 0.28;
        next = 42 + 8 * (0.5 - 0.5 * Math.cos(k * Math.PI));
      }
      setSliderPct(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setSliderPct(50);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      sweepCancelledRef.current = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [compareOpen, compareStyle, version.id]);

  const prevSet = new Set(
    (previousVersion?.check_findings || []).map((f) => `${f.error_type}|${f.found}`)
  );
  const currSet = new Set(findings.map((f) => `${f.error_type}|${f.found}`));
  const fixedIssues = (previousVersion?.check_findings || []).filter(
    (f) => !currSet.has(`${f.error_type}|${f.found}`)
  );
  const remainingIssues = findings.filter(
    (f) => !prevSet.has(`${f.error_type}|${f.found}`)
  );

  const handlePanelFocus = (next: PanelFocus) => {
    setPanelFocus(next);
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (zoom <= 1 && panelFocus === "full") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panOrigin.current = {
      x: pan.x,
      y: pan.y,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    setPan({
      x: panOrigin.current.x + (e.clientX - panOrigin.current.startX),
      y: panOrigin.current.y + (e.clientY - panOrigin.current.startY),
    });
  };

  const handleCanvasPointerUp = () => {
    setIsPanning(false);
  };

  const updateSliderFromClientX = (clientX: number) => {
    const el = sliderRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSliderPct(Math.max(0, Math.min(100, pct)));
  };

  const renderOverlayBoxes = (list: Finding[]) => {
    if (!showBoxes) return null;
    const bboxCounts = new Map<string, number>();
    return list.map((f, idx) => {
      if (!f.bbox || f.bbox.length !== 4) return null;
      const [ymin, xmin, ymax, xmax] = f.bbox;
      const key = `${Math.round(ymin / 10)}_${Math.round(xmin / 10)}`;
      const stackIdx = bboxCounts.get(key) ?? 0;
      bboxCounts.set(key, stackIdx + 1);

      const isSelected = selectedFindingIdx === idx;
      const isCritical = f.severity === "CRITICAL";
      const color = isCritical ? "var(--vermilion)" : "var(--ochre)";
      const tint = isCritical ? "var(--vermilion-soft)" : "var(--ochre-soft)";
      const labelNum = String(idx + 1).padStart(2, "0");

      return (
        <div
          key={`${f.error_type}-${idx}`}
          style={{
            top: `${ymin / 10}%`,
            left: `${xmin / 10}%`,
            width: `${Math.max((xmax - xmin) / 10, 2)}%`,
            height: `${Math.max((ymax - ymin) / 10, 1.8)}%`,
            borderColor: color,
            borderWidth: isSelected ? "2px" : "1.5px",
            backgroundColor: isSelected ? tint : "transparent",
          }}
          className={`pointer-events-none absolute border transition-colors ${
            isSelected ? "z-20" : "z-10"
          }`}
        >
          {/* Precision 4-corner architectural registration brackets tightening on selection */}
          {isSelected && (
            <span
              key={`bracket-${idx}`}
              aria-hidden="true"
              className="bracket-tighten pointer-events-none absolute -inset-[5px]"
              style={{
                background:
                  `linear-gradient(${color}, ${color}) left top / 8px 1.5px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) left top / 1.5px 8px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) right top / 8px 1.5px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) right top / 1.5px 8px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) left bottom / 8px 1.5px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) left bottom / 1.5px 8px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) right bottom / 8px 1.5px no-repeat, ` +
                  `linear-gradient(${color}, ${color}) right bottom / 1.5px 8px no-repeat`,
              }}
            />
          )}

          <button
            type="button"
            data-finding-pin={idx + 1}
            onClick={() => onSelectFinding(isSelected ? null : idx)}
            aria-label={`Finding ${labelNum}: ${f.rule_id} ${f.error_type}`}
            title={`${labelNum} · ${f.rule_id} · ${f.error_type}`}
            style={{
              backgroundColor: color,
              left: `${-1 + stackIdx * 24}px`,
              top: "-18px",
            }}
            className={`pointer-events-auto absolute flex h-[18px] min-w-[21px] items-center justify-center rounded-[2px] px-1 font-mono text-[9px] font-medium text-white transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ink ${
              isSelected ? "opacity-100 ring-1 ring-ink" : "opacity-95"
            }`}
          >
            {isSelected && (
              <span
                aria-hidden="true"
                className="pin-radar-ring pointer-events-none absolute inset-0 rounded-[2px]"
                style={{ border: `1.5px solid ${color}` }}
              />
            )}
            {labelNum}
          </button>
        </div>
      );
    });
  };

  const imageWidthClass =
    panelFocus === "full" ? "w-full" : "w-[200%] max-w-none";
  const baseShiftX = panelFocus === "back" ? "-50%" : "0%";

  return (
    <div className="min-w-0">
      {/* Hairline Proofing Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-surface px-4 py-2.5">
        {!compareOpen ? (
          <>
            <div className="flex items-center gap-4 text-[12px]">
              {(
                [
                  { id: "full", label: "Full Sheet" },
                  { id: "front", label: "Front" },
                  { id: "back", label: "Back" },
                ] as const
              ).map((item) => {
                const active = panelFocus === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePanelFocus(item.id)}
                    className={`min-h-[32px] border-b-2 font-medium transition-colors ${
                      active
                        ? "border-ink text-ink"
                        : "border-transparent text-ink-muted hover:text-ink"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                className="flex min-h-[30px] min-w-[30px] items-center justify-center rounded-[2px] border border-rule bg-surface text-ink-secondary hover:border-ink-muted hover:text-ink"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="min-h-[30px] rounded-[2px] border border-rule bg-surface px-2 font-mono text-[10px] tabular-nums text-ink-secondary hover:border-ink-muted hover:text-ink"
              >
                {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() => setZoom(1.5)}
                className="hidden min-h-[30px] rounded-[2px] border border-rule bg-surface px-2 font-mono text-[10px] tabular-nums text-ink-secondary hover:border-ink-muted hover:text-ink sm:inline-flex sm:items-center"
              >
                150%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                className="flex min-h-[30px] min-w-[30px] items-center justify-center rounded-[2px] border border-rule bg-surface text-ink-secondary hover:border-ink-muted hover:text-ink"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowBoxes((b) => !b)}
                className={`ml-1.5 min-h-[30px] rounded-[2px] border px-2.5 font-mono text-[10px] uppercase tracking-[0.06em] transition-colors ${
                  showBoxes
                    ? "border-ink bg-ink text-surface"
                    : "border-rule bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                Annotations ({findings.length})
              </button>
            </div>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
              Comparing v{previousVersion?.version_number} vs v{version.version_number}
            </span>
            <div className="flex items-center gap-4 text-[12px]">
              {(
                [
                  { id: "side-by-side", label: "Side-by-Side" },
                  { id: "slider", label: "Curtain Wipe" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCompareStyle(m.id)}
                  className={`min-h-[30px] border-b-2 font-medium transition-colors ${
                    compareStyle === m.id
                      ? "border-ink text-ink"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Proof Board Body */}
      {compareOpen && previousVersion ? (
        <div className="space-y-4 bg-mat p-4 sm:p-6">
          {/* Flat Ruled Diff Strip */}
          <div className="grid grid-cols-1 gap-2 border border-rule bg-surface p-3 sm:grid-cols-3 sm:items-center">
            <div className="font-mono text-[11px] tabular-nums" style={{ color: "var(--botanical)" }}>
              {fixedIssues.length} Resolved
            </div>
            <div
              className="font-mono text-[11px] tabular-nums sm:text-center"
              style={{
                color:
                  remainingIssues.length > 0
                    ? "var(--vermilion)"
                    : "var(--ink-muted)",
              }}
            >
              {remainingIssues.length} Remaining
            </div>
            <div className="font-mono text-[10px] text-ink-secondary sm:text-right break-words">
              {fixedIssues.length > 0
                ? fixedIssues
                    .map((f) => `${f.found} → ${f.expected}`)
                    .slice(0, 2)
                    .join(" · ")
                : `v${previousVersion.version_number} → v${version.version_number}`}
            </div>
          </div>

          {compareStyle === "side-by-side" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-[3px] border border-rule bg-surface shadow-atelier">
                <div className="flex items-center justify-between border-b border-rule px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                  <span>v{previousVersion.version_number} · Prior</span>
                  <span>{previousVersion.check_findings.length} flags</span>
                </div>
                <div className="p-3">
                  <div className="paper-proof-frame relative overflow-hidden rounded-[2px] border border-black/10 p-1">
                    <img
                      src={resolveAssetUrl(previousVersion.image_url)}
                      alt={previousVersion.filename}
                      className="block h-auto w-full"
                    />
                    {showBoxes &&
                      previousVersion.check_findings.map((f, i) => {
                        if (!f.bbox) return null;
                        const [ymin, xmin, ymax, xmax] = f.bbox;
                        return (
                          <div
                            key={i}
                            style={{
                              top: `${ymin / 10}%`,
                              left: `${xmin / 10}%`,
                              width: `${Math.max((xmax - xmin) / 10, 2)}%`,
                              height: `${Math.max((ymax - ymin) / 10, 1.8)}%`,
                              borderColor: "var(--vermilion)",
                              backgroundColor: "var(--vermilion-soft)",
                            }}
                            className="absolute border"
                          />
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="rounded-[3px] border border-gold/60 bg-surface shadow-atelier">
                <div className="flex items-center justify-between border-b border-rule px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink">
                  <span>v{version.version_number} · Revised</span>
                  <span>{findings.length} flags</span>
                </div>
                <div className="p-3">
                  <div className="paper-proof-frame relative rounded-[2px] border border-black/10 p-1">
                    <img
                      src={resolveAssetUrl(version.image_url)}
                      alt={version.filename}
                      className="block h-auto w-full"
                    />
                    {renderOverlayBoxes(findings)}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[3px] border border-rule bg-surface p-3 shadow-atelier sm:p-5">
              <div className="crop-marks paper-proof-frame mx-auto max-w-[760px] rounded-[2px] p-1.5">
                <div
                  ref={sliderRef}
                  onPointerDown={(e) => {
                    sweepCancelledRef.current = true;
                    draggingSlider.current = true;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    updateSliderFromClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (!draggingSlider.current) return;
                    updateSliderFromClientX(e.clientX);
                  }}
                  onPointerUp={() => {
                    draggingSlider.current = false;
                  }}
                  className="relative cursor-ew-resize select-none touch-none overflow-hidden border border-black/10 bg-paper"
                >
                  <img
                    src={resolveAssetUrl(version.image_url)}
                    alt={`v${version.version_number}`}
                    draggable={false}
                    className="pointer-events-none block h-auto w-full"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                  >
                    <img
                      src={resolveAssetUrl(previousVersion.image_url)}
                      alt={`v${previousVersion.version_number}`}
                      draggable={false}
                      className="block h-auto w-full"
                    />
                  </div>
                  <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-[1px] bg-ink/85 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-surface">
                    v{previousVersion.version_number} Prior
                  </span>
                  <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-[1px] bg-action px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.08em] text-action-fg">
                    v{version.version_number} Revised
                  </span>
                  {/* Crisp 1px Vertical Hairline Curtain Divider */}
                  <div
                    style={{ left: `${sliderPct}%`, backgroundColor: "var(--ink-primary)" }}
                    className="pointer-events-none absolute inset-y-0 w-px -translate-x-1/2"
                  >
                    <div className="absolute left-1/2 top-1/2 flex h-10 w-6 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-[2px] border border-ink bg-surface">
                      <span className="h-3 w-px bg-ink" />
                    </div>
                  </div>
                </div>
              </div>
              <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                Drag divider horizontally to wipe between revisions
              </p>
            </div>
          )}
        </div>
      ) : (
        <div
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`relative h-[52vh] min-h-[340px] overflow-hidden bg-mat touch-none lg:h-[calc(100vh-176px)] lg:min-h-[540px] ${
            zoom > 1 || panelFocus !== "full"
              ? isPanning
                ? "cursor-grabbing"
                : "cursor-grab"
              : "cursor-default"
          }`}
        >
          <div className="flex h-full w-full items-center justify-center p-5 sm:p-8">
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: "center center",
                transition: isPanning
                  ? "none"
                  : "transform 300ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
              className="crop-marks paper-proof-frame relative w-full max-w-[920px] rounded-[2px] p-2"
            >
              <div className="overflow-hidden border border-black/10 bg-paper">
                <div
                  className={`relative ${imageWidthClass}`}
                  style={{ transform: `translateX(${baseShiftX})` }}
                >
                  <img
                    src={resolveAssetUrl(version.image_url)}
                    alt={version.filename}
                    draggable={false}
                    className="block h-auto w-full select-none"
                  />
                  {renderOverlayBoxes(findings)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sheet Margin Caption */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-surface px-4 py-2 font-mono text-[10px] text-ink-muted">
        <span className="truncate">{version.filename}</span>
        <span>
          {zoom > 1 ? "Drag to pan · " : ""}Click index tag to inspect finding
        </span>
      </div>
    </div>
  );
}
