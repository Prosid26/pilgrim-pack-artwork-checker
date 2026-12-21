"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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

type InspectorTab = "preflight" | "signoffs" | "specs" | "audit";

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

  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<InspectorTab>("preflight");
  const [selectedFindingIdx, setSelectedFindingIdx] = useState<number | null>(
    null
  );
  const [compareOpen, setCompareOpen] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [auditOverride, setAuditOverride] = useState<AuditVerifyResult | null>(
    null
  );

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
    return bootstrap?.products?.find((p) => p.product_code === code) || null;
  }, [
    activeVersion?.matched_product_code,
    artwork?.product_code,
    bootstrap?.products,
  ]);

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

      {/* Sticky Editorial Preflight Header */}
      <div className="sticky top-[57px] z-20 border-b border-rule bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-[32px] items-center gap-1.5 text-[12px] font-medium text-ink-secondary hover:text-ink"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </Link>

            <span className="h-4 w-px bg-rule" />

            {artwork && (
              <>
                <span className="font-mono text-[12px] font-medium text-ink">
                  {artwork.code}
                </span>
                <h1 className="min-w-0 truncate font-serif text-[20px] font-medium leading-none text-ink sm:text-[22px]">
                  {artwork.product_name}
                </h1>
              </>
            )}

            {versions.length > 0 && (
              <div className="flex items-center gap-1 overflow-x-auto">
                {versions.map((v) => {
                  const selected = activeVersion?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVersionNum(v.version_number)}
                      className={`min-h-[28px] shrink-0 rounded-[2px] border px-2 font-mono text-[11px] transition-colors ${
                        selected
                          ? "border-ink bg-ink text-surface"
                          : "border-rule bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      v{v.version_number}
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
                    ? "FINAL / CLEARED FOR PRESS"
                    : undefined
                }
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {previousVersion && (
              <button
                type="button"
                onClick={() => setCompareOpen((o) => !o)}
                className={`min-h-[32px] rounded-[2px] border px-3 text-[12px] font-medium transition-colors ${
                  compareOpen
                    ? "border-ink bg-ink text-surface"
                    : "border-rule bg-surface text-ink hover:border-ink-muted"
                }`}
              >
                Compare Revisions
              </button>
            )}

            {artwork && activeVersion && (
              <a
                href={`${API_BASE_URL}/api/artworks/${artwork.id}/export-csv?version_id=${activeVersion.id}`}
                className="inline-flex min-h-[32px] items-center rounded-[2px] border border-rule bg-surface px-3 text-[12px] font-medium text-ink hover:border-ink-muted"
              >
                Export CSV
              </a>
            )}

            {artwork && canUploadNew && (
              <button
                type="button"
                onClick={() => setUploadModalOpen(true)}
                className="min-h-[32px] rounded-[2px] bg-action px-3.5 text-[12px] font-medium text-action-fg hover:bg-action-hover"
              >
                Upload v{versions.length + 1}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Ruled Split-Pane Proofing Board + Preflight Inspector */}
      <main className="mx-auto max-w-[1440px]">
        {error ? (
          <div className="p-6">
            <div
              className="border-l-2 p-4 text-sm"
              style={{
                borderColor: "var(--vermilion)",
                backgroundColor: "var(--vermilion-soft)",
                color: "var(--vermilion)",
              }}
            >
              Failed to load proof: {error.message}
            </div>
          </div>
        ) : isLoading || !artwork || !activeVersion ? (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="skeleton-shimmer h-[520px] lg:col-span-7" />
            <div className="skeleton-shimmer h-[520px] border-l border-rule lg:col-span-5" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Proofing Board */}
            <div className="min-w-0 border-b border-rule lg:col-span-7 lg:border-b-0 lg:border-r">
              <ArtworkViewer
                version={activeVersion}
                previousVersion={previousVersion}
                compareOpen={compareOpen}
                selectedFindingIdx={selectedFindingIdx}
                onSelectFinding={(idx) => {
                  setSelectedFindingIdx(idx);
                  if (idx !== null) setActiveTab("preflight");
                }}
              />
            </div>

            {/* Right Ruled Preflight Inspector */}
            <div className="min-w-0 bg-surface lg:col-span-5 lg:max-h-[calc(100vh-110px)] lg:overflow-y-auto">
              {/* Revision meta strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-4 py-2 text-[11px] text-ink-muted">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-medium text-ink">
                    v{activeVersion.version_number}
                  </span>
                  <AutoCheckBadge
                    status={activeVersion.auto_check_status}
                    issueCount={activeVersion.check_findings.length}
                  />
                </div>
                <span className="truncate font-mono text-[10px]">
                  {activeVersion.uploader_name}
                </span>
              </div>

              {/* Clean Underline Tab Bar */}
              <div className="sticky top-[106px] z-10 flex items-center gap-5 overflow-x-auto border-b border-rule bg-surface px-4 lg:top-0">
                {(
                  [
                    {
                      id: "preflight",
                      label: "Preflight",
                      count: activeVersion.check_findings.length,
                    },
                    { id: "signoffs", label: "Sign-Offs", count: null },
                    { id: "specs", label: "Specs", count: null },
                    {
                      id: "audit",
                      label: "Audit Log",
                      count: artwork.audit_logs.length,
                    },
                  ] as const
                ).map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`shrink-0 whitespace-nowrap border-b-2 py-2.5 text-[12px] font-medium transition-colors ${
                        active
                          ? "border-ink text-ink"
                          : "border-transparent text-ink-muted hover:text-ink"
                      }`}
                    >
                      {t.label}
                      {t.count != null && (
                        <sup className="ml-1 font-mono text-[9px] tabular-nums text-ink-faint">
                          {t.count}
                        </sup>
                      )}
                    </button>
                  );
                })}
              </div>

              {activeTab === "preflight" && (
                <CheckReportTab
                  artworkId={artwork.id}
                  version={activeVersion}
                  selectedFindingIdx={selectedFindingIdx}
                  onSelectFinding={setSelectedFindingIdx}
                />
              )}

              {activeTab === "signoffs" && (
                <WorkflowTab version={activeVersion} onMutated={refreshAll} />
              )}

              {activeTab === "specs" && (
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
