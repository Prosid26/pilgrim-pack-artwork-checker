"use client";

import { useState } from "react";
import {
  X,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  Database,
  Link2,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import type { AuditVerifyResult } from "@/lib/types";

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
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const current = status || initialStatus;

  const handleReverify = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AuditVerifyResult>("/api/audit/verify");
      setStatus(res);
      onVerified(res);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-zinc-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            {current?.valid ? (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                <ShieldAlert className="h-5 w-5" />
              </div>
            )}
            <div>
              <h2 className="text-base font-semibold text-ink">
                Tamper-Evident Audit Chain
              </h2>
              <p className="text-xs text-zinc-500">
                SHA-256 hash chain + append-only SQLite/PostgreSQL triggers
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div
            className={`rounded-xl border p-4 ${
              current?.valid
                ? "border-emerald-200 bg-emerald-50/70"
                : "border-rose-200 bg-rose-50/70"
            }`}
          >
            <p
              className={`text-sm font-semibold ${
                current?.valid ? "text-emerald-900" : "text-rose-900"
              }`}
            >
              {current?.valid
                ? "Cryptographic Integrity Verified"
                : `Integrity Violation at seq #${current?.broken_at_seq}`}
            </p>
            <p
              className={`mt-1 text-xs ${
                current?.valid ? "text-emerald-800" : "text-rose-800"
              }`}
            >
              {current?.message}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-zinc-200 bg-alabaster p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                <Database className="h-3.5 w-3.5" />
                Total Events
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {current?.total_entries ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-alabaster p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                <Link2 className="h-3.5 w-3.5" />
                Broken Entry
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">
                {current?.broken_at_seq ?? "None"}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Latest Head SHA-256 Hash
            </div>
            <code className="mt-1 block break-all font-mono text-xs text-ink">
              {current?.latest_hash ?? "—"}
            </code>
          </div>

          <p className="text-xs leading-relaxed text-zinc-500">
            Every approval, rejection, upload, and automated check writes an
            immutable row protected by{" "}
            <code className="rounded bg-zinc-100 px-1 py-0.5 text-[11px] text-zinc-700">
              BEFORE UPDATE
            </code>{" "}
            and{" "}
            <code className="rounded bg-zinc-100 px-1 py-0.5 text-[11px] text-zinc-700">
              BEFORE DELETE
            </code>{" "}
            database triggers. Re-verifying recomputes every hash from the
            genesis block.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-100 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-ink hover:bg-zinc-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleReverify}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-pilgrim px-3.5 py-2 text-xs font-semibold text-white hover:bg-pilgrim-hover disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            {loading ? "Verifying…" : "Verify Integrity Now"}
          </button>
        </div>
      </div>
    </div>
  );
}
