"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { apiRequest, fetcher } from "@/lib/api";
import { formatTimestamp, truncateHash } from "@/lib/format";
import type { AuditLogEntry, AuditVerifyResult } from "@/lib/types";

export function AuditVerifyModal({
  open,
  onClose,
  initialStatus,
  onVerified,
}: {
  open: boolean;
  onClose: () => void;
  initialStatus?: AuditVerifyResult | null;
  onVerified: (result: AuditVerifyResult) => void;
}) {
  const [status, setStatus] = useState<AuditVerifyResult | null>(
    initialStatus || null
  );
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStatus(initialStatus || null);
    fetcher<AuditLogEntry[]>("/api/audit?limit=12")
      .then((rows) => setRecentLogs(rows))
      .catch(() => setRecentLogs([]));
  }, [open, initialStatus]);

  if (!open) return null;

  const current = status || initialStatus;

  const handleReverify = async () => {
    setLoading(true);
    try {
      const [verifyRes, logs] = await Promise.all([
        apiRequest<AuditVerifyResult>("/api/audit/verify"),
        fetcher<AuditLogEntry[]>("/api/audit?limit=12").catch(() => []),
      ]);
      setStatus(verifyRes);
      setRecentLogs(logs);
      onVerified(verifyRes);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Verify audit log"
    >
      <div className="modal-enter flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-xl flex-col overflow-hidden rounded-[2px] border border-rule bg-surface">
        <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
              Immutable Ledger
            </div>
            <h2 className="mt-0.5 font-serif text-[22px] font-medium leading-tight text-ink">
              Verify Audit Log
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[2px] border border-rule text-ink-muted hover:border-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div
            className="relative overflow-hidden border-l-2 px-3.5 py-3"
            style={{
              backgroundColor: current?.valid
                ? "var(--botanical-soft)"
                : "var(--vermilion-soft)",
              borderColor: current?.valid
                ? "var(--botanical)"
                : "var(--vermilion)",
            }}
          >
            {loading && (
              <span
                aria-hidden="true"
                className="ticker-progress-bar pointer-events-none absolute right-0 bottom-0 left-0 h-[2px]"
                style={{ backgroundColor: "var(--botanical)" }}
              />
            )}
            <p
              className="text-[13px] font-semibold"
              style={{
                color: current?.valid ? "var(--botanical)" : "var(--vermilion)",
              }}
            >
              {loading
                ? "Recomputing SHA-256 Chain from Genesis Block…"
                : current?.valid
                ? "SHA-256 Chain Intact from Genesis Block"
                : `Integrity Violation at entry #${current?.broken_at_seq}`}
            </p>
            <p className="mt-1 text-[12px] text-ink-secondary">
              {current?.message}
            </p>
          </div>

          <div className="grid grid-cols-2 divide-x divide-rule border border-rule">
            <div className="p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                Verified Entries
              </div>
              <div className="mt-1 font-serif text-[30px] font-medium leading-none tabular-nums text-ink">
                {current?.total_entries ?? 0}
              </div>
            </div>
            <div className="p-3.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                Broken Entry
              </div>
              <div className="mt-1 font-serif text-[30px] font-medium leading-none tabular-nums text-ink">
                {current?.broken_at_seq ?? "None"}
              </div>
            </div>
          </div>

          <div className="border border-rule bg-mat/40 p-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              Head SHA-256 Digest
            </div>
            <code className="mt-1 block break-all font-mono text-[11px] leading-relaxed text-ink">
              {current?.latest_hash ?? "—"}
            </code>
          </div>

          {recentLogs.length > 0 && (
            <div>
              <div className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                Recent Ledger Entries
              </div>
              <div className="divide-y divide-rule border border-rule bg-surface">
                {recentLogs.map((log) => (
                  <div key={log.id} className="px-3 py-2.5 text-[12px]">
                    <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                      <div className="flex min-w-0 items-baseline gap-2">
                        <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                          #{log.seq}
                        </span>
                        <span className="font-mono text-[10px] font-medium uppercase text-ink">
                          {log.action.replace(/_/g, " ")}
                        </span>
                        <span className="truncate text-[11px] text-ink-secondary">
                          {log.actor_name}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-ink-faint">
                        {formatTimestamp(log.timestamp_iso)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-ink-muted">
                      <span>{truncateHash(log.prev_hash)}</span>
                      <span>→</span>
                      <span className="text-ink">{truncateHash(log.entry_hash)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-rule px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-[2px] border border-rule bg-surface px-4 text-[12px] font-medium text-ink hover:border-ink-muted"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleReverify}
            disabled={loading}
            className="min-h-[38px] rounded-[2px] bg-action px-4 text-[12px] font-medium text-action-fg hover:bg-action-hover disabled:opacity-60"
          >
            {loading ? "Verifying…" : "Re-Verify Chain"}
          </button>
        </div>
      </div>
    </div>
  );
}
