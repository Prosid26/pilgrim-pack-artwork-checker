"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  AlertTriangle,
  Clock,
  Layers,
  LayoutGrid,
  Table2,
  ArrowUpDown,
  X,
  ArrowRight,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { API_BASE_URL, apiRequest, resolveAssetUrl } from "@/lib/api";
import { formatDuration, formatRoleLabel, formatTimestamp, WORKFLOW_STEPS } from "@/lib/format";
import {
  RULE_FAMILIES,
  artworkMatchesFamily,
  type RuleFamilyKey,
} from "@/lib/rules";
import {
  preloadArtwork,
  usePackGuardBootstrap,
} from "@/lib/usePackGuardData";
import type { AuditVerifyResult } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import {
  AutoCheckBadge,
  StepDots,
  WorkflowBadge,
} from "@/components/StatusBadge";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type FilterChip = "all" | "my_action" | "errors" | "in_review" | "ready";
type ViewMode = "gallery" | "table";
type SortField = "code" | "product_name" | "version" | "status" | "issues" | "gate" | "updated";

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
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(null);

  useEffect(() => {
    if (data?.users) setUsers(data.users);
  }, [data?.users]);

  const artworks = data?.artworks || [];
  const stats = data?.stats;
  const auditStatus = auditOverride || data?.audit_summary || data?.audit_status || null;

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

  // Compute live role-aware action items, chips, health breakdown, and pipeline counts
  const metrics = useMemo(() => {
    const isMyAction = (a: (typeof artworks)[number]) => {
      if (!activeUser) return false;
      if (activeUser.role === "DESIGNER") {
        return (
          a.workflow_status === "CHANGES_REQUESTED" ||
          (a.auto_check_status === "AUTO_FAIL" && a.workflow_status !== "READY_TO_PRINT")
        );
      }
      return (
        a.waiting_on_role === activeUser.role &&
        a.workflow_status !== "READY_TO_PRINT"
      );
    };

    const myActionCount = artworks.filter(isMyAction).length;
    const errorCount = artworks.filter((a) => a.auto_check_status === "AUTO_FAIL").length;
    const inReviewCount = artworks.filter((a) => a.workflow_status.startsWith("PENDING_")).length;
    const readyCount = artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length;

    const cleanCount = artworks.filter((a) => a.issue_count === 0).length;
    const criticalSkus = artworks.filter((a) => (a.critical_count ?? 0) > 0).length;
    const minorSkus = Math.max(0, artworks.length - cleanCount - criticalSkus);

    const familyCounts = RULE_FAMILIES.map((rf) => ({
      ...rf,
      count: artworks.filter((a) => artworkMatchesFamily(a, rf.key)).length,
    }));

    const pipelineCounts = WORKFLOW_STEPS.map((s) => ({
      ...s,
      count: artworks.filter((a) => a.workflow_status === s.status).length,
    }));

    return {
      isMyAction,
      myActionCount,
      errorCount,
      inReviewCount,
      readyCount,
      cleanCount,
      minorSkus,
      criticalSkus,
      familyCounts,
      pipelineCounts,
    };
  }, [artworks, activeUser]);

  // Filtered + sorted artworks
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = artworks.filter((a) => {
      if (chip === "my_action" && !metrics.isMyAction(a)) return false;
      if (chip === "errors" && a.auto_check_status !== "AUTO_FAIL") return false;
      if (chip === "in_review" && !a.workflow_status.startsWith("PENDING_")) return false;
      if (chip === "ready" && a.workflow_status !== "READY_TO_PRINT") return false;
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
  }, [artworks, chip, familyFilter, gateFilter, search, sortField, sortDir, metrics]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "issues" ? "desc" : "asc");
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm("Reset demo artworks and audit chain to initial seeded state?")) {
      return;
    }
    await apiRequest("/api/demo/reset", { method: "POST" });
    setAuditOverride(null);
    clearFilters();
    mutate();
  };

  // Role-aware banner copy
  const bannerMessage = useMemo(() => {
    if (!activeUser) return "Loading reviewer workspace…";
    if (activeUser.role === "DESIGNER") {
      return metrics.myActionCount > 0
        ? `${metrics.myActionCount} ${
            metrics.myActionCount === 1 ? "artwork has" : "artworks have"
          } automated defects or rejections requiring a revised v2 upload.`
        : "All artworks are clean or progressing smoothly through sign-offs.";
    }
    return metrics.myActionCount > 0
      ? `${metrics.myActionCount} ${
          metrics.myActionCount === 1 ? "artwork" : "artworks"
        } awaiting your ${activeUser.step_label} approval.`
      : `Nothing is currently waiting on ${activeUser.step_label}.`;
  }, [activeUser, metrics.myActionCount]);

  const totalArtworks = Math.max(artworks.length, 1);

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

      <main className="mx-auto max-w-[1440px] space-y-5 px-3 py-5 sm:px-5 lg:px-6">
        {/* Role-Aware Action Queue Banner */}
        <section className="flex flex-col gap-3 rounded-2xl border border-hairline bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-semibold tracking-tight text-primary sm:text-[15px]">
                  Your Action Queue
                </h1>
                {activeUser && (
                  <span className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[10px] font-medium text-secondary">
                    {activeUser.name}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-secondary">{bannerMessage}</p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {hasAnyFilter && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-secondary hover:bg-subtle hover:text-primary"
              >
                <X className="h-3.5 w-3.5" />
                Reset Filter
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFamilyFilter(null);
                setGateFilter(null);
                setChip((prev) => (prev === "my_action" ? "all" : "my_action"));
              }}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                chip === "my_action"
                  ? "bg-accent text-accent-fg"
                  : "border border-hairline bg-subtle text-primary hover:bg-accent-soft hover:text-accent"
              }`}
            >
              <span>Filter My Queue</span>
              <span className="rounded-full bg-black/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums dark:bg-white/15">
                {metrics.myActionCount}
              </span>
            </button>
          </div>
        </section>

        {/* 4 Clickable Executive KPI Cards */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              id: "ready" as FilterChip,
              label: "Ready to Print",
              value: stats?.ready_to_print ?? metrics.readyCount,
              sub: "5/5 human sign-offs complete",
              icon: ShieldCheck,
              color: "var(--pass)",
              soft: "var(--pass-soft)",
              active: chip === "ready",
            },
            {
              id: "errors" as FilterChip,
              label: "Blocked by Errors",
              value: stats?.failed_checks ?? metrics.errorCount,
              sub: "Failed automated rule checks",
              icon: AlertTriangle,
              color: "var(--danger)",
              soft: "var(--danger-soft)",
              active: chip === "errors",
            },
            {
              id: "in_review" as FilterChip,
              label: "In Approval Pipeline",
              value: metrics.inReviewCount,
              sub: "Awaiting sequential gate sign-off",
              icon: Layers,
              color: "var(--info)",
              soft: "var(--info-soft)",
              active: chip === "in_review",
            },
            {
              id: "all" as FilterChip,
              label: "Avg Turnaround",
              value: stats ? formatDuration(stats.avg_turnaround_seconds) : "—",
              sub: "Mean review duration per gate",
              icon: Clock,
              color: "var(--accent)",
              soft: "var(--accent-soft)",
              active: false,
            },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <button
                key={kpi.label}
                type="button"
                onClick={() => {
                  setFamilyFilter(null);
                  setGateFilter(null);
                  setChip((prev) =>
                    kpi.id !== "all" && prev === kpi.id ? "all" : kpi.id
                  );
                }}
                style={
                  kpi.active ? { borderColor: kpi.color, boxShadow: `0 0 0 2px ${kpi.soft}` } : undefined
                }
                className="group min-w-0 rounded-2xl border border-hairline bg-surface p-4 text-left shadow-card transition-all hover:border-muted/40 focus:outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-medium text-muted">
                    {kpi.label}
                  </span>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: kpi.soft, color: kpi.color }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div
                  className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-primary"
                  style={kpi.active ? { color: kpi.color } : undefined}
                >
                  {isLoading ? (
                    <span className="skeleton-shimmer inline-block h-7 w-14 rounded-md" />
                  ) : (
                    kpi.value
                  )}
                </div>
                <p className="mt-1 truncate text-[11px] text-caption">
                  {kpi.sub}
                </p>
              </button>
            );
          })}
        </section>

        {/* 2 Interactive Infographics */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Compliance Health Breakdown */}
          <div className="min-w-0 rounded-2xl border border-hairline bg-surface p-4 shadow-card sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-primary">
                  Compliance Health Breakdown
                </h2>
                <p className="text-[11px] text-muted">
                  Click any rule family bar to filter affected SKUs
                </p>
              </div>
              {familyFilter && (
                <button
                  type="button"
                  onClick={() => setFamilyFilter(null)}
                  className="inline-flex items-center gap-1 rounded-md bg-subtle px-2 py-1 text-[10px] font-medium text-secondary hover:text-primary"
                >
                  Clear <X className="h-3 w-3" />
                </button>
              )}
            </div>

            {/* Segmented Proportion Bar */}
            <div className="mt-4">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-subtle">
                <div
                  style={{
                    width: `${(metrics.cleanCount / totalArtworks) * 100}%`,
                    backgroundColor: "var(--pass)",
                  }}
                  className="transition-all duration-500"
                  title={`Clean: ${metrics.cleanCount}`}
                />
                <div
                  style={{
                    width: `${(metrics.minorSkus / totalArtworks) * 100}%`,
                    backgroundColor: "var(--warn)",
                  }}
                  className="transition-all duration-500"
                  title={`Warnings: ${metrics.minorSkus}`}
                />
                <div
                  style={{
                    width: `${(metrics.criticalSkus / totalArtworks) * 100}%`,
                    backgroundColor: "var(--danger)",
                  }}
                  className="transition-all duration-500"
                  title={`Critical: ${metrics.criticalSkus}`}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--pass)" }} />
                  Clean <strong className="font-mono tabular-nums text-primary">{metrics.cleanCount}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--warn)" }} />
                  Minor <strong className="font-mono tabular-nums text-primary">{metrics.minorSkus}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--danger)" }} />
                  Critical <strong className="font-mono tabular-nums text-primary">{metrics.criticalSkus}</strong>
                </span>
              </div>
            </div>

            {/* Interactive Rule Family Bars */}
            <div className="mt-4 space-y-2.5">
              {metrics.familyCounts.map((rf) => {
                const active = familyFilter === rf.key;
                const pct = Math.min(100, (rf.count / totalArtworks) * 100);
                return (
                  <button
                    key={rf.key}
                    type="button"
                    onClick={() => {
                      setGateFilter(null);
                      setChip("all");
                      setFamilyFilter((prev) => (prev === rf.key ? null : rf.key));
                    }}
                    className={`block w-full min-w-0 rounded-lg p-2 text-left transition-colors ${
                      active ? "bg-subtle ring-1 ring-accent/40" : "hover:bg-subtle/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-primary">
                        {rf.label}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-secondary">
                        {rf.count} {rf.count === 1 ? "SKU" : "SKUs"}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-subtle">
                      <div
                        style={{
                          width: `${pct}%`,
                          backgroundColor: rf.color,
                        }}
                        className="h-full rounded-full transition-all duration-500"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5-Stage Sign-Off Pipeline Funnel */}
          <div className="min-w-0 rounded-2xl border border-hairline bg-surface p-4 shadow-card sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-primary">
                  5-Stage Sign-Off Pipeline
                </h2>
                <p className="text-[11px] text-muted">
                  Live bottlenecks across sequential gates — click a stage to filter
                </p>
              </div>
              {gateFilter && (
                <button
                  type="button"
                  onClick={() => setGateFilter(null)}
                  className="inline-flex items-center gap-1 rounded-md bg-subtle px-2 py-1 text-[10px] font-medium text-secondary hover:text-primary"
                >
                  Clear <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {metrics.pipelineCounts.map((stage) => {
                const active = gateFilter === stage.status;
                const pct = Math.min(100, (stage.count / totalArtworks) * 100);
                return (
                  <button
                    key={stage.status}
                    type="button"
                    onClick={() => {
                      setFamilyFilter(null);
                      setChip("all");
                      setGateFilter((prev) =>
                        prev === stage.status ? null : stage.status
                      );
                    }}
                    className={`flex min-h-[42px] w-full min-w-0 items-center gap-3 rounded-xl border px-3 py-2 text-left transition-all ${
                      active
                        ? "border-accent bg-accent-soft"
                        : "border-hairline bg-subtle/40 hover:border-muted/40 hover:bg-subtle"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                        active
                          ? "bg-accent text-accent-fg"
                          : "bg-surface text-secondary border border-hairline"
                      }`}
                    >
                      {stage.num}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-primary">
                          {stage.label}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-primary">
                          {stage.count}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                        <div
                          style={{
                            width: `${pct}%`,
                            backgroundColor: stage.count > 0 ? "var(--info)" : "transparent",
                          }}
                          className="h-full rounded-full transition-all duration-500"
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Dual-Mode Workspace Controls */}
        <section className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Scroll-bounded filter chips */}
            <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {(
                [
                  { id: "all", label: "All", count: artworks.length },
                  { id: "my_action", label: "My Action", count: metrics.myActionCount },
                  { id: "errors", label: "Has Errors", count: metrics.errorCount },
                  { id: "in_review", label: "In Review", count: metrics.inReviewCount },
                  { id: "ready", label: "Ready to Print", count: metrics.readyCount },
                ] as const
              ).map((item) => {
                const active = chip === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setChip(item.id)}
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "border-accent bg-accent text-accent-fg"
                        : "border-hairline bg-surface text-secondary hover:bg-subtle hover:text-primary"
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                        active ? "bg-black/15 text-accent-fg" : "bg-subtle text-muted"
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
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-muted hover:text-primary whitespace-nowrap"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <a
                href={`${API_BASE_URL}/api/export/batch-csv`}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-secondary hover:bg-subtle hover:text-primary whitespace-nowrap"
              >
                Export CSV
              </a>

              {/* Gallery / Table Toggle */}
              <div className="inline-flex rounded-lg border border-hairline bg-subtle p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("gallery")}
                  aria-label="Gallery view"
                  aria-pressed={viewMode === "gallery"}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                    viewMode === "gallery"
                      ? "bg-surface text-primary shadow-card"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Gallery</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-label="Table view"
                  aria-pressed={viewMode === "table"}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                    viewMode === "table"
                      ? "bg-surface text-primary shadow-card"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Table</span>
                </button>
              </div>
            </div>
          </div>

          {/* Content States */}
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
                  className="overflow-hidden rounded-2xl border border-hairline bg-surface"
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
              <CheckCircle2 className="mx-auto h-8 w-8 text-caption" />
              <p className="mt-2.5 text-sm font-semibold text-primary">
                No artworks match your active filters
              </p>
              <p className="mt-1 text-xs text-muted">
                Clear the search or reset filters to inspect all {artworks.length} SKUs.
              </p>
              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-accent px-4 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : viewMode === "gallery" ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filtered.map((item) => {
                const isMine = metrics.isMyAction(item);
                return (
                  <Link
                    key={item.id}
                    href={`/artworks/${item.id}`}
                    onMouseEnter={() => preloadArtwork(item.id)}
                    onFocus={() => preloadArtwork(item.id)}
                    className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-surface shadow-card transition-all hover:-translate-y-0.5 hover:shadow-float focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                      isMine ? "border-info/45" : "border-hairline hover:border-muted/40"
                    }`}
                  >
                    {/* Matte Framed Thumbnail */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-hairline bg-subtle/80 p-2.5">
                      <img
                        src={resolveAssetUrl(item.thumbnail_url)}
                        alt={`${item.code} ${item.product_name}`}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <span className="absolute left-2.5 top-2.5 rounded-md border border-hairline bg-surface/95 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary backdrop-blur-sm">
                        {item.code}
                      </span>
                      <span className="absolute right-2.5 top-2.5 rounded-md border border-hairline bg-surface/95 px-1.5 py-0.5 font-mono text-[10px] font-medium text-secondary backdrop-blur-sm">
                        v{item.latest_version_number}
                      </span>
                      <div className="absolute bottom-2.5 left-2.5">
                        <WorkflowBadge status={item.workflow_status} />
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                      <div className="min-w-0">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-primary group-hover:text-accent">
                          {item.product_name}
                        </h3>
                        <p className="mt-1 truncate text-[11px] text-muted">
                          {item.waiting_on_role
                            ? `Waiting on ${formatRoleLabel(item.waiting_on_role)} · ${formatDuration(item.waiting_seconds)}`
                            : item.workflow_status === "READY_TO_PRINT"
                            ? "Approved for press"
                            : "—"}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2.5">
                        <AutoCheckBadge
                          status={item.auto_check_status}
                          issueCount={item.issue_count}
                          compact
                        />
                        <StepDots
                          completedSteps={item.completed_steps}
                          workflowStatus={item.workflow_status}
                          showCount={false}
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-subtle/70 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {(
                        [
                          { id: "code", label: "SKU" },
                          { id: "product_name", label: "Product" },
                          { id: "version", label: "Version" },
                          { id: "status", label: "Status" },
                          { id: "issues", label: "Issues" },
                          { id: "gate", label: "Current Gate" },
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
                            <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right">Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {filtered.map((item) => (
                      <tr
                        key={item.id}
                        onMouseEnter={() => preloadArtwork(item.id)}
                        className="transition-colors hover:bg-subtle/50"
                      >
                        <td className="px-4 py-3 font-mono font-semibold text-primary whitespace-nowrap">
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
                        <td className="px-4 py-3 font-mono text-secondary whitespace-nowrap">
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
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-muted whitespace-nowrap">
                          {formatTimestamp(item.updated_at)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Link
                            href={`/artworks/${item.id}`}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-[11px] font-medium text-primary hover:bg-accent-soft hover:text-accent"
                          >
                            Proof
                            <ArrowRight className="h-3 w-3" />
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
