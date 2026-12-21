"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE_URL, apiRequest } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import {
  preloadArtwork,
  usePackGuardBootstrap,
} from "@/lib/usePackGuardData";
import type { AuditVerifyResult } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import { HeroPackStage3D } from "@/components/HeroPackStage3D";
import { ComplianceRadialGauge } from "@/components/ComplianceRadialGauge";
import { ReleasePipelineFlow } from "@/components/ReleasePipelineFlow";
import { SkuLightTableMatrix } from "@/components/SkuLightTableMatrix";
import { LightTableCard } from "@/components/LightTableCard";
import {
  AutoCheckBadge,
  StepDots,
  WorkflowBadge,
} from "@/components/StatusBadge";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type FilterChip = "all" | "my_action" | "errors" | "in_review" | "ready";
type ViewMode = "gallery" | "table";
type SortField =
  | "code"
  | "product_name"
  | "version"
  | "status"
  | "issues"
  | "gate"
  | "updated";

export default function DashboardPage() {
  const router = useRouter();
  const { activeUser, setUsers } = useActiveUser();
  const { data, error, isLoading, mutate } = usePackGuardBootstrap();

  const [chip, setChip] = useState<FilterChip>("all");
  const [familyFilter, setFamilyFilter] = useState<RuleFamilyKey | null>(null);
  const [gateFilter, setGateFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("gallery");
  const [sortField, setSortField] = useState<SortField>("code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(
    null
  );

  useEffect(() => {
    if (data?.users) setUsers(data.users);
  }, [data?.users]);

  const artworks = data?.artworks || [];
  const stats = data?.stats;
  const auditStatus =
    auditOverride || data?.audit_summary || data?.audit_status || null;

  const hasAnyFilter =
    chip !== "all" ||
    familyFilter !== null ||
    gateFilter !== null ||
    search.trim().length > 0;

  const clearFilters = () => {
    setChip("all");
    setFamilyFilter(null);
    setGateFilter(null);
    setSearch("");
  };

  const metrics = useMemo(() => {
    const isMyAction = (a: (typeof artworks)[number]) => {
      if (!activeUser) return false;
      if (activeUser.role === "DESIGNER") {
        return (
          a.workflow_status === "CHANGES_REQUESTED" ||
          (a.auto_check_status === "AUTO_FAIL" &&
            a.workflow_status !== "READY_TO_PRINT")
        );
      }
      return (
        a.waiting_on_role === activeUser.role &&
        a.workflow_status !== "READY_TO_PRINT"
      );
    };

    return {
      isMyAction,
      myActionCount: artworks.filter(isMyAction).length,
      errorCount: artworks.filter((a) => a.auto_check_status === "AUTO_FAIL")
        .length,
      inReviewCount: artworks.filter((a) =>
        a.workflow_status.startsWith("PENDING_")
      ).length,
      readyCount: artworks.filter((a) => a.workflow_status === "READY_TO_PRINT")
        .length,
    };
  }, [artworks, activeUser]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = artworks.filter((a) => {
      if (chip === "my_action" && !metrics.isMyAction(a)) return false;
      if (chip === "errors" && a.auto_check_status !== "AUTO_FAIL") return false;
      if (chip === "in_review" && !a.workflow_status.startsWith("PENDING_"))
        return false;
      if (chip === "ready" && a.workflow_status !== "READY_TO_PRINT")
        return false;
      if (familyFilter && !artworkMatchesFamily(a, familyFilter)) return false;
      if (gateFilter && a.workflow_status !== gateFilter) return false;
      if (q) {
        const hay = [
          a.code,
          a.product_code || "",
          a.product_name,
          a.workflow_status.replace(/_/g, " "),
          ...(a.finding_error_types || []),
          ...(a.finding_rule_ids || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortField) {
        case "product_name":
          return a.product_name.localeCompare(b.product_name) * mult;
        case "version":
          return (a.latest_version_number - b.latest_version_number) * mult;
        case "status":
          return a.workflow_status.localeCompare(b.workflow_status) * mult;
        case "issues":
          return (a.issue_count - b.issue_count) * mult;
        case "gate":
          return (a.current_step - b.current_step) * mult;
        case "updated":
          return a.updated_at.localeCompare(b.updated_at) * mult;
        case "code":
        default:
          return a.code.localeCompare(b.code) * mult;
      }
    });
  }, [
    artworks,
    chip,
    familyFilter,
    gateFilter,
    search,
    sortField,
    sortDir,
    metrics,
  ]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "issues" ? "desc" : "asc");
    }
  };

  const handleResetDemo = async () => {
    if (
      !window.confirm(
        "Reset demo artworks and audit chain to initial seeded state?"
      )
    ) {
      return;
    }
    await apiRequest("/api/demo/reset", { method: "POST" });
    setAuditOverride(null);
    clearFilters();
    mutate();
  };

  const scrollToWorkspace = () => {
    const el = document.getElementById("artwork-workspace");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas">
      <Navbar
        auditStatus={auditStatus}
        searchValue={search}
        onSearchChange={setSearch}
        onOpenAuditModal={() => setAuditModalOpen(true)}
        onOpenUploadModal={() => setUploadModalOpen(true)}
        onResetDemo={handleResetDemo}
      />

      <main className="mx-auto max-w-[1440px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* 1. Editorial Hero with Interactive 3D Cosmetic Carton Stage */}
        <HeroPackStage3D
          artworks={artworks}
          stats={stats}
          activeUser={activeUser}
          myActionCount={metrics.myActionCount}
          myActionActive={chip === "my_action"}
          familyFilter={familyFilter}
          activeChip={chip}
          isLoading={isLoading}
          onToggleMyAction={() => {
            setFamilyFilter(null);
            setGateFilter(null);
            setChip((prev) => (prev === "my_action" ? "all" : "my_action"));
          }}
          onSelectFamily={(fam) => {
            setGateFilter(null);
            setChip("all");
            setFamilyFilter((prev) => (prev === fam ? null : fam));
            scrollToWorkspace();
          }}
          onFilterKpi={(nextChip) => {
            setFamilyFilter(null);
            setGateFilter(null);
            setChip((prev) =>
              nextChip !== "all" && prev === nextChip ? "all" : nextChip
            );
          }}
        />

        {/* 2. Bespoke Infographics: Concentric Radial Gauge + 5-Gate Release Flow */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <ComplianceRadialGauge
              artworks={artworks}
              familyFilter={familyFilter}
              onSelectFamily={(fam) => {
                setGateFilter(null);
                setChip("all");
                setFamilyFilter(fam);
              }}
            />
          </div>
          <div className="min-w-0 lg:col-span-7">
            <ReleasePipelineFlow
              artworks={artworks}
              gateFilter={gateFilter}
              onSelectGate={(status) => {
                setFamilyFilter(null);
                setChip("all");
                setGateFilter(status);
              }}
            />
          </div>
        </section>

        {/* 3. Full-Width SKU Light-Table Matrix */}
        <SkuLightTableMatrix artworks={artworks} />

        {/* 4. Dual-Mode Artwork Workspace (Zero decorative icons) */}
        <section id="artwork-workspace" className="scroll-mt-20 space-y-4">
          <div className="flex flex-col gap-3 border-b border-hairline pb-3.5 sm:flex-row sm:items-center sm:justify-between">
            {/* Scroll-bounded filter chips */}
            <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {(
                [
                  { id: "all", label: "All", count: artworks.length },
                  {
                    id: "my_action",
                    label: "My Action",
                    count: metrics.myActionCount,
                  },
                  {
                    id: "errors",
                    label: "Has Errors",
                    count: metrics.errorCount,
                  },
                  {
                    id: "in_review",
                    label: "In Review",
                    count: metrics.inReviewCount,
                  },
                  {
                    id: "ready",
                    label: "Ready to Print",
                    count: metrics.readyCount,
                  },
                ] as const
              ).map((item) => {
                const active = chip === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChip(item.id)}
                    className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "border-accent bg-accent text-accent-fg"
                        : "border-hairline bg-surface text-secondary hover:bg-subtle hover:text-primary"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`font-mono text-[10px] font-semibold tabular-nums ${
                        active ? "opacity-80" : "text-muted"
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex min-h-[36px] shrink-0 items-center px-2.5 text-[12px] font-medium text-accent hover:underline whitespace-nowrap"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <a
                href={`${API_BASE_URL}/api/export/batch-csv`}
                className="inline-flex min-h-[36px] items-center rounded-full border border-hairline bg-surface px-3.5 text-[12px] font-medium text-secondary hover:bg-subtle hover:text-primary whitespace-nowrap"
              >
                Export CSV
              </a>

              <div className="inline-flex rounded-full border border-hairline bg-subtle p-0.5 text-[12px] font-medium">
                <button
                  type="button"
                  onClick={() => setViewMode("gallery")}
                  aria-label="Gallery view"
                  aria-pressed={viewMode === "gallery"}
                  className={`min-h-[32px] rounded-full px-3 transition-colors ${
                    viewMode === "gallery"
                      ? "bg-surface text-primary shadow-card"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  Gallery
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-label="Table view"
                  aria-pressed={viewMode === "table"}
                  className={`min-h-[32px] rounded-full px-3 transition-colors ${
                    viewMode === "table"
                      ? "bg-surface text-primary shadow-card"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  Table
                </button>
              </div>
            </div>
          </div>

          {error ? (
            <div
              className="rounded-2xl border p-6 text-sm"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              Failed to load PackGuard API: {error.message}
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-xl border border-hairline bg-surface"
                >
                  <div className="skeleton-shimmer aspect-[4/3] w-full" />
                  <div className="space-y-2 p-3.5">
                    <div className="skeleton-shimmer h-4 w-3/4 rounded" />
                    <div className="skeleton-shimmer h-3 w-1/2 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-surface p-12 text-center shadow-card">
              <p className="text-sm font-semibold text-primary">
                No artworks match the active filters
              </p>
              <p className="mt-1 text-xs text-muted">
                Clear the active selection to browse all {artworks.length} SKUs.
              </p>
              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 inline-flex min-h-[38px] items-center rounded-full bg-accent px-4 text-[12px] font-semibold text-accent-fg hover:bg-accent-hover"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : viewMode === "gallery" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((item) => (
                <LightTableCard
                  key={item.id}
                  item={item}
                  highlight={metrics.isMyAction(item)}
                />
              ))}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-hairline bg-subtle/70 text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
                      {(
                        [
                          { id: "code", label: "SKU" },
                          { id: "product_name", label: "Product" },
                          { id: "version", label: "Ver" },
                          { id: "status", label: "Status" },
                          { id: "issues", label: "Checks" },
                          { id: "gate", label: "Gate Progress" },
                          { id: "updated", label: "Updated" },
                        ] as const
                      ).map((col) => (
                        <th key={col.id} className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort(col.id)}
                            className="inline-flex items-center gap-1 hover:text-primary"
                          >
                            {col.label}
                            <span className="font-mono text-[9px] text-caption">
                              {sortField === col.id
                                ? sortDir === "asc"
                                  ? "↑"
                                  : "↓"
                                : ""}
                            </span>
                          </button>
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {filtered.map((item) => (
                      <tr
                        key={item.id}
                        onMouseEnter={() => preloadArtwork(item.id)}
                        className="transition-colors hover:bg-subtle/50"
                      >
                        <td className="px-4 py-3 font-mono text-[12px] font-semibold text-primary whitespace-nowrap">
                          {item.code}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={`/artworks/${item.id}`}
                            className="font-medium text-primary hover:text-accent"
                          >
                            {item.product_name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-secondary whitespace-nowrap">
                          v{item.latest_version_number}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <WorkflowBadge status={item.workflow_status} />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <AutoCheckBadge
                            status={item.auto_check_status}
                            issueCount={item.issue_count}
                            compact
                          />
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <StepDots
                            completedSteps={item.completed_steps}
                            workflowStatus={item.workflow_status}
                            variant="bars"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-muted whitespace-nowrap">
                          {formatTimestamp(item.updated_at)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            href={`/artworks/${item.id}`}
                            className="inline-flex min-h-[32px] items-center rounded-full border border-hairline bg-surface px-3 text-[11px] font-medium text-primary hover:bg-accent-soft hover:text-accent"
                          >
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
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
