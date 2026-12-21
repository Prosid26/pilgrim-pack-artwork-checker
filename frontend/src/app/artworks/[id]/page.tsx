"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ShieldCheck,
  Upload,
  FileSearch,
  GitPullRequest,
  History,
  Database,
  Download,
  Columns2,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";
import {
  useArtworkDetail,
  usePackGuardBootstrap,
} from "@/lib/usePackGuardData";
import type { AuditVerifyResult } from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import { AutoCheckBadge, WorkflowBadge } from "@/components/StatusBadge";
import { ArtworkViewer } from "@/components/ArtworkViewer";
import { CheckReportTab } from "@/components/CheckReportTab";
import { WorkflowTab } from "@/components/WorkflowTab";
import { ExtractedDataTab } from "@/components/ExtractedDataTab";
import { AuditLogTab } from "@/components/AuditLogTab";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type InspectorTab = "checks" | "approvals" | "extracted" | "audit";

export default function ArtworkProofingPage() {
  const params = useParams<{ id: string }>();
  const artworkId = Number(params?.id);
  const { activeUser, setUsers } = useActiveUser();

  const { data: bootstrap, mutate: mutateBootstrap } = usePackGuardBootstrap();
  const {
    data: artwork,
    error,
    isLoading,
    mutate: mutateArtwork,
  } = useArtworkDetail(artworkId || null);

  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>("checks");
  const [selectedFindingIdx, setSelectedFindingIdx] = useState<number | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(null);

  useEffect(() => {
    if (bootstrap?.users) setUsers(bootstrap.users);
  }, [bootstrap?.users]);

  const versions = artwork?.versions || [];
  const activeVersion =
    versions.find((v) => v.version_number === selectedVersionNum) ||
    versions[versions.length - 1] ||
    null;

  const activeIdx = activeVersion
    ? versions.findIndex((v) => v.id === activeVersion.id)
    : -1;
  const previousVersion = activeIdx > 0 ? versions[activeIdx - 1] : null;

  useEffect(() => {
    setSelectedFindingIdx(null);
    if (!previousVersion) setCompareOpen(false);
  }, [activeVersion?.id, previousVersion]);

  const matchedMaster = useMemo(() => {
    const code = activeVersion?.matched_product_code || artwork?.product_code;
    if (!code) return null;
    return (
      bootstrap?.products?.find((p) => p.product_code === code) || null
    );
  }, [activeVersion?.matched_product_code, artwork?.product_code, bootstrap?.products]);

  const canUploadNew =
    !activeUser ||
    activeUser.role === "DESIGNER" ||
    activeUser.role === "DESIGN_LEAD";

  const refreshAll = () => {
    mutateArtwork();
    mutateBootstrap();
    setAuditOverride(null);
  };

  const auditStatus =
    auditOverride || bootstrap?.audit_summary || bootstrap?.audit_status || null;

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas">
      <Navbar
        auditStatus={auditStatus}
        onOpenAuditModal={() => setAuditModalOpen(true)}
        onOpenUploadModal={() => setUploadModalOpen(true)}
      />

      {/* Sticky Workspace Header */}
      <div className="sticky top-[57px] z-20 border-b border-hairline bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:px-5 lg:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-secondary hover:bg-subtle hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Queue</span>
            </Link>

            {artwork && (
              <>
                <span className="rounded-md bg-subtle px-2 py-0.5 font-mono text-xs font-bold text-primary">
                  {artwork.code}
                </span>
                <h1 className="min-w-0 truncate text-sm font-semibold text-primary sm:text-base">
                  {artwork.product_name}
                </h1>
              </>
            )}

            {/* Version Pills */}
            {versions.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto">
                {versions.map((v) => {
                  const selected = activeVersion?.id === v.id;
                  const isFinal = v.workflow_status === "READY_TO_PRINT";
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVersionNum(v.version_number)}
                      className={`inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border px-2 font-mono text-[11px] font-semibold transition-colors ${
                        selected
                          ? "border-accent bg-accent-soft text-accent"
                          : "border-hairline bg-surface text-muted hover:text-primary"
                      }`}
                    >
                      <span>v{v.version_number}</span>
                      {isFinal && <ShieldCheck className="h-3 w-3" />}
                    </button>
                  );
                })}
              </div>
            )}

            {activeVersion && (
              <WorkflowBadge
                status={activeVersion.workflow_status}
                labelOverride={
                  activeVersion.workflow_status === "READY_TO_PRINT"
                    ? "FINAL / READY TO PRINT"
                    : undefined
                }
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {previousVersion && (
              <button
                type="button"
                onClick={() => setCompareOpen((o) => !o)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  compareOpen
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-hairline bg-surface text-primary hover:bg-subtle"
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Compare vs v{previousVersion.version_number}</span>
              </button>
            )}

            {artwork && activeVersion && (
              <a
                href={`${API_BASE_URL}/api/artworks/${artwork.id}/export-csv?version_id=${activeVersion.id}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-primary hover:bg-subtle"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export CSV</span>
              </a>
            )}

            {artwork && canUploadNew && (
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-fg hover:bg-accent-hover"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload v{versions.length + 1}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5 lg:px-6">
        {error ? (
          <div
            className="rounded-2xl border p-6 text-sm"
            style={{
              backgroundColor: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            Failed to load artwork: {error.message}
          </div>
        ) : isLoading || !artwork || !activeVersion ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="skeleton-shimmer h-[460px] rounded-2xl lg:col-span-7" />
            <div className="skeleton-shimmer h-[460px] rounded-2xl lg:col-span-5" />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            {/* Left Proofing Canvas */}
            <div className="min-w-0 lg:col-span-7">
              <ArtworkViewer
                version={activeVersion}
                previousVersion={previousVersion}
                compareOpen={compareOpen}
                selectedFindingIdx={selectedFindingIdx}
                onSelectFinding={(idx) => {
                  setSelectedFindingIdx(idx);
                  if (idx !== null) setActiveTab("checks");
                }}
              />
            </div>

            {/* Right Tabbed Inspector */}
            <div className="min-w-0 space-y-3 lg:col-span-5 lg:max-h-[calc(100vh-148px)] lg:overflow-y-auto lg:pr-1">
              {/* Inspector Meta Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-surface px-3.5 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono font-semibold text-primary">
                    v{activeVersion.version_number}
                  </span>
                  <AutoCheckBadge
                    status={activeVersion.auto_check_status}
                    issueCount={activeVersion.check_findings.length}
                  />
                </div>
                <span className="truncate text-[11px] text-muted">
                  by <strong className="text-secondary">{activeVersion.uploader_name}</strong>
                </span>
              </div>

              {/* Sticky Inspector Tabs */}
              <div className="sticky top-[112px] z-10 grid grid-cols-4 gap-1 rounded-xl border border-hairline bg-surface p-1 shadow-card lg:top-0">
                {(
                  [
                    {
                      id: "checks",
                      label: "Checks",
                      icon: FileSearch,
                      count: activeVersion.check_findings.length,
                    },
                    {
                      id: "approvals",
                      label: "Approvals",
                      icon: GitPullRequest,
                      count: null,
                    },
                    {
                      id: "extracted",
                      label: "Data",
                      icon: Database,
                      count: null,
                    },
                    {
                      id: "audit",
                      label: "Audit",
                      icon: History,
                      count: artwork.audit_logs.length,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex min-h-[38px] min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-accent text-accent-fg shadow-card"
                          : "text-muted hover:bg-subtle hover:text-primary"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                      {tab.count != null && (
                        <span
                          className={`hidden rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums sm:inline ${
                            active
                              ? "bg-black/15 text-accent-fg"
                              : "bg-subtle text-muted"
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeTab === "checks" && (
                <CheckReportTab
                  artworkId={artwork.id}
                  version={activeVersion}
                  selectedFindingIdx={selectedFindingIdx}
                  onSelectFinding={setSelectedFindingIdx}
                />
              )}

              {activeTab === "approvals" && (
                <WorkflowTab version={activeVersion} onMutated={refreshAll} />
              )}

              {activeTab === "extracted" && (
                <ExtractedDataTab
                  version={activeVersion}
                  master={matchedMaster}
                />
              )}

              {activeTab === "audit" && (
                <AuditLogTab logs={artwork.audit_logs} />
              )}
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
        artworks={bootstrap?.artworks || []}
        products={bootstrap?.products || []}
        defaultArtworkId={artwork?.id || null}
        onUploaded={(res) => {
          setSelectedVersionNum(res.version_number);
          refreshAll();
        }}
      />
    </div>
  );
}
