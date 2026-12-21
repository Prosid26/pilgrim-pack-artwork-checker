"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE_URL, apiRequest, resolveAssetUrl } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import { artworkMatchesFamily, type RuleFamilyKey } from "@/lib/rules";
import {
  preloadArtwork,
  usePackGuardBootstrap,
} from "@/lib/usePackGuardData";
import type { ArtworkSummary, AuditVerifyResult } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import { StudioActivityStrip } from "@/components/StudioActivityStrip";
import { HeroAtelierStage } from "@/components/HeroAtelierStage";
import { ComplianceInfographics } from "@/components/ComplianceInfographics";
import { PortfolioContactStrip } from "@/components/PortfolioContactStrip";
import { SlidingTabs } from "@/components/SlidingTabs";
import { RevealOnScroll } from "@/components/RevealOnScroll";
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

  const roleNotice = !activeUser
    ? ""
    : activeUser.role === "DESIGNER"
    ? `${metrics.myQueueCount} ${
        metrics.myQueueCount === 1 ? "proof needs" : "proofs need"
      } revision`
    : `${metrics.myQueueCount} ${
        metrics.myQueueCount === 1 ? "proof awaits" : "proofs await"
      } ${activeUser.name.replace(/\s*\(.*?\)\s*/g, "")}`;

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

      <main>
        {/* High-Impact Kinetic Editorial Studio Hero */}
        <HeroAtelierStage
          artworks={artworks}
          isLoading={isLoading}
          statsAvgSeconds={stats?.avg_turnaround_seconds ?? null}
          roleNotice={roleNotice}
          activeMetricTab={tab}
          onSelectMetric={(next) => {
            setFamilyFilter(null);
            setGateFilter(null);
            setTab((prev) => (next !== "all" && prev === next ? "all" : next));
            if (next !== "all") scrollToIndex();
          }}
          onUploadProof={() => setUploadModalOpen(true)}
          onInspectDefective={() => {
            setFamilyFilter(null);
            setGateFilter(null);
            setTab("held");
            scrollToIndex();
          }}
        />

        {/* Sculptural Compliance Arc Gauge & 5-Gate Animated Pipeline */}
        <RevealOnScroll delayMs={40}>
          <ComplianceInfographics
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
          />
        </RevealOnScroll>

        {/* Portfolio Index Strip */}
        <RevealOnScroll delayMs={60}>
          <PortfolioContactStrip artworks={artworks} />
        </RevealOnScroll>

        {/* Luxury Lookbook Artwork Gallery / Ledger Table */}
        <RevealOnScroll delayMs={60}>
          <section
            id="proof-index"
            className="mx-auto max-w-[1440px] scroll-mt-16 px-4 pt-6 pb-16 sm:px-6 lg:px-8"
          >
            {/* Header & Sliding Tab Bar */}
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-gold">
                  Release Archive
                </span>
                <h2 className="mt-1 font-serif text-[28px] font-medium leading-tight text-ink">
                  Packaging Proofs
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-[12px]">
                <a
                  href={`${API_BASE_URL}/api/export/batch-csv`}
                  className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted underline decoration-rule underline-offset-4 hover:text-gold hover:decoration-gold whitespace-nowrap"
                >
                  Export Batch CSV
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
                        ? "text-ink underline decoration-gold underline-offset-4"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Gallery
                  </button>
                  <span className="text-ink-faint">/</span>
                  <button
                    type="button"
                    onClick={() => setViewMode("table")}
                    aria-label="Ledger Table view"
                    aria-pressed={viewMode === "table"}
                    className={`font-medium transition-colors ${
                      viewMode === "table"
                        ? "text-ink underline decoration-gold underline-offset-4"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    Ledger Table
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule">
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
                    className="shrink-0 whitespace-nowrap pb-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-gold underline underline-offset-4"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>

            {/* Content */}
            <div className="pt-6">
              {error ? (
                <div
                  className="rounded-[3px] border-l-2 p-4 text-sm"
                  style={{
                    borderColor: "var(--vermilion)",
                    backgroundColor: "var(--vermilion-soft)",
                    color: "var(--vermilion)",
                  }}
                >
                  Could not load PackGuard API: {error.message}
                </div>
              ) : isLoading ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="overflow-hidden rounded-[4px] border border-rule bg-surface shadow-atelier"
                    >
                      <div className="skeleton-shimmer aspect-[4/3] w-full" />
                      <div className="space-y-2 p-4">
                        <div className="skeleton-shimmer h-4 w-3/4" />
                        <div className="skeleton-shimmer h-3 w-1/2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="rounded-[4px] border border-rule bg-surface px-6 py-14 text-center shadow-atelier">
                  <p className="font-serif text-[22px] text-ink">
                    No proofs match the active selection
                  </p>
                  <p className="mt-1.5 text-[13px] text-ink-muted">
                    Reset filters to view all {artworks.length} artworks in this batch.
                  </p>
                  {hasAnyFilter && (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-5 min-h-[40px] rounded-[2px] bg-action px-5 text-[12px] font-medium text-action-fg hover:bg-action-hover"
                    >
                      Show All Proofs
                    </button>
                  )}
                </div>
              ) : viewMode === "sheet" ? (
                <div
                  key={filterKey}
                  className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
                >
                  {filtered.map((item, cardIdx) => {
                    const pillText =
                      item.workflow_status === "READY_TO_PRINT"
                        ? "Cleared"
                        : item.issue_count > 0
                        ? `${item.issue_count} ${
                            item.issue_count === 1 ? "Defect" : "Defects"
                          }`
                        : item.workflow_status === "CHANGES_REQUESTED"
                        ? "Revision"
                        : "In Sign-Off";
                    const pillColor =
                      item.workflow_status === "READY_TO_PRINT"
                        ? "var(--botanical)"
                        : item.issue_count > 0
                        ? "var(--vermilion)"
                        : item.workflow_status === "CHANGES_REQUESTED"
                        ? "var(--ochre)"
                        : "var(--pressblue)";
                    const pillBg =
                      item.workflow_status === "READY_TO_PRINT"
                        ? "var(--botanical-soft)"
                        : item.issue_count > 0
                        ? "var(--vermilion-soft)"
                        : item.workflow_status === "CHANGES_REQUESTED"
                        ? "var(--ochre-soft)"
                        : "var(--pressblue-soft)";

                    return (
                      <Link
                        key={item.id}
                        href={`/artworks/${item.id}`}
                        onMouseEnter={() => preloadArtwork(item.id)}
                        onFocus={() => preloadArtwork(item.id)}
                        style={{ animationDelay: `${Math.min(cardIdx, 11) * 32}ms` }}
                        className="card-stagger-enter group flex min-w-0 flex-col overflow-hidden rounded-[4px] border border-rule bg-surface shadow-atelier transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-gold/70 focus:outline-none"
                      >
                        {/* Top Metadata Strip */}
                        <div className="flex items-center justify-between border-b border-rule px-3.5 py-2 font-mono text-[10px] text-ink-muted">
                          <span className="font-medium tracking-[0.06em] text-ink">
                            {item.code}
                          </span>
                          <span className="rounded-[2px] border border-rule bg-elevated px-1.5 py-0.5 text-[9px] text-ink-secondary">
                            v{item.latest_version_number}
                          </span>
                        </div>

                        {/* Studio-Lit Archival Cream Paper Frame (Never raw white on obsidian!) */}
                        <div className="proof-card-crops aspect-[4/3] w-full overflow-hidden border-b border-rule bg-mat/75 p-4">
                          <div className="paper-proof-frame flex h-full w-full items-center justify-center overflow-hidden rounded-[2px] p-1.5">
                            <img
                              src={resolveAssetUrl(item.thumbnail_url)}
                              alt={`${item.code} ${item.product_name}`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.05]"
                            />
                          </div>
                        </div>

                        {/* Editorial Footer */}
                        <div className="flex flex-1 flex-col justify-between gap-3.5 p-4">
                          <h3 className="line-clamp-2 font-serif text-[18px] font-medium leading-snug text-ink transition-colors group-hover:text-gold">
                            {item.product_name}
                          </h3>

                          <div className="flex items-center justify-between gap-2 pt-0.5">
                            <span
                              className="inline-flex items-center rounded-[2px] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.05em]"
                              style={{ color: pillColor, backgroundColor: pillBg }}
                            >
                              {pillText}
                            </span>
                            <SignOffRuler
                              completedSteps={item.completed_steps}
                              workflowStatus={item.workflow_status}
                            />
                          </div>
                        </div>

                        {/* Expanding Champagne Bottom Accent Bar */}
                        <span
                          aria-hidden="true"
                          className="card-ink-underline block h-[2px] w-full"
                          style={{ backgroundColor: "var(--gold)" }}
                        />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <div className="overflow-hidden rounded-[4px] border border-rule bg-surface shadow-atelier">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-rule bg-elevated font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-ink-muted">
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
                            <th key={col.id} className="px-4 py-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleSort(col.id)}
                                className="inline-flex items-center gap-1 hover:text-gold"
                              >
                                {col.label}
                                <span className="text-[9px] text-gold">
                                  {sortField === col.id
                                    ? sortDir === "asc"
                                      ? "↑"
                                      : "↓"
                                    : ""}
                                </span>
                              </button>
                            </th>
                          ))}
                          <th className="px-4 py-3 text-right">Open</th>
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
                            className="transition-colors hover:bg-gold-soft/40"
                          >
                            <td className="px-4 py-3.5 font-mono text-[12px] font-medium text-ink whitespace-nowrap">
                              {item.code}
                            </td>
                            <td className="px-4 py-3.5">
                              <Link
                                href={`/artworks/${item.id}`}
                                className="font-serif text-[17px] text-ink hover:text-gold hover:underline underline-offset-4"
                              >
                                {item.product_name}
                              </Link>
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[12px] text-ink-secondary whitespace-nowrap">
                              v{item.latest_version_number}
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <WorkflowBadge status={item.workflow_status} />
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <AutoCheckBadge
                                status={item.auto_check_status}
                                issueCount={item.issue_count}
                                compact
                              />
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <SignOffRuler
                                completedSteps={item.completed_steps}
                                workflowStatus={item.workflow_status}
                                showCount
                              />
                            </td>
                            <td className="px-4 py-3.5 font-mono text-[11px] tabular-nums text-ink-muted whitespace-nowrap">
                              {formatTimestamp(item.updated_at)}
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <Link
                                href={`/artworks/${item.id}`}
                                className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink underline decoration-gold underline-offset-4 hover:text-gold"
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
          className={`pointer-events-none fixed right-8 bottom-8 z-30 hidden w-[250px] rounded-[4px] border border-gold/50 bg-elevated p-2.5 shadow-atelier transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:block ${
            hoveredRow
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-2 scale-95 opacity-0"
          }`}
        >
          {hoveredRow && (
            <>
              <div className="paper-proof-frame aspect-[4/3] w-full overflow-hidden rounded-[2px] p-2">
                <img
                  src={resolveAssetUrl(hoveredRow.thumbnail_url)}
                  alt=""
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-2 px-0.5">
                <span className="font-mono text-[10px] font-medium text-ink">
                  {hoveredRow.code} · v{hoveredRow.latest_version_number}
                </span>
                <span
                  className="font-mono text-[9px] uppercase tracking-[0.06em]"
                  style={{
                    color:
                      hoveredRow.issue_count === 0
                        ? "var(--botanical)"
                        : "var(--vermilion)",
                  }}
                >
                  {hoveredRow.issue_count === 0
                    ? "Clean"
                    : `${hoveredRow.issue_count} ${
                        hoveredRow.issue_count === 1 ? "defect" : "defects"
                      }`}
                </span>
              </div>
              <p className="mt-0.5 truncate px-0.5 font-serif text-[14px] text-ink-secondary">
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
