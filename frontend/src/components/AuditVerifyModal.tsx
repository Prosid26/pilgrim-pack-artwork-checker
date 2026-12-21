"use client";

import { useEffect, useState } from "react";
import {
  X,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  Database,
  Link2,
  ArrowRight,
} from "lucide-react";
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Tamper-evident audit chain verifier"
    >
      <div className="flex w-[calc(100vw-2rem)] max-w-xl max-h-[90dvh] flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-float">
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: current?.valid
                  ? "var(--pass-soft)"
                  : "var(--danger-soft)",
                color: current?.valid ? "var(--pass)" : "var(--danger)",
              }}
            >
              {current?.valid ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-semibold text-primary">
                Audit Chain Verifier
              </h2>
              <p className="truncate text-xs text-muted">
                Append-only DB triggers + SHA-256 hash chain from genesis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div
            className="rounded-xl border p-4"
            style={{
              backgroundColor: current?.valid
                ? "var(--pass-soft)"
                : "var(--danger-soft)",
              borderColor: current?.valid ? "var(--pass)" : "var(--danger)",
            }}
          >
            <p
              className="text-sm font-semibold"
              style={{
                color: current?.valid ? "var(--pass)" : "var(--danger)",
              }}
            >
              {current?.valid
                ? "Cryptographic Integrity Verified"
                : `Integrity Violation at block #${current?.broken_at_seq}`}
            </p>
            <p className="mt-1 text-xs text-secondary">{current?.message}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-hairline bg-subtle/60 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Database className="h-3.5 w-3.5" />
                Verified Blocks
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-primary">
                {current?.total_entries ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-hairline bg-subtle/60 p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Link2 className="h-3.5 w-3.5" />
                Broken Block
              </div>
              <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-primary">
                {current?.broken_at_seq ?? "None"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-hairline bg-subtle/60 p-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Latest Head SHA-256 Hash
            </div>
            <code className="mt-1.5 block break-all font-mono text-[11px] leading-relaxed text-primary">
              {current?.latest_hash ?? "—"}
            </code>
          </div>

          {recentLogs.length > 0 && (
            <div>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Recent Tamper-Evident Entries
              </div>
              <div className="divide-y divide-hairline overflow-hidden rounded-xl border border-hairline bg-surface">
                {recentLogs.map((log) => (
                  <div key={log.id} className="p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-caption tabular-nums">
                          #{log.seq}
                        </span>
                        <span className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                          {log.action.replace(/_/g, " ")}
                        </span>
                        <span className="truncate text-[11px] text-secondary">
                          {log.actor_name}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] tabular-nums text-caption">
                        {formatTimestamp(log.timestamp_iso)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[10px] text-muted">
                      <span>{truncateHash(log.prev_hash)}</span>
                      <ArrowRight className="h-2.5 w-2.5 text-caption" />
                      <span className="font-medium text-primary">
                        {truncateHash(log.entry_hash)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-hairline bg-surface px-4 text-xs font-medium text-primary hover:bg-subtle"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleReverify}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            {loading ? "Verifying…" : "Verify SHA-256 Chain"}
          </button>
        </div>
      </div>
    </div>
  );
}
