"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE_URL, apiRequest, resolveAssetUrl } from "@/lib/api";
import { formatDuration, formatTimestamp } from "@/lib/format";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import {
  preloadArtwork,
  usePackGuardBootstrap,
} from "@/lib/usePackGuardData";
import { useCountUp } from "@/lib/useCountUp";
import type { ArtworkSummary, AuditVerifyResult } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import { StudioActivityStrip } from "@/components/StudioActivityStrip";
import { SlidingTabs } from "@/components/SlidingTabs";
import { RevealOnScroll } from "@/components/RevealOnScroll";
import { PressProofDesk } from "@/components/PressProofDesk";
import { PortfolioContactStrip } from "@/components/PortfolioContactStrip";
import {
  AutoCheckBadge,
  SignOffRuler,
  WorkflowBadge,
} from "@/components/StatusBadge";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type FilterTab = "all" | "my_queue" | "held" | "in_signoff" | "cleared";
type ViewMode = "sheet" | "table";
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

  const [tab, setTab] = useState<FilterTab>("all");
  const [familyFilter, setFamilyFilter] = useState<RuleFamilyKey | null>(null);
  const [gateFilter, setGateFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("sheet");
  const [sortField, setSortField] = useState<SortField>("code");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(
    null
  );
  const [hoveredRow, setHoveredRow] = useState<ArtworkSummary | null>(null);

  useEffect(() => {
    if (data?.users) setUsers(data.users);
  }, [data?.users]);

  const artworks = data?.artworks || [];
  const stats = data?.stats;
  const auditStatus =
    auditOverride || data?.audit_summary || data?.audit_status || null;

  const hasAnyFilter =
    tab !== "all" ||
    familyFilter !== null ||
    gateFilter !== null ||
    search.trim().length > 0;

  const clearFilters = () => {
    setTab("all");
    setFamilyFilter(null);
    setGateFilter(null);
    setSearch("");
  };

  const metrics = useMemo(() => {
    const isMyQueue = (a: (typeof artworks)[number]) => {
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
      isMyQueue,
      myQueueCount: artworks.filter(isMyQueue).length,
      heldCount: artworks.filter(
        (a) =>
          a.auto_check_status === "AUTO_FAIL" ||
          a.workflow_status === "CHANGES_REQUESTED"
      ).length,
      inSignOffCount: artworks.filter((a) =>
        a.workflow_status.startsWith("PENDING_")
      ).length,
      clearedCount: artworks.filter(
        (a) => a.workflow_status === "READY_TO_PRINT"
      ).length,
    };
  }, [artworks, activeUser]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = artworks.filter((a) => {
      if (tab === "my_queue" && !metrics.isMyQueue(a)) return false;
      if (
        tab === "held" &&
        a.auto_check_status !== "AUTO_FAIL" &&
        a.workflow_status !== "CHANGES_REQUESTED"
      )
        return false;
      if (tab === "in_signoff" && !a.workflow_status.startsWith("PENDING_"))
        return false;
      if (tab === "cleared" && a.workflow_status !== "READY_TO_PRINT")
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
  }, [artworks, tab, familyFilter, gateFilter, search, sortField, sortDir, metrics]);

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
        "Reset demo batch and audit log to initial seeded state?"
      )
    ) {
      return;
    }
    await apiRequest("/api/demo/reset", { method: "POST" });
    setAuditOverride(null);
    clearFilters();
    mutate();
  };

  const scrollToIndex = () => {
    const el = document.getElementById("proof-index");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const noticeText = !activeUser
    ? ""
    : activeUser.role === "DESIGNER"
    ? `${metrics.myQueueCount} ${
        metrics.myQueueCount === 1 ? "proof requires" : "proofs require"
      } revision`
    : `${metrics.myQueueCount} ${
        metrics.myQueueCount === 1 ? "proof awaiting" : "proofs awaiting"
      } your ${activeUser.name.replace(/\s*\(.*?\)\s*/g, "")} sign-off`;

  const clearedDisplay = useCountUp(
    stats?.ready_to_print ?? metrics.clearedCount,
    550,
    !isLoading
  );
  const heldDisplay = useCountUp(metrics.heldCount, 550, !isLoading);
  const signOffDisplay = useCountUp(metrics.inSignOffCount, 550, !isLoading);

  const filterKey = `${tab}-${familyFilter || "none"}-${gateFilter || "none"}-${search.trim()}`;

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

      <StudioActivityStrip
        artworks={artworks}
        auditStatus={auditStatus}
        onOpenAuditModal={() => setAuditModalOpen(true)}
      />

      <main className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        {/* Editorial Batch Header */}
        <section className="pt-7 pb-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between">
            <h1 className="font-serif text-[30px] font-medium leading-[1.12] tracking-[-0.02em] text-ink sm:text-[36px]">
              <span className="inline-block overflow-hidden align-bottom">
                <span className="mask-reveal-line">Release Batch —&nbsp;</span>
              </span>
              <span className="inline-block overflow-hidden align-bottom">
                <span
                  className="mask-reveal-line"
                  style={{ animationDelay: "80ms" }}
                >
                  Packaging Proofs
                </span>
              </span>
            </h1>

            {activeUser && (
              <p className="text-[13px] text-ink-secondary">
                {noticeText} —{" "}
                <button
                  type="button"
                  onClick={() => {
                    setFamilyFilter(null);
                    setGateFilter(null);
                    setTab((prev) =>
                      prev === "my_queue" ? "all" : "my_queue"
                    );
                    scrollToIndex();
                  }}
                  className="font-medium text-ink underline decoration-rule underline-offset-4 transition-colors hover:decoration-ink"
                >
                  {tab === "my_queue" ? "Show all" : "Filter queue"}
                </button>
              </p>
            )}
          </div>
        </section>

        {/* Flat Ruled Metric Strip (Replaces SaaS KPI cards) */}
        <RevealOnScroll delayMs={40}>
        <section className="grid grid-cols-2 border-t border-b border-rule lg:grid-cols-4 lg:divide-x lg:divide-rule">
          {[
            {
              id: "cleared" as FilterTab,
              label: "Cleared for Press",
              value: isLoading ? "—" : clearedDisplay,
              accent: "var(--botanical)",
              active: tab === "cleared",
            },
            {
              id: "held" as FilterTab,
              label: "Held for Revision",
              value: isLoading ? "—" : heldDisplay,
              accent: "var(--vermilion)",
              active: tab === "held",
            },
            {
              id: "in_signoff" as FilterTab,
              label: "In Sign-Off",
              value: isLoading ? "—" : signOffDisplay,
              accent: "var(--pressblue)",
              active: tab === "in_signoff",
            },
            {
              id: "all" as FilterTab,
              label: "Avg Turnaround",
              value: stats ? formatDuration(stats.avg_turnaround_seconds) : "—",
              accent: "var(--ink-primary)",
              active: false,
            },
          ].map((m, idx) => (
            <button
              key={m.label}
              type="button"
              onClick={() => {
                setFamilyFilter(null);
                setGateFilter(null);
                setTab((prev) =>
                  m.id !== "all" && prev === m.id ? "all" : m.id
                );
              }}
              style={
                m.active
                  ? { borderTop: `2px solid ${m.accent}`, paddingTop: "18px" }
                  : undefined
              }
              className={`group min-w-0 py-5 text-left transition-colors hover:bg-mat/40 focus:outline-none ${
                idx % 2 === 1 ? "border-l border-rule pl-5 lg:border-l-0" : ""
              } ${idx >= 2 ? "border-t border-rule lg:border-t-0" : ""} ${
                idx > 0 ? "lg:pl-7" : ""
              } pr-4`}
            >
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-muted group-hover:text-ink">
                {m.label}
              </div>
              <div
                className="mt-1.5 font-serif text-[34px] font-medium leading-none tracking-[-0.02em] tabular-nums text-ink sm:text-[38px]"
                style={m.active ? { color: m.accent } : undefined}
              >
                {m.value}
              </div>
            </button>
          ))}
        </section>
        </RevealOnScroll>

        {/* Interactive Press Proof Desk (Optical Loupe + Preflight Ledger) */}
        <RevealOnScroll delayMs={90}>
        <PressProofDesk
          artworks={artworks}
          familyFilter={familyFilter}
          gateFilter={gateFilter}
          onSelectFamily={(fam) => {
            setGateFilter(null);
            setTab("all");
            setFamilyFilter(fam);
            if (fam) scrollToIndex();
          }}
          onSelectGate={(status) => {
            setFamilyFilter(null);
            setTab("all");
            setGateFilter(status);
            if (status) scrollToIndex();
          }}
          onSelectReadiness={(nextTab) => {
            setFamilyFilter(null);
            setGateFilter(null);
            setTab(
              nextTab === "ready"
                ? "cleared"
                : nextTab === "in_review"
                ? "in_signoff"
                : "held"
            );
            scrollToIndex();
          }}
        />
        </RevealOnScroll>

        {/* Compact Portfolio Contact Strip */}
        <RevealOnScroll delayMs={60}>
        <PortfolioContactStrip artworks={artworks} />
        </RevealOnScroll>

        {/* Contact-Sheet Artwork Index */}
        <RevealOnScroll delayMs={60}>
        <section id="proof-index" className="scroll-mt-16 py-6">
          {/* Hairline Sliding Tab Bar */}
          <div className="flex flex-col gap-3 border-b border-rule sm:flex-row sm:items-end sm:justify-between">
            <div className="flex max-w-full items-center gap-4 overflow-x-auto">
              <SlidingTabs
                items={[
                  { id: "all", label: "All", count: artworks.length },
                  { id: "my_queue", label: "My Queue", count: metrics.myQueueCount },
                  { id: "held", label: "Held", count: metrics.heldCount },
                  { id: "in_signoff", label: "In Sign-Off", count: metrics.inSignOffCount },
                  { id: "cleared", label: "Cleared", count: metrics.clearedCount },
                ]}
                activeId={tab}
                onChange={(next) => setTab(next)}
              />

              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="shrink-0 whitespace-nowrap pb-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink underline underline-offset-4"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-4 pb-2.5 text-[12px]">
              <a
                href={`${API_BASE_URL}/api/export/batch-csv`}
                className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted underline decoration-rule underline-offset-4 hover:text-ink hover:decoration-ink whitespace-nowrap"
              >
                Export CSV
              </a>
              <span className="h-3 w-px bg-rule" />
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setViewMode("sheet")}
                  aria-label="Contact Sheet view"
                  aria-pressed={viewMode === "sheet"}
                  className={`font-medium transition-colors ${
                    viewMode === "sheet"
                      ? "text-ink underline decoration-ink underline-offset-4"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Contact Sheet
                </button>
                <span className="text-ink-faint">/</span>
                <button
                  type="button"
                  onClick={() => setViewMode("table")}
                  aria-label="Ledger Table view"
                  aria-pressed={viewMode === "table"}
                  className={`font-medium transition-colors ${
                    viewMode === "table"
                      ? "text-ink underline decoration-ink underline-offset-4"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  Ledger Table
                </button>
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="pt-5">
            {error ? (
              <div
                className="border-l-2 p-4 text-sm"
                style={{
                  borderColor: "var(--vermilion)",
                  backgroundColor: "var(--vermilion-soft)",
                  color: "var(--vermilion)",
                }}
              >
                Could not load PackGuard API: {error.message}
              </div>
            ) : isLoading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-[2px] border border-rule bg-surface"
                  >
                    <div className="skeleton-shimmer aspect-[4/3] w-full" />
                    <div className="space-y-2 p-3.5">
                      <div className="skeleton-shimmer h-4 w-3/4" />
                      <div className="skeleton-shimmer h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="border border-rule bg-surface px-6 py-12 text-center">
                <p className="font-serif text-[20px] text-ink">
                  No proofs match the active selection
                </p>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Reset filters to view all {artworks.length} artworks in this batch.
                </p>
                {hasAnyFilter && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 min-h-[36px] rounded-[2px] bg-action px-4 text-[12px] font-medium text-action-fg hover:bg-action-hover"
                  >
                    Show All Proofs
                  </button>
                )}
              </div>
            ) : viewMode === "sheet" ? (
              <div
                key={filterKey}
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              >
                {filtered.map((item, cardIdx) => {
                  const statusText =
                    item.workflow_status === "READY_TO_PRINT"
                      ? "Cleared for press"
                      : item.issue_count > 0
                      ? `${item.issue_count} preflight ${
                          item.issue_count === 1 ? "defect" : "defects"
                        }`
                      : item.workflow_status === "CHANGES_REQUESTED"
                      ? "Held for revision"
                      : "In sign-off";
                  const statusColor =
                    item.workflow_status === "READY_TO_PRINT"
                      ? "var(--botanical)"
                      : item.issue_count > 0
                      ? "var(--vermilion)"
                      : item.workflow_status === "CHANGES_REQUESTED"
                      ? "var(--ochre)"
                      : "var(--pressblue)";

                  return (
                    <Link
                      key={item.id}
                      href={`/artworks/${item.id}`}
                      onMouseEnter={() => preloadArtwork(item.id)}
                      onFocus={() => preloadArtwork(item.id)}
                      style={{ animationDelay: `${Math.min(cardIdx, 11) * 28}ms` }}
                      className="card-stagger-enter group flex min-w-0 flex-col rounded-[2px] border border-rule bg-surface transition-colors hover:border-ink-muted focus:outline-none"
                    >
                      {/* Top Hairline Metadata Strip */}
                      <div className="flex items-center justify-between border-b border-rule px-3 py-1.5 font-mono text-[10px] text-ink-muted">
                        <span className="font-medium text-ink">{item.code}</span>
                        <span>v{item.latest_version_number}</span>
                      </div>

                      {/* Matte Paper Preview Well with Hover Crop Marks */}
                      <div className="proof-card-crops aspect-[4/3] w-full overflow-hidden border-b border-rule bg-mat/70 p-3.5">
                        <img
                          src={resolveAssetUrl(item.thumbnail_url)}
                          alt={`${item.code} ${item.product_name}`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06]"
                        />
                      </div>

                      {/* Editorial Footer */}
                      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                        <h3 className="line-clamp-2 font-serif text-[17px] font-normal leading-snug text-ink group-hover:underline group-hover:decoration-rule group-hover:underline-offset-4">
                          {item.product_name}
                        </h3>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span
                            className="text-[11px] font-medium"
                            style={{ color: statusColor }}
                          >
                            {statusText}
                          </span>
                          <SignOffRuler
                            completedSteps={item.completed_steps}
                            workflowStatus={item.workflow_status}
                          />
                        </div>
                      </div>
                      {/* Expanding bottom ink hairline */}
                      <span
                        aria-hidden="true"
                        className="card-ink-underline block h-[1.5px] w-full bg-ink"
                      />
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-hidden border border-rule bg-surface">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-rule bg-mat/50 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-muted">
                        {(
                          [
                            { id: "code", label: "SKU" },
                            { id: "product_name", label: "Product" },
                            { id: "version", label: "Rev" },
                            { id: "status", label: "Status" },
                            { id: "issues", label: "Preflight" },
                            { id: "gate", label: "Sign-Off" },
                            { id: "updated", label: "Updated" },
                          ] as const
                        ).map((col) => (
                          <th key={col.id} className="px-4 py-2.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => toggleSort(col.id)}
                              className="inline-flex items-center gap-1 hover:text-ink"
                            >
                              {col.label}
                              <span className="text-[9px] text-ink-faint">
                                {sortField === col.id
                                  ? sortDir === "asc"
                                    ? "↑"
                                    : "↓"
                                  : ""}
                              </span>
                            </button>
                          </th>
                        ))}
                        <th className="px-4 py-2.5 text-right">Open</th>
                      </tr>
                    </thead>
                    <tbody
                      className="divide-y divide-rule"
                      onMouseLeave={() => setHoveredRow(null)}
                    >
                      {filtered.map((item) => (
                        <tr
                          key={item.id}
                          onMouseEnter={() => {
                            preloadArtwork(item.id);
                            setHoveredRow(item);
                          }}
                          className="transition-colors hover:bg-mat/35"
                        >
                          <td className="px-4 py-3 font-mono text-[12px] font-medium text-ink whitespace-nowrap">
                            {item.code}
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              href={`/artworks/${item.id}`}
                              className="font-serif text-[16px] text-ink hover:underline underline-offset-4"
                            >
                              {item.product_name}
                            </Link>
                          </td>
                          <td className="px-4 py-3 font-mono text-[12px] text-ink-secondary whitespace-nowrap">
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
                            <SignOffRuler
                              completedSteps={item.completed_steps}
                              workflowStatus={item.workflow_status}
                              showCount
                            />
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-ink-muted whitespace-nowrap">
                            {formatTimestamp(item.updated_at)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Link
                              href={`/artworks/${item.id}`}
                              className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink underline decoration-rule underline-offset-4 hover:decoration-ink"
                            >
                              Inspect →
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
        </RevealOnScroll>
      </main>

      {/* Desktop Lookbook Floating Thumbnail Preview for Ledger Table */}
      {viewMode === "table" && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed right-8 bottom-8 z-30 hidden w-[236px] rounded-[2px] border border-rule bg-surface p-2 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block ${
            hoveredRow
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-2 scale-95 opacity-0"
          }`}
        >
          {hoveredRow && (
            <>
              <div className="aspect-[4/3] w-full overflow-hidden border border-rule bg-mat p-2">
                <img
                  src={resolveAssetUrl(hoveredRow.thumbnail_url)}
                  alt=""
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2 px-0.5">
                <span className="font-mono text-[10px] font-medium text-ink">
                  {hoveredRow.code} · v{hoveredRow.latest_version_number}
                </span>
                <span className="font-mono text-[9px] uppercase tracking-[0.06em] text-ink-muted">
                  {hoveredRow.issue_count === 0
                    ? "Clean"
                    : `${hoveredRow.issue_count} ${
                        hoveredRow.issue_count === 1 ? "flag" : "flags"
                      }`}
                </span>
              </div>
              <p className="mt-0.5 truncate px-0.5 font-serif text-[13px] text-ink-secondary">
                {hoveredRow.product_name}
              </p>
            </>
          )}
        </div>
      )}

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
