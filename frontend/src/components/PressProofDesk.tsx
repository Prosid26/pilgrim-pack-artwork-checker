"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { resolveAssetUrl } from "@/lib/api";
import { WORKFLOW_STEPS } from "@/lib/format";
import {
  RULE_FAMILIES,
  artworkMatchesFamily,
  type RuleFamilyKey,
} from "@/lib/rules";
import type { ArtworkSummary } from "@/lib/types";

const LOUPE_SIZE = 168;
const LOUPE_ZOOM = 2.2;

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
  // Filmstrip spotlight candidates: A07, A11, A02, A01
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
  const [loupeVisible, setLoupeVisible] = useState(false);
  const [tapZoomed, setTapZoomed] = useState(false);
  const lensRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const activeArtwork =
    filmstrip.find((a) => a.code === selectedCode) || filmstrip[0] || null;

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

  // 5-Gate Sign-Off Ledger
  const gates = useMemo(() => {
    return WORKFLOW_STEPS.map((s) => ({
      code: `0${s.num}`,
      label: s.label,
      status: s.status as string,
      count: artworks.filter((a) => a.workflow_status === s.status).length,
    }));
  }, [artworks]);

  const maxPending = Math.max(0, ...gates.map((g) => g.count));
  const busiestStatus =
    maxPending > 0 ? gates.find((g) => g.count === maxPending)?.status || null : null;

  // Rule Group counts
  const ruleGroups = useMemo(() => {
    return RULE_FAMILIES.map((rf) => ({
      ...rf,
      count: artworks.filter((a) => artworkMatchesFamily(a, rf.key)).length,
    }));
  }, [artworks]);

  const handleMouseMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loupeEnabled || e.pointerType !== "mouse") return;
    const sheet = sheetRef.current;
    const lens = lensRef.current;
    if (!sheet || !lens || !activeArtwork) return;

    const r = sheet.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;

    if (x < 0 || y < 0 || x > r.width || y > r.height) {
      setLoupeVisible(false);
      return;
    }

    const tx = x - LOUPE_SIZE / 2;
    const ty = y - LOUPE_SIZE / 2;
    const bgX = -(x * LOUPE_ZOOM - LOUPE_SIZE / 2);
    const bgY = -(y * LOUPE_ZOOM - LOUPE_SIZE / 2);

    lens.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
    lens.style.backgroundSize = `${r.width * LOUPE_ZOOM}px ${r.height * LOUPE_ZOOM}px`;
    lens.style.backgroundPosition = `${bgX}px ${bgY}px`;
    if (!loupeVisible) setLoupeVisible(true);
  };

  return (
    <section className="grid grid-cols-1 border-b border-rule lg:grid-cols-12">
      {/* Left: Live Proof Mat with Real Optical 2.2x Print Loupe */}
      <div className="min-w-0 py-6 lg:col-span-7 lg:border-r lg:border-rule lg:pr-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span>Proof Sheet</span>
            <span className="text-ink-faint">·</span>
            <span className="font-medium text-ink">
              {activeArtwork ? `${activeArtwork.code} · v${activeArtwork.latest_version_number}` : "—"}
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
                    ? "0 Preflight Flags"
                    : `${activeArtwork.issue_count} Preflight ${
                        activeArtwork.issue_count === 1 ? "Flag" : "Flags"
                      }`}
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            data-loupe-toggle="true"
            onClick={() => {
              setLoupeEnabled((v) => {
                const next = !v;
                if (!next) {
                  setLoupeVisible(false);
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

        {/* Stone Cutting-Mat Surface */}
        <div className="rounded-[2px] border border-rule bg-mat p-5 sm:p-7">
          <div className="crop-marks mx-auto max-w-[660px] bg-surface">
            <div
              ref={sheetRef}
              onPointerMove={handleMouseMove}
              onPointerLeave={() => setLoupeVisible(false)}
              onClick={() => {
                if (!loupeEnabled) return;
                // Tap-to-inspect zoom on touch screens
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setTapZoomed((z) => !z);
                }
              }}
              className={`relative overflow-hidden border border-rule bg-surface ${
                loupeEnabled ? "lg:cursor-none cursor-zoom-in" : "cursor-default"
              }`}
            >
              {activeArtwork ? (
                <img
                  src={resolveAssetUrl(activeArtwork.thumbnail_url)}
                  alt={`${activeArtwork.code} ${activeArtwork.product_name} proof sheet`}
                  draggable={false}
                  className={`block h-auto w-full select-none transition-transform duration-200 ${
                    tapZoomed ? "scale-[1.75] cursor-zoom-out" : "scale-100"
                  }`}
                />
              ) : (
                <div className="skeleton-shimmer aspect-[1204/956] w-full" />
              )}

              {/* 2.2x Linen-Tester Optical Print Loupe (desktop hover) */}
              {activeArtwork && loupeEnabled && (
                <div
                  ref={lensRef}
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-0 top-0 hidden rounded-full border-2 lg:block ${
                    loupeVisible ? "opacity-100" : "opacity-0"
                  }`}
                  style={{
                    width: `${LOUPE_SIZE}px`,
                    height: `${LOUPE_SIZE}px`,
                    borderColor: "var(--loupe-rim)",
                    backgroundColor: "var(--bg-surface)",
                    backgroundImage: `url(${resolveAssetUrl(activeArtwork.thumbnail_url)})`,
                    backgroundRepeat: "no-repeat",
                    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.45)",
                    willChange: "transform, background-position",
                    transition: "opacity 110ms ease",
                  }}
                >
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-[2px] bg-ink/85 px-1.5 py-0.5 font-mono text-[9px] text-surface">
                    2.2×
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-muted">
            <span className="truncate">
              {activeArtwork?.product_name || "Select a proof below"}
            </span>
            <span className="hidden sm:inline">
              {loupeEnabled
                ? "Hover proof to inspect 6pt type at 2.2×"
                : "Loupe paused"}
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

      {/* Right: Editorial Preflight & Sign-Off Ledger */}
      <div className="flex min-w-0 flex-col justify-between divide-y divide-rule py-6 lg:col-span-5 lg:pl-8">
        {/* Section 1: Batch Readiness Bar */}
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
              }}
              className="h-full border-r border-surface last:border-r-0 transition-all"
            />
            <button
              type="button"
              aria-label={`In sign-off: ${inSignOffCount}`}
              onClick={() => onSelectReadiness("in_review")}
              style={{
                width: `${(inSignOffCount / total) * 100}%`,
                backgroundColor: "var(--pressblue)",
              }}
              className="h-full border-r border-surface last:border-r-0 transition-all"
            />
            <button
              type="button"
              aria-label={`Held for revision: ${heldCount}`}
              onClick={() => onSelectReadiness("errors")}
              style={{
                width: `${(heldCount / total) * 100}%`,
                backgroundColor: "var(--vermilion)",
              }}
              className="h-full transition-all"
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

        {/* Section 2: 5-Gate Sign-Off Ledger */}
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

          <div className="divide-y divide-rule border-t border-b border-rule">
            {gates.map((g) => {
              const active = gateFilter === g.status;
              const isBusiest = g.status === busiestStatus;
              const pct = Math.min(100, (g.count / total) * 100);
              return (
                <button
                  key={g.status}
                  type="button"
                  data-ledger-gate={g.status}
                  onClick={() => onSelectGate(active ? null : g.status)}
                  className={`relative flex min-h-[42px] w-full items-center justify-between gap-3 px-1.5 py-2.5 text-left transition-colors ${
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
                  <span className="shrink-0 font-mono text-[12px] font-medium tabular-nums text-ink">
                    {g.count}
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 h-[2px] transition-all duration-300"
                    style={{
                      width: `${pct}%`,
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

        {/* Section 3: Findings by Rule Group */}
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

          <div className="divide-y divide-rule border-t border-b border-rule">
            {ruleGroups.map((rf) => {
              const active = familyFilter === rf.key;
              const pct = Math.min(100, (rf.count / total) * 100);
              return (
                <button
                  key={rf.key}
                  type="button"
                  data-rule-group={rf.key}
                  onClick={() => onSelectFamily(active ? null : rf.key)}
                  className={`relative flex min-h-[42px] w-full items-center justify-between gap-3 px-1.5 py-2.5 text-left transition-colors ${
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
                    className="shrink-0 font-mono text-[12px] font-medium tabular-nums"
                    style={{
                      color: rf.count > 0 ? "var(--vermilion)" : "var(--botanical)",
                    }}
                  >
                    {rf.count} {rf.count === 1 ? "SKU" : "SKUs"}
                  </span>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-0 h-[2px] transition-all duration-300"
                    style={{
                      width: `${pct}%`,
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
