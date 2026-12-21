"use client";

import {
  formatDuration,
  formatRoleLabel,
  formatTimestamp,
  truncateHash,
} from "@/lib/format";
import type { AuditLogEntry } from "@/lib/types";

function actionColor(action: string): string {
  switch (action) {
    case "MARKED_READY_TO_PRINT":
    case "APPROVED":
      return "var(--botanical)";
    case "REJECTED":
      return "var(--ochre)";
    case "UPLOADED":
      return "var(--pressblue)";
    default:
      return "var(--ink-muted)";
  }
}

export function AuditLogTab({ logs }: { logs: AuditLogEntry[] }) {
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-mat/40 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
        <span style={{ color: "var(--botanical)" }}>
          Append-Only SHA-256 Chain
        </span>
        <span className="tabular-nums text-ink">{logs.length} Entries</span>
      </div>

      <div className="divide-y divide-rule">
        {logs.map((entry) => (
          <div key={entry.id} className="min-w-0 px-4 py-3.5 text-[12px]">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                  #{String(entry.seq).padStart(2, "0")}
                </span>
                <span
                  className="font-mono text-[10px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: actionColor(entry.action) }}
                >
                  {entry.action.replace(/_/g, " ")}
                </span>
                {entry.version_number != null && (
                  <span className="font-mono text-[10px] text-ink-muted">
                    v{entry.version_number}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2 font-mono text-[10px] tabular-nums text-ink-muted">
                {entry.duration_seconds != null && (
                  <span>{formatDuration(entry.duration_seconds)}</span>
                )}
                <span>{formatTimestamp(entry.timestamp_iso)}</span>
              </div>
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-1.5 text-ink-secondary">
              <span className="font-medium text-ink">{entry.actor_name}</span>
              <span className="text-ink-faint">·</span>
              <span className="font-mono text-[10px] text-ink-muted">
                {formatRoleLabel(entry.actor_role)}
              </span>
            </div>

            {entry.comment && (
              <p className="mt-1 text-[12px] leading-relaxed text-ink-secondary break-words">
                {entry.comment}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-ink-muted">
              <span className="break-all" title={entry.prev_hash}>
                {truncateHash(entry.prev_hash)}
              </span>
              <span className="text-ink-faint">→</span>
              <span
                className="break-all font-medium text-ink"
                title={entry.entry_hash}
              >
                {truncateHash(entry.entry_hash)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
