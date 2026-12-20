"use client";

import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Ruler,
  Info,
  Crosshair,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import type { ArtworkVersion } from "@/lib/types";

export function CheckReportTab({
  artworkId,
  version,
  selectedFindingIdx,
  onSelectFinding,
}: {
  artworkId: number;
  version: ArtworkVersion;
  selectedFindingIdx: number | null;
  onSelectFinding: (idx: number | null) => void;
}) {
  const findings = version.check_findings || [];
  const leg = version.legibility_metrics || {};
  const isPass = findings.length === 0;

  const threshold = leg.threshold ?? 0.8;

  return (
    <div className="space-y-4">
      {/* Human-in-the-loop disclaimer banner */}
      <div
        className={`rounded-xl border p-4 ${
          isPass
            ? "border-emerald-200 bg-emerald-50/70"
            : "border-rose-200 bg-rose-50/70"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {isPass ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            )}
            <div>
              <h3
                className={`text-sm font-semibold ${
                  isPass ? "text-emerald-950" : "text-rose-950"
                }`}
              >
                {isPass
                  ? "Automated Check Passed — 0 Issues Found"
                  : `Automated Check Flagged ${findings.length} Compliance ${
                      findings.length === 1 ? "Issue" : "Issues"
                    }`}
              </h3>
              <p
                className={`mt-1 flex items-center gap-1.5 text-xs ${
                  isPass ? "text-emerald-800" : "text-rose-800"
                }`}
              >
                <Info className="h-3.5 w-3.5 shrink-0" />
                Automated check assists reviewers — human approvals required for
                print release.
              </p>
            </div>
          </div>

          <a
            href={`${API_BASE_URL}/api/artworks/${artworkId}/export-csv?version_id=${version.id}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-ink shadow-sm hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5 text-zinc-600" />
            Export Check Report (CSV)
          </a>
        </div>
      </div>

      {/* Findings List */}
      {isPass ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-5 text-center">
          <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-500" />
          <p className="mt-2 text-sm font-medium text-ink">
            All mandatory declarations, legibility, and claims checks passed.
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            CSV export records <code>error_type = NONE</code> for this version.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {findings.map((f, idx) => {
            const isSelected = selectedFindingIdx === idx;
            const isCritical = f.severity === "CRITICAL";
            return (
              <div
                key={`${f.error_type}-${idx}`}
                onClick={() => onSelectFinding(isSelected ? null : idx)}
                className={`cursor-pointer rounded-xl border p-4 transition-all ${
                  isSelected
                    ? isCritical
                      ? "border-rose-500 bg-rose-50/40 ring-2 ring-rose-500/20 shadow-sm"
                      : "border-amber-500 bg-amber-50/40 ring-2 ring-amber-400/20 shadow-sm"
                    : "border-zinc-200 bg-white hover:border-zinc-300"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        isCritical
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {f.error_type}
                    </span>
                    <span className="rounded-md bg-pilgrim-soft px-2 py-0.5 text-[11px] font-semibold text-pilgrim">
                      {f.rule_id}
                    </span>
                    <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                      {f.panel} · {f.location}
                    </span>
                  </div>
                  {f.bbox && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
                      <Crosshair className="h-3 w-3" />
                      {isSelected ? "Highlighted" : "Locate"}
                    </span>
                  )}
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-ink">
                  {f.detail}
                </p>

                <div className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-zinc-100 bg-alabaster p-2.5 text-xs sm:grid-cols-2">
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Expected
                    </span>
                    <span className="mt-0.5 block font-medium text-emerald-800 break-words">
                      {f.expected}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Found on Pack
                    </span>
                    <span className="mt-0.5 block font-medium text-rose-800 break-words">
                      {f.found}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deterministic CV Legibility Card (Rule 2.1) */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-pilgrim" />
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
              CV Legibility Metrics (Rule 2.1)
            </h4>
          </div>
          <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] text-zinc-600">
            Min ratio ≥ {threshold.toFixed(2)}×
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-zinc-100 bg-alabaster p-2.5">
            <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Ingredients
            </span>
            <span className="mt-1 block text-lg font-semibold tabular-nums text-ink">
              {leg.ingredients_px != null ? `${leg.ingredients_px} px` : "—"}
            </span>
            <span className="text-[10px] text-zinc-500">Baseline text</span>
          </div>

          <div
            className={`rounded-lg border p-2.5 ${
              leg.mrp_too_small
                ? "border-rose-200 bg-rose-50"
                : "border-zinc-100 bg-alabaster"
            }`}
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              MRP Line
            </span>
            <span
              className={`mt-1 block text-lg font-semibold tabular-nums ${
                leg.mrp_too_small ? "text-rose-700" : "text-ink"
              }`}
            >
              {leg.mrp_px != null ? `${leg.mrp_px} px` : "—"}
            </span>
            <span
              className={`text-[10px] font-medium ${
                leg.mrp_too_small ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              {leg.mrp_ratio != null
                ? `${leg.mrp_ratio.toFixed(2)}× baseline`
                : "Not present"}
            </span>
          </div>

          <div
            className={`rounded-lg border p-2.5 ${
              leg.net_qty_too_small
                ? "border-rose-200 bg-rose-50"
                : "border-zinc-100 bg-alabaster"
            }`}
          >
            <span className="block text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Net Qty Line
            </span>
            <span
              className={`mt-1 block text-lg font-semibold tabular-nums ${
                leg.net_qty_too_small ? "text-rose-700" : "text-ink"
              }`}
            >
              {leg.net_qty_px != null ? `${leg.net_qty_px} px` : "—"}
            </span>
            <span
              className={`text-[10px] font-medium ${
                leg.net_qty_too_small ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              {leg.net_qty_ratio != null
                ? `${leg.net_qty_ratio.toFixed(2)}× baseline`
                : "Not present"}
            </span>
          </div>
        </div>
        <p className="mt-2.5 text-[11px] text-zinc-500">
          Measured deterministically via OpenCV/Pillow horizontal ink projection
          ({version.extraction_source === "gemini_vision"
            ? "live Gemini Vision bboxes"
            : "cached extraction bboxes"}
          ).
        </p>
      </div>
    </div>
  );
}
