"use client";

import { ShieldCheck, ArrowRight, Clock } from "lucide-react";
import {
  formatDuration,
  formatRoleLabel,
  formatTimestamp,
  truncateHash,
} from "@/lib/format";
import type { AuditLogEntry } from "@/lib/types";

function actionStyle(action: string): { bg: string; color: string } {
  switch (action) {
    case "MARKED_READY_TO_PRINT":
      return { bg: "var(--accent)", color: "var(--accent-fg)" };
    case "APPROVED":
      return { bg: "var(--pass-soft)", color: "var(--pass)" };
    case "REJECTED":
      return { bg: "var(--warn-soft)", color: "var(--warn)" };
    case "UPLOADED":
      return { bg: "var(--info-soft)", color: "var(--info)" };
    default:
      return { bg: "var(--bg-subtle)", color: "var(--text-secondary)" };
  }
}

export function AuditLogTab({ logs }: { logs: AuditLogEntry[] }) {
  return (
    <div className="space-y-3 min-w-0">
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs"
        style={{
          backgroundColor: "var(--pass-soft)",
          borderColor: "var(--pass)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2 text-primary">
          <ShieldCheck
            className="h-4 w-4 shrink-0"
            style={{ color: "var(--pass)" }}
          />
          <span className="leading-snug">
            <strong>Append-only SHA-256 chain</strong> protected by DB
            triggers.
          </span>
        </div>
        <span className="rounded bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-primary">
          {logs.length} blocks
        </span>
      </div>

      <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-surface shadow-card">
        {logs.map((entry) => {
          const st = actionStyle(entry.action);
          return (
            <div key={entry.id} className="min-w-0 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] font-semibold tabular-nums text-caption">
                    #{entry.seq}
                  </span>
                  <span
                    className="rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide"
                    style={{ backgroundColor: st.bg, color: st.color }}
                  >
                    {entry.action.replace(/_/g, " ")}
                  </span>
                  {entry.version_number != null && (
                    <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-secondary">
                      v{entry.version_number}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums text-muted">
                  {entry.duration_seconds != null && (
                    <span className="inline-flex items-center gap-1 rounded bg-subtle px-1.5 py-0.5 text-secondary">
                      <Clock className="h-3 w-3" />
                      {formatDuration(entry.duration_seconds)}
                    </span>
                  )}
                  <span>{formatTimestamp(entry.timestamp_iso)}</span>
                </div>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-secondary">
                <span className="font-semibold text-primary">
                  {entry.actor_name}
                </span>
                <span className="text-caption">·</span>
                <span className="text-[11px] text-muted">
                  {formatRoleLabel(entry.actor_role)}
                </span>
              </div>

              {entry.comment && (
                <p className="mt-1 text-xs leading-relaxed text-secondary break-words">
                  {entry.comment}
                </p>
              )}

              <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-subtle/70 px-2.5 py-1.5 font-mono text-[10px] text-muted">
                <span className="break-all" title={entry.prev_hash}>
                  {truncateHash(entry.prev_hash)}
                </span>
                <ArrowRight className="h-3 w-3 shrink-0 text-caption" />
                <span
                  className="break-all font-semibold text-primary"
                  title={entry.entry_hash}
                >
                  {truncateHash(entry.entry_hash)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
