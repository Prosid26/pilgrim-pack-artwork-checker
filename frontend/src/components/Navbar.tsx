"use client";

import Link from "next/link";
import {
  ShieldCheck,
  ShieldAlert,
  Upload,
  Download,
  UserCheck,
  Leaf,
  RotateCcw,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import { useActiveUser } from "@/components/UserContext";
import type { AuditVerifyResult } from "@/lib/types";

export function Navbar({
  auditStatus,
  onOpenAuditModal,
  onOpenUploadModal,
  onResetDemo,
}: {
  auditStatus?: AuditVerifyResult | null;
  onOpenAuditModal: () => void;
  onOpenUploadModal: () => void;
  onResetDemo?: () => void;
}) {
  const { users, activeUser, setActiveUserId } = useActiveUser();
  const isVerified = auditStatus?.valid ?? true;

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 group focus:outline-none"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-pilgrim text-white shadow-sm transition-transform group-hover:scale-[1.03]">
              <Leaf className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-serif text-lg font-semibold tracking-tight text-ink">
                  PackGuard
                </span>
                <span className="hidden rounded bg-pilgrim-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-pilgrim sm:inline-block">
                  Pilgrim QA
                </span>
              </div>
              <p className="text-[11px] text-zinc-500">
                Pack Artwork Checker &amp; Version Tracker
              </p>
            </div>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Tamper-Evident Chain Badge */}
          <button
            type="button"
            onClick={onOpenAuditModal}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ring-1 ring-inset ${
              isVerified
                ? "bg-emerald-50 text-emerald-800 ring-emerald-600/20 hover:bg-emerald-100"
                : "bg-rose-50 text-rose-800 ring-rose-600/20 hover:bg-rose-100"
            }`}
            title="Inspect and verify SHA-256 tamper-evident audit chain"
          >
            {isVerified ? (
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
            )}
            <span className="hidden md:inline">
              {isVerified ? "Audit Chain Verified" : "Chain Tamper Alert"}
            </span>
            <span className="md:hidden">
              {isVerified ? "Verified" : "Alert"}
            </span>
            {auditStatus && (
              <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                {auditStatus.total_entries}
              </span>
            )}
          </button>

          {/* Role Switcher */}
          <div className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-alabaster px-2.5 py-1.5">
            <UserCheck className="h-3.5 w-3.5 text-pilgrim shrink-0" />
            <label htmlFor="role-switcher" className="sr-only">
              Active User Role
            </label>
            <select
              id="role-switcher"
              value={activeUser?.id ?? ""}
              onChange={(e) => setActiveUserId(Number(e.target.value))}
              className="bg-transparent text-xs font-medium text-ink focus:outline-none cursor-pointer pr-1"
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} — {u.step_label}
                </option>
              ))}
            </select>
          </div>

          {/* Export Batch CSV */}
          <a
            href={`${API_BASE_URL}/api/export/batch-csv`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-sm transition-colors hover:bg-zinc-50"
          >
            <Download className="h-3.5 w-3.5 text-zinc-600" />
            <span className="hidden sm:inline">Export Batch CSV</span>
          </a>

          {onResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-ink"
              title="Reset Demo Data to initial seeded state"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Primary CTA */}
          <button
            type="button"
            onClick={onOpenUploadModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-pilgrim px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-pilgrim-hover"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Artwork
          </button>
        </div>
      </div>
    </header>
  );
}
