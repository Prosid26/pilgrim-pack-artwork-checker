"use client";

import { ShieldCheck, ArrowRight, Clock } from "lucide-react";
import {
  formatDuration,
  formatRoleLabel,
  formatTimestamp,
  truncateHash,
} from "@/lib/format";
import type { AuditLogEntry } from "@/lib/types";

function actionPillClass(action: string): string {
  switch (action) {
    case "MARKED_READY_TO_PRINT":
      return "bg-pilgrim text-white";
    case "APPROVED":
      return "bg-emerald-100 text-emerald-800";
    case "REJECTED":
      return "bg-amber-100 text-amber-900";
    case "SUPERSEDED":
      return "bg-zinc-200 text-zinc-700";
    case "UPLOADED":
      return "bg-sky-100 text-sky-900";
    default:
      return "bg-zinc-100 text-zinc-700";
  }
}

export function AuditLogTab({ logs }: { logs: AuditLogEntry[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Immutable Append-Only Log</strong> across all versions. Rows
            are protected by DB triggers and SHA-256 hash chaining.
          </span>
        </div>
        <span className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
          {logs.length} events
        </span>
      </div>

      <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white">
        {logs.map((entry) => (
          <div key={entry.id} className="p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-zinc-400">
                  #{entry.seq}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${actionPillClass(
                    entry.action
                  )}`}
                >
                  {entry.action.replace(/_/g, " ")}
                </span>
                {entry.version_number != null && (
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                    v{entry.version_number}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                {entry.duration_seconds != null && (
                  <span className="inline-flex items-center gap-1 rounded bg-alabaster px-1.5 py-0.5 font-medium text-zinc-600 ring-1 ring-inset ring-zinc-200">
                    <Clock className="h-3 w-3" />
                    {formatDuration(entry.duration_seconds)}
                  </span>
                )}
                <span>{formatTimestamp(entry.timestamp_iso)}</span>
              </div>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-zinc-700">
              <span className="font-semibold text-ink">{entry.actor_name}</span>
              <span className="text-zinc-400">·</span>
              <span className="text-[11px] text-zinc-500">
                {formatRoleLabel(entry.actor_role)}
              </span>
            </div>

            {entry.comment && (
              <p className="mt-1 text-xs leading-relaxed text-zinc-700">
                {entry.comment}
              </p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-alabaster px-2.5 py-1 font-mono text-[10px] text-zinc-500">
              <span title={entry.prev_hash}>
                {truncateHash(entry.prev_hash)}
              </span>
              <ArrowRight className="h-3 w-3 text-zinc-400" />
              <span className="font-semibold text-ink" title={entry.entry_hash}>
                {truncateHash(entry.entry_hash)}
              </span>
              <span className="ml-auto inline-flex items-center gap-1 font-sans text-[10px] font-medium text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                Chained
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
