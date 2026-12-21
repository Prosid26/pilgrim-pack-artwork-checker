"use client";

import { useEffect, useRef, useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  Columns2,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  Move,
} from "lucide-react";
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

  const findings = version.check_findings || [];

  // Reset pan when switching version or panel focus
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    if (panelFocus === "full") setZoom(1);
  }, [version.id, panelFocus]);

  // Compute version diff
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
    if (next === "full") setZoom(1);
    else setZoom(1.0);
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
      const accentColor = isCritical ? "var(--danger)" : "var(--warn)";
      const softBg = isCritical ? "var(--danger-soft)" : "var(--warn-soft)";
      const top = ymin / 10;
      const left = xmin / 10;
      const height = Math.max((ymax - ymin) / 10, 1.8);
      const width = Math.max((xmax - xmin) / 10, 2);

      return (
        <div
          key={`${f.error_type}-${idx}`}
          style={{
            top: `${top}%`,
            left: `${left}%`,
            width: `${width}%`,
            height: `${height}%`,
            borderColor: accentColor,
            backgroundColor: isSelected ? softBg : "rgba(220, 38, 38, 0.06)",
            boxShadow: isSelected ? `0 0 0 4px ${softBg}` : undefined,
          }}
          className={`pointer-events-none absolute rounded-[4px] border-2 transition-all ${
            isSelected ? "z-20" : "z-10"
          }`}
        >
          <button
            type="button"
            data-finding-pin={idx + 1}
            onClick={() => onSelectFinding(isSelected ? null : idx)}
            aria-label={`Issue ${idx + 1}: ${f.rule_id} ${f.error_type}`}
            title={`#${idx + 1} · ${f.rule_id} · ${f.error_type}`}
            style={{
              backgroundColor: accentColor,
              left: `${-10 + stackIdx * 24}px`,
              top: "-11px",
            }}
            className={`pointer-events-auto absolute flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white shadow-sm transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              isSelected ? "scale-110 ring-2 ring-white/90" : ""
            }`}
          >
            {idx + 1}
          </button>
        </div>
      );
    });
  };

  // Transform class for full / front / back view
  const imageWidthClass =
    panelFocus === "full" ? "w-full" : "w-[200%] max-w-none";
  const baseShiftX = panelFocus === "back" ? "-50%" : "0%";

  return (
    <div className="space-y-3 min-w-0">
      {/* Studio Floating Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface p-2 shadow-card">
        {!compareOpen ? (
          <>
            {/* Panel Focus */}
            <div className="flex items-center gap-0.5 rounded-lg bg-subtle p-0.5 text-[11px] font-medium">
              {(
                [
                  { id: "full", label: "Full" },
                  { id: "front", label: "Front" },
                  { id: "back", label: "Back" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePanelFocus(item.id)}
                  className={`min-h-[34px] rounded-md px-2.5 transition-colors ${
                    panelFocus === item.id
                      ? "bg-surface text-primary shadow-card"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Zoom controls */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-hairline bg-surface text-secondary hover:bg-subtle hover:text-primary"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="min-h-[34px] rounded-lg border border-hairline bg-surface px-2 font-mono text-[11px] tabular-nums text-secondary hover:bg-subtle"
                title="Reset to Fit"
              >
                {zoom === 1 ? "Fit" : `${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() => setZoom(1.5)}
                className="hidden min-h-[34px] rounded-lg border border-hairline bg-surface px-2 font-mono text-[11px] tabular-nums text-secondary hover:bg-subtle sm:inline-flex sm:items-center"
              >
                150%
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-hairline bg-surface text-secondary hover:bg-subtle hover:text-primary"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setShowBoxes((b) => !b)}
                className={`ml-1 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  showBoxes
                    ? "border-accent/40 bg-accent-soft text-accent"
                    : "border-hairline bg-surface text-muted hover:text-primary"
                }`}
              >
                {showBoxes ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>Overlays ({findings.length})</span>
              </button>
            </div>
          </>
        ) : (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-primary">
              Comparing v{previousVersion?.version_number} vs v
              {version.version_number}
            </span>
            <div className="flex items-center gap-1 rounded-lg bg-subtle p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setCompareStyle("side-by-side")}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 transition-colors ${
                  compareStyle === "side-by-side"
                    ? "bg-surface text-primary shadow-card"
                    : "text-muted hover:text-primary"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                Side-by-Side
              </button>
              <button
                type="button"
                onClick={() => setCompareStyle("slider")}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 transition-colors ${
                  compareStyle === "slider"
                    ? "bg-surface text-primary shadow-card"
                    : "text-muted hover:text-primary"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Slider
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Proofing Canvas */}
      {compareOpen && previousVersion ? (
        <div className="space-y-3">
          {compareStyle === "side-by-side" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
                <div className="flex items-center justify-between border-b border-hairline px-3 py-2 text-xs">
                  <span className="font-mono font-semibold text-secondary">
                    v{previousVersion.version_number} (Before)
                  </span>
                  <span className="text-[11px] text-muted tabular-nums">
                    {previousVersion.check_findings.length} issue(s)
                  </span>
                </div>
                <div className="studio-dot-grid p-2.5">
                  <div className="relative overflow-hidden rounded-lg bg-surface">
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
                              borderColor: "var(--danger)",
                              backgroundColor: "var(--danger-soft)",
                            }}
                            className="absolute rounded-[3px] border-2"
                          />
                        );
                      })}
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-accent/50 bg-surface shadow-card">
                <div className="flex items-center justify-between border-b border-hairline bg-accent-soft px-3 py-2 text-xs">
                  <span className="font-mono font-semibold text-accent">
                    v{version.version_number} (After)
                  </span>
                  <span className="text-[11px] font-medium text-accent tabular-nums">
                    {findings.length} issue(s)
                  </span>
                </div>
                <div className="studio-dot-grid p-2.5">
                  <div className="relative overflow-hidden rounded-lg bg-surface">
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
            <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
              <div className="studio-dot-grid p-3">
                <div
                  ref={sliderRef}
                  onPointerDown={(e) => {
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
                  className="relative select-none touch-none overflow-hidden rounded-xl border border-hairline bg-surface cursor-ew-resize"
                >
                  {/* After (full base layer) */}
                  <img
                    src={resolveAssetUrl(version.image_url)}
                    alt={`v${version.version_number}`}
                    draggable={false}
                    className="block h-auto w-full pointer-events-none"
                  />
                  {/* Before (clipped layer) */}
                  <div
                    className="absolute inset-0 overflow-hidden pointer-events-none"
                    style={{
                      clipPath: `inset(0 ${100 - sliderPct}% 0 0)`,
                    }}
                  >
                    <img
                      src={resolveAssetUrl(previousVersion.image_url)}
                      alt={`v${previousVersion.version_number}`}
                      draggable={false}
                      className="block h-auto w-full"
                    />
                  </div>
                  {/* Labels */}
                  <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/65 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                    v{previousVersion.version_number} Before
                  </span>
                  <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold text-accent-fg">
                    v{version.version_number} After
                  </span>
                  {/* Drag Handle */}
                  <div
                    style={{ left: `${sliderPct}%` }}
                    className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent shadow"
                  >
                    <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface bg-accent text-accent-fg shadow-float">
                      <SlidersHorizontal className="h-4 w-4" />
                    </div>
                  </div>
                </div>
              </div>
              <p className="border-t border-hairline px-3 py-2 text-center text-[11px] text-muted">
                Drag slider left or right to compare v
                {previousVersion.version_number} and v{version.version_number}
              </p>
            </div>
          )}

          {/* Compact Structured Diff Summary */}
          <div className="rounded-xl border border-hairline bg-surface p-4 shadow-card">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Diff Summary: v{previousVersion.version_number} → v
              {version.version_number}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--pass-soft)",
                  borderColor: "var(--pass)",
                }}
              >
                <div
                  className="flex items-center gap-1.5 text-xs font-semibold"
                  style={{ color: "var(--pass)" }}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Resolved ({fixedIssues.length})
                </div>
                {fixedIssues.length === 0 ? (
                  <p className="mt-1.5 text-xs text-secondary">
                    No prior defects resolved in v{version.version_number}.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {fixedIssues.map((f, idx) => (
                      <li key={idx} className="text-xs text-primary">
                        <span className="font-mono text-[11px] font-semibold">
                          {f.error_type}
                        </span>
                        <span className="mt-0.5 block font-mono text-[11px] text-secondary break-words">
                          {f.found} → {f.expected}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor:
                    remainingIssues.length > 0
                      ? "var(--danger-soft)"
                      : "var(--bg-subtle)",
                  borderColor:
                    remainingIssues.length > 0
                      ? "var(--danger)"
                      : "var(--border-hairline)",
                }}
              >
                <div
                  className="flex items-center gap-1.5 text-xs font-semibold"
                  style={{
                    color:
                      remainingIssues.length > 0
                        ? "var(--danger)"
                        : "var(--text-secondary)",
                  }}
                >
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Remaining / New ({remainingIssues.length})
                </div>
                {remainingIssues.length === 0 ? (
                  <p className="mt-1.5 text-xs text-secondary">
                    Zero remaining or newly introduced defects.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {remainingIssues.map((f, idx) => (
                      <li key={idx} className="text-xs text-primary">
                        <span className="font-mono text-[11px] font-semibold">
                          {f.error_type}
                        </span>
                        <span className="block text-[11px] text-secondary break-words">
                          {f.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
          <div
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`studio-dot-grid relative h-[52vh] min-h-[340px] lg:h-[calc(100vh-225px)] lg:min-h-[520px] overflow-hidden touch-none ${
              zoom > 1 || panelFocus !== "full"
                ? isPanning
                  ? "cursor-grabbing"
                  : "cursor-grab"
                : "cursor-default"
            }`}
          >
            <div className="flex h-full w-full items-center justify-center p-4">
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                className="relative w-full max-w-[960px] transition-transform duration-150 ease-out"
              >
                <div className="overflow-hidden rounded-lg border border-hairline bg-surface shadow-card">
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-3.5 py-2 text-[11px] text-muted">
            <span className="truncate font-mono">{version.filename}</span>
            <span className="inline-flex items-center gap-1">
              <Move className="h-3 w-3" />
              {zoom > 1 ? "Drag to pan · " : ""}Click a pin to sync with issue card
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
