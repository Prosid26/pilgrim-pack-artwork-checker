"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  ArrowRight,
  Clock,
  Layers,
  ShieldCheck,
  AlertTriangle,
  Search,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { apiRequest, fetcher, resolveAssetUrl } from "@/lib/api";
import { formatDuration, formatRoleLabel } from "@/lib/format";
import type { AuditVerifyResult, BootstrapPayload } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import {
  AutoCheckBadge,
  StepDots,
  WorkflowBadge,
} from "@/components/StatusBadge";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type FilterTab =
  | "all"
  | "waiting_on_me"
  | "failed"
  | "changes_requested"
  | "ready";

export default function DashboardPage() {
  const router = useRouter();
  const { activeUser, setUsers } = useActiveUser();
  const { data, error, isLoading, mutate } = useSWR<BootstrapPayload>(
    "/api/bootstrap",
    fetcher,
    { refreshInterval: 30000 }
  );

  const [filter, setFilter] = useState<FilterTab>("all");
  const [search, setSearch] = useState("");
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(
    null
  );

  useEffect(() => {
    if (data?.users) setUsers(data.users);
  }, [data?.users]);

  const auditStatus = auditOverride || data?.audit_status || null;
  const artworks = data?.artworks || [];
  const stats = data?.stats;

  const tabCounts = useMemo(() => {
    const waitingOnMe = artworks.filter(
      (a) =>
        activeUser != null &&
        a.waiting_on_role === activeUser.role &&
        a.workflow_status !== "READY_TO_PRINT"
    ).length;
    return {
      all: artworks.length,
      waiting_on_me: waitingOnMe,
      failed: artworks.filter((a) => a.auto_check_status === "AUTO_FAIL").length,
      changes_requested: artworks.filter(
        (a) => a.workflow_status === "CHANGES_REQUESTED"
      ).length,
      ready: artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length,
    };
  }, [artworks, activeUser]);

  const filtered = useMemo(() => {
    return artworks.filter((a) => {
      if (filter === "waiting_on_me") {
        if (
          !activeUser ||
          a.waiting_on_role !== activeUser.role ||
          a.workflow_status === "READY_TO_PRINT"
        ) {
          return false;
        }
      } else if (filter === "failed") {
        if (a.auto_check_status !== "AUTO_FAIL") return false;
      } else if (filter === "changes_requested") {
        if (a.workflow_status !== "CHANGES_REQUESTED") return false;
      } else if (filter === "ready") {
        if (a.workflow_status !== "READY_TO_PRINT") return false;
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          a.code.toLowerCase().includes(q) ||
          a.product_name.toLowerCase().includes(q) ||
          (a.product_code || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [artworks, filter, activeUser, search]);

  const handleResetDemo = async () => {
    if (!window.confirm("Reset all demo artworks and audit log to initial seeded state?")) {
      return;
    }
    await apiRequest("/api/demo/reset", { method: "POST" });
    setAuditOverride(null);
    mutate();
  };

  return (
    <div className="min-h-screen bg-alabaster">
      <Navbar
        auditStatus={auditStatus}
        onOpenAuditModal={() => setAuditModalOpen(true)}
        onOpenUploadModal={() => setUploadModalOpen(true)}
        onResetDemo={handleResetDemo}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
              Artwork Review Queue
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              Automated compliance checks, version lineage, and 5-step human
              approvals with cryptographic audit proof.
            </p>
          </div>
          {stats && !stats.gemini_configured && (
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-900">
              <Sparkles className="h-3.5 w-3.5 text-amber-600" />
              <span>
                Seeded demo active · Set <code>GEMINI_API_KEY</code> for live
                unseen uploads
              </span>
            </div>
          )}
        </div>

        {/* KPI Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">
                Total Artworks
              </span>
              <Layers className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {stats?.total_artworks ?? "—"}
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Active SKU packs tracked
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">
                Ready to Print
              </span>
              <ShieldCheck className="h-4 w-4 text-pilgrim" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-pilgrim">
              {stats?.ready_to_print ?? "—"}
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              All 5 human approvals complete
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">
                Failed Auto-Checks
              </span>
              <AlertTriangle className="h-4 w-4 text-rose-500" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-rose-700">
              {stats?.failed_checks ?? "—"}
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Flagged by Rules 1.1–3.3
            </p>
          </div>

          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500">
                Avg. Review Turnaround
              </span>
              <Clock className="h-4 w-4 text-sky-600" />
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-ink">
              {stats ? formatDuration(stats.avg_turnaround_seconds) : "—"}
            </div>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Across completed review steps
            </p>
          </div>
        </div>

        {/* Filter Tabs + Search */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-200 bg-white p-1 shadow-sm">
            {(
              [
                { id: "all", label: "All", count: tabCounts.all },
                {
                  id: "waiting_on_me",
                  label: `Waiting on Me`,
                  count: tabCounts.waiting_on_me,
                },
                {
                  id: "failed",
                  label: "Failed Checks",
                  count: tabCounts.failed,
                },
                {
                  id: "changes_requested",
                  label: "Changes Requested",
                  count: tabCounts.changes_requested,
                },
                {
                  id: "ready",
                  label: "Ready to Print",
                  count: tabCounts.ready,
                },
              ] as const
            ).map((t) => {
              const active = filter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilter(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-pilgrim text-white shadow-sm"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-ink"
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search artwork ID or product…"
              className="w-full rounded-xl border border-zinc-200 bg-white py-2 pl-9 pr-3 text-xs text-ink shadow-sm placeholder:text-zinc-400 focus:border-pilgrim focus:outline-none focus:ring-1 focus:ring-pilgrim"
            />
          </div>
        </div>

        {/* Queue Table */}
        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            Could not load PackGuard API at{" "}
            <code>{process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}</code>
            : {error.message}. Ensure the FastAPI server is running.
          </div>
        ) : isLoading ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
            Loading artwork queue…
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-zinc-300" />
            <p className="mt-2 text-sm font-medium text-ink">
              No artworks match this filter
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {filter === "waiting_on_me"
                ? `Nothing is currently waiting on ${activeUser?.name}. Switch roles or view All.`
                : "Try clearing your search or switching tabs."}
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-100 bg-alabaster/80 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="px-4 py-3">Artwork</th>
                    <th className="px-4 py-3">Version</th>
                    <th className="px-4 py-3">Auto-Check</th>
                    <th className="px-4 py-3">Workflow Progress</th>
                    <th className="px-4 py-3">Current Status / Blocker</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {filtered.map((item) => {
                    const waitingOnMe =
                      activeUser != null &&
                      item.waiting_on_role === activeUser.role &&
                      item.workflow_status !== "READY_TO_PRINT";
                    return (
                      <tr
                        key={item.id}
                        className={`group transition-colors hover:bg-alabaster/70 ${
                          waitingOnMe ? "bg-sky-50/30" : ""
                        }`}
                      >
                        <td className="px-4 py-3">
                          <Link
                            href={`/artworks/${item.id}`}
                            className="flex items-center gap-3"
                          >
                            <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50">
                              <img
                                src={resolveAssetUrl(item.thumbnail_url)}
                                alt={item.code}
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-bold text-ink">
                                  {item.code}
                                </span>
                                {item.product_code && (
                                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                                    {item.product_code}
                                  </span>
                                )}
                                {waitingOnMe && (
                                  <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                                    Your Turn
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-sm font-medium text-ink group-hover:text-pilgrim">
                                {item.product_name}
                              </p>
                            </div>
                          </Link>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-ink">
                              v{item.latest_version_number}
                            </span>
                            {item.version_count > 1 && (
                              <span className="text-[11px] text-zinc-500">
                                ({item.version_count} vers)
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <AutoCheckBadge
                            status={item.auto_check_status}
                            issueCount={item.issue_count}
                          />
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <StepDots
                            completedSteps={item.completed_steps}
                            workflowStatus={item.workflow_status}
                          />
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <WorkflowBadge status={item.workflow_status} />
                            {item.waiting_on_role && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                                <Clock className="h-3 w-3" />
                                Waiting on:{" "}
                                <strong className="font-medium text-zinc-700">
                                  {formatRoleLabel(item.waiting_on_role)}
                                </strong>{" "}
                                · {formatDuration(item.waiting_seconds)}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            href={`/artworks/${item.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-ink shadow-sm transition-colors hover:border-pilgrim/40 hover:bg-pilgrim-soft hover:text-pilgrim"
                          >
                            Inspect
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      <AuditVerifyModal
        open={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        initialStatus={auditStatus}
        onVerified={(res) => setAuditOverride(res)}
      />

      <UploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        artworks={artworks}
        products={data?.products || []}
        onUploaded={(res) => {
          mutate();
          router.push(`/artworks/${res.artwork_id}`);
        }}
      />
    </div>
  );
}
