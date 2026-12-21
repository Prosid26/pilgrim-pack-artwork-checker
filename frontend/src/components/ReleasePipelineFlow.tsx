"use client";

import { useMemo, useState } from "react";
import { formatDuration, WORKFLOW_STEPS } from "@/lib/format";
import type { ArtworkSummary } from "@/lib/types";

export function ReleasePipelineFlow({
  artworks,
  gateFilter,
  onSelectGate,
}: {
  artworks: ArtworkSummary[];
  gateFilter: string | null;
  onSelectGate: (status: string | null) => void;
}) {
  const [hoveredStatus, setHoveredStatus] = useState<string | null>(null);

  const stages = useMemo(() => {
    const items = [
      ...WORKFLOW_STEPS.map((s) => {
        const group = artworks.filter((a) => a.workflow_status === s.status);
        const avgWait =
          group.length > 0
            ? Math.round(
                group.reduce((acc, a) => acc + a.waiting_seconds, 0) /
                  group.length
              )
            : 0;
        return {
          code: `0${s.num}`,
          label: s.label,
          status: s.status as string,
          count: group.length,
          avgWait,
          isFinal: false,
          color: "var(--info)",
        };
      }),
      {
        code: "OK",
        label: "Print Ready",
        status: "READY_TO_PRINT",
        count: artworks.filter((a) => a.workflow_status === "READY_TO_PRINT")
          .length,
        avgWait: 0,
        isFinal: true,
        color: "var(--pass)",
      },
    ];
    return items;
  }, [artworks]);

  const maxPending = Math.max(
    0,
    ...stages.filter((s) => !s.isFinal).map((s) => s.count)
  );
  const bottleneckStatus =
    maxPending > 0
      ? stages.find((s) => !s.isFinal && s.count === maxPending)?.status || null
      : null;

  const totalFlow = Math.max(
    1,
    stages.reduce((acc, s) => acc + s.count, 0)
  );

  const focusedStage =
    stages.find((s) => s.status === (hoveredStatus || gateFilter)) || null;

  return (
    <div className="flex h-full min-w-0 flex-col justify-between rounded-2xl border border-hairline bg-surface p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            Release Flow Telemetry
          </div>
          <h2 className="mt-1 text-base font-semibold tracking-[-0.02em] text-primary">
            Five-Gate Approval Pipeline
          </h2>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          {focusedStage ? (
            <span className="font-mono tabular-nums text-secondary">
              {focusedStage.label}: {focusedStage.count} SKU
              {focusedStage.avgWait > 0
                ? ` · avg dwell ${formatDuration(focusedStage.avgWait)}`
                : ""}
            </span>
          ) : bottleneckStatus ? (
            <span style={{ color: "var(--warn)" }} className="font-medium">
              Bottleneck ·{" "}
              {stages.find((s) => s.status === bottleneckStatus)?.label}
            </span>
          ) : null}
          {gateFilter && (
            <button
              type="button"
              onClick={() => onSelectGate(null)}
              className="font-medium text-accent hover:underline"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Continuous Proportional Flow Bar */}
      <div className="mt-5">
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-subtle">
          {stages.map((s) => {
            if (s.count === 0) return null;
            const pct = (s.count / totalFlow) * 100;
            const isBottleneck = s.status === bottleneckStatus;
            const isActive = gateFilter === s.status;
            const isDim = gateFilter !== null && !isActive;
            return (
              <button
                key={s.status}
                type="button"
                aria-label={`${s.label}: ${s.count}`}
                onClick={() =>
                  onSelectGate(gateFilter === s.status ? null : s.status)
                }
                onMouseEnter={() => setHoveredStatus(s.status)}
                onMouseLeave={() => setHoveredStatus(null)}
                style={{
                  width: `${pct}%`,
                  backgroundColor: s.isFinal
                    ? "var(--pass)"
                    : isBottleneck
                    ? "var(--warn)"
                    : "var(--info)",
                  opacity: isDim ? 0.28 : 1,
                }}
                className="h-full border-r border-surface last:border-r-0 transition-all duration-500"
              />
            );
          })}
        </div>
      </div>

      {/* Stepped Gate Cards (wraps cleanly on mobile) */}
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {stages.map((s) => {
          const active = gateFilter === s.status;
          const isBottleneck = s.status === bottleneckStatus && !s.isFinal;
          return (
            <button
              key={s.status}
              type="button"
              data-pipeline-gate={s.status}
              onMouseEnter={() => setHoveredStatus(s.status)}
              onMouseLeave={() => setHoveredStatus(null)}
              onClick={() =>
                onSelectGate(gateFilter === s.status ? null : s.status)
              }
              className={`flex min-h-[104px] min-w-0 flex-col justify-between rounded-xl border p-3 text-left transition-all focus:outline-none ${
                active
                  ? "border-accent bg-accent-soft"
                  : isBottleneck
                  ? "border-warn/50 bg-subtle/40 hover:border-warn"
                  : "border-hairline bg-subtle/30 hover:border-muted/40 hover:bg-subtle/70"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] font-medium text-caption">
                  {s.code}
                </span>
                {isBottleneck && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: "var(--warn)" }}
                    title="Current bottleneck"
                  />
                )}
              </div>

              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-primary">
                {s.count}
              </div>

              <div className="mt-1">
                <div className="truncate text-[11px] font-medium text-secondary">
                  {s.label}
                </div>
                <div className="truncate font-mono text-[9px] tabular-nums text-caption">
                  {isBottleneck
                    ? "Bottleneck"
                    : s.avgWait > 0
                    ? formatDuration(s.avgWait)
                    : s.isFinal
                    ? "Released"
                    : "Clear"}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
