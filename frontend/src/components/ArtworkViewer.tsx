"use client";

import { useState } from "react";
import {
  Maximize2,
  Columns2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { resolveAssetUrl } from "@/lib/api";
import type { ArtworkVersion, Finding } from "@/lib/types";

export function ArtworkViewer({
  version,
  previousVersion,
  selectedFindingIdx,
  onSelectFinding,
}: {
  version: ArtworkVersion;
  previousVersion: ArtworkVersion | null;
  selectedFindingIdx: number | null;
  onSelectFinding: (idx: number | null) => void;
}) {
  const [panelView, setPanelView] = useState<"full" | "front" | "back">("full");
  const [showBoxes, setShowBoxes] = useState(true);
  const [compareMode, setCompareMode] = useState(false);

  const findings = version.check_findings || [];

  // Compute version diff when comparing with previous version
  const prevErrors = new Set(
    (previousVersion?.check_findings || []).map((f) => `${f.error_type}|${f.found}`)
  );
  const currErrors = new Set(findings.map((f) => `${f.error_type}|${f.found}`));
  const fixedIssues = (previousVersion?.check_findings || []).filter(
    (f) => !currErrors.has(`${f.error_type}|${f.found}`)
  );
  const newIssues = findings.filter(
    (f) => !prevErrors.has(`${f.error_type}|${f.found}`)
  );

  // Compute CSS transform for Front / Back zoom on 50/50 split flat artwork
  const zoomStyle =
    panelView === "front"
      ? "w-[200%] max-w-none translate-x-0"
      : panelView === "back"
      ? "w-[200%] max-w-none -translate-x-1/2"
      : "w-full";

  const renderOverlayBoxes = (list: Finding[]) => {
    if (!showBoxes) return null;
    return list.map((f, idx) => {
      if (!f.bbox || f.bbox.length !== 4) return null;
      const [ymin, xmin, ymax, xmax] = f.bbox;
      const isSelected = selectedFindingIdx === idx;
      const isCritical = f.severity === "CRITICAL";
      const top = ymin / 10;
      const left = xmin / 10;
      const height = (ymax - ymin) / 10;
      const width = (xmax - xmin) / 10;

      return (
        <button
          key={`${f.error_type}-${idx}`}
          type="button"
          onClick={() => onSelectFinding(isSelected ? null : idx)}
          title={`${f.rule_id} · ${f.error_type}: ${f.detail}`}
          style={{
            top: `${top}%`,
            left: `${left}%`,
            width: `${Math.max(width, 2)}%`,
            height: `${Math.max(height, 1.8)}%`,
          }}
          className={`absolute rounded-[3px] border-2 transition-all focus:outline-none ${
            isSelected
              ? isCritical
                ? "border-rose-600 bg-rose-500/20 ring-4 ring-rose-500/30 z-20"
                : "border-amber-500 bg-amber-400/25 ring-4 ring-amber-400/30 z-20"
              : isCritical
              ? "border-rose-500/85 bg-rose-500/10 hover:bg-rose-500/20 z-10"
              : "border-amber-500/85 bg-amber-400/10 hover:bg-amber-400/20 z-10"
          }`}
        >
          <span
            className={`absolute -top-5 left-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm ${
              isSelected
                ? isCritical
                  ? "bg-rose-700"
                  : "bg-amber-600"
                : isCritical
                ? "bg-rose-600/90 opacity-0 group-hover/canvas:opacity-100"
                : "bg-amber-600/90 opacity-0 group-hover/canvas:opacity-100"
            }`}
          >
            {f.rule_id}
          </span>
        </button>
      );
    });
  };

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-sm">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5 text-xs font-medium">
          {(
            [
              { id: "full", label: "Full Pack" },
              { id: "front", label: "Front Panel" },
              { id: "back", label: "Back Panel" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setCompareMode(false);
                setPanelView(item.id);
              }}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                !compareMode && panelView === item.id
                  ? "bg-white text-ink shadow-sm"
                  : "text-zinc-600 hover:text-ink"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowBoxes((b) => !b)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
              showBoxes
                ? "border-pilgrim/30 bg-pilgrim-soft text-pilgrim"
                : "border-zinc-200 bg-white text-zinc-600 hover:text-ink"
            }`}
          >
            {showBoxes ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            Overlays ({findings.length})
          </button>

          {previousVersion && (
            <button
              type="button"
              onClick={() => setCompareMode((m) => !m)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                compareMode
                  ? "border-pilgrim bg-pilgrim text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              {compareMode ? (
                <Maximize2 className="h-3.5 w-3.5" />
              ) : (
                <Columns2 className="h-3.5 w-3.5" />
              )}
              Compare vs v{previousVersion.version_number}
            </button>
          )}
        </div>
      </div>

      {/* Viewer Canvas */}
      {compareMode && previousVersion ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2 text-xs">
                <span className="font-semibold text-zinc-700">
                  Previous: v{previousVersion.version_number}
                </span>
                <span className="text-zinc-500">
                  {previousVersion.check_findings.length} issue(s)
                </span>
              </div>
              <div className="relative bg-zinc-100/80 p-2">
                <div className="relative w-full overflow-hidden rounded-lg">
                  <img
                    src={resolveAssetUrl(previousVersion.image_url)}
                    alt={previousVersion.filename}
                    className="block w-full h-auto"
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
                            width: `${(xmax - xmin) / 10}%`,
                            height: `${(ymax - ymin) / 10}%`,
                          }}
                          className="absolute rounded-[2px] border-2 border-rose-500/80 bg-rose-500/15"
                        />
                      );
                    })}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-pilgrim/40 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-zinc-100 bg-pilgrim-soft/50 px-3 py-2 text-xs">
                <span className="font-semibold text-pilgrim">
                  Current: v{version.version_number}
                </span>
                <span className="text-pilgrim">
                  {findings.length} issue(s)
                </span>
              </div>
              <div className="relative bg-zinc-100/80 p-2">
                <div className="group/canvas relative w-full overflow-hidden rounded-lg">
                  <img
                    src={resolveAssetUrl(version.image_url)}
                    alt={version.filename}
                    className="block w-full h-auto"
                  />
                  {renderOverlayBoxes(findings)}
                </div>
              </div>
            </div>
          </div>

          {/* Structured Version Diff */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Diff Summary: v{previousVersion.version_number} → v
              {version.version_number}
            </h4>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Resolved Issues ({fixedIssues.length})
                </div>
                {fixedIssues.length === 0 ? (
                  <p className="mt-1.5 text-xs text-emerald-800/80">
                    No issues resolved compared to v
                    {previousVersion.version_number}.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {fixedIssues.map((f, idx) => (
                      <li key={idx} className="text-xs text-emerald-900">
                        <span className="font-mono font-semibold">
                          {f.error_type}
                        </span>
                        <span className="mt-0.5 block text-[11px] font-medium text-emerald-800">
                          {f.found} → {f.expected}
                        </span>
                        <span className="block text-[11px] text-emerald-800/80">
                          {f.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  Remaining / New Issues ({newIssues.length})
                </div>
                {newIssues.length === 0 ? (
                  <p className="mt-1.5 text-xs text-rose-800/80">
                    Zero new or remaining issues detected in v
                    {version.version_number}.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1.5">
                    {newIssues.map((f, idx) => (
                      <li key={idx} className="text-xs text-rose-900">
                        <span className="font-mono font-semibold">
                          {f.error_type}
                        </span>
                        <span className="block text-[11px] text-rose-800/90">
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
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm">
          <div className="overflow-hidden rounded-xl bg-zinc-100/70">
            <div className={`transition-transform duration-300 ease-out ${zoomStyle}`}>
              <div className="group/canvas relative w-full">
                <img
                  src={resolveAssetUrl(version.image_url)}
                  alt={version.filename}
                  className="block w-full h-auto select-none"
                />
                {renderOverlayBoxes(findings)}
              </div>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-zinc-500">
            <span className="font-mono truncate">{version.filename}</span>
            <span>
              Click any finding on the right to spotlight its bounding box
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
