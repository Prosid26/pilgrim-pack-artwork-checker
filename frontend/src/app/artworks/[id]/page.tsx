"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import {
  ArrowLeft,
  ShieldCheck,
  Upload,
  FileSearch,
  GitPullRequest,
  History,
  User,
} from "lucide-react";
import { fetcher } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import type {
  ArtworkDetail,
  AuditVerifyResult,
  BootstrapPayload,
} from "@/lib/types";
import { useActiveUser } from "@/components/UserContext";
import { Navbar } from "@/components/Navbar";
import { AutoCheckBadge, WorkflowBadge } from "@/components/StatusBadge";
import { ArtworkViewer } from "@/components/ArtworkViewer";
import { CheckReportTab } from "@/components/CheckReportTab";
import { WorkflowTab } from "@/components/WorkflowTab";
import { AuditLogTab } from "@/components/AuditLogTab";
import { AuditVerifyModal } from "@/components/AuditVerifyModal";
import { UploadModal } from "@/components/UploadModal";

type WorkspaceTab = "report" | "workflow" | "audit";

export default function ArtworkInspectorPage() {
  const params = useParams<{ id: string }>();
  const artworkId = Number(params?.id);
  const { setUsers } = useActiveUser();

  const { data: bootstrap, mutate: mutateBootstrap } = useSWR<BootstrapPayload>(
    "/api/bootstrap",
    fetcher
  );
  const {
    data: artwork,
    error,
    isLoading,
    mutate: mutateArtwork,
  } = useSWR<ArtworkDetail>(
    artworkId ? `/api/artworks/${artworkId}` : null,
    fetcher
  );

  const [selectedVersionNum, setSelectedVersionNum] = useState<number | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("report");
  const [selectedFindingIdx, setSelectedFindingIdx] = useState<number | null>(
    null
  );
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
  }, [activeVersion?.id]);

  const refreshAll = () => {
    mutateArtwork();
    mutateBootstrap();
    setAuditOverride(null);
  };

  return (
    <div className="min-h-screen bg-alabaster">
      <Navbar
        auditStatus={auditOverride || bootstrap?.audit_status || null}
        onOpenAuditModal={() => setAuditModalOpen(true)}
        onOpenUploadModal={() => setUploadModalOpen(true)}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 space-y-5">
        {/* Back Breadcrumb + Header */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-pilgrim"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Artwork Queue
            </Link>
            {artwork && (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-ink">
                  {artwork.code} · {artwork.product_name}
                </h1>
                {artwork.product_code && (
                  <span className="rounded-md bg-zinc-200/70 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                    SKU {artwork.product_code}
                  </span>
                )}
              </div>
            )}
          </div>

          {artwork && (
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-pilgrim/30 bg-pilgrim-soft px-3.5 py-2 text-xs font-semibold text-pilgrim transition-colors hover:bg-pilgrim hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload New Version (v{versions.length + 1})
            </button>
          )}
        </div>

        {error ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
            Failed to load artwork: {error.message}
          </div>
        ) : isLoading || !artwork || !activeVersion ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
            Loading artwork inspector…
          </div>
        ) : (
          <>
            {/* Version Selector Strip */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-2.5 shadow-sm">
              <span className="px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Versions
              </span>
              {versions.map((v) => {
                const isSelected = v.id === activeVersion.id;
                const isFinal = v.workflow_status === "READY_TO_PRINT";
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVersionNum(v.version_number)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition-all ${
                      isSelected
                        ? "border-pilgrim bg-pilgrim-soft/70 text-ink shadow-sm ring-1 ring-pilgrim/20"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    <span className="font-mono font-bold">
                      v{v.version_number}
                    </span>
                    {isFinal ? (
                      <span className="inline-flex items-center gap-1 rounded bg-pilgrim px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        <ShieldCheck className="h-3 w-3" />
                        FINAL / READY TO PRINT
                      </span>
                    ) : (
                      <WorkflowBadge status={v.workflow_status} />
                    )}
                    <AutoCheckBadge
                      status={v.auto_check_status}
                      issueCount={v.check_findings.length}
                    />
                  </button>
                );
              })}

              <div className="ml-auto hidden items-center gap-2 px-2 text-[11px] text-zinc-500 lg:flex">
                <User className="h-3.5 w-3.5" />
                <span>
                  Uploaded by{" "}
                  <strong className="text-zinc-700">
                    {activeVersion.uploader_name}
                  </strong>{" "}
                  · {formatTimestamp(activeVersion.created_at)}
                </span>
              </div>
            </div>

            {/* Split Workspace */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
              {/* Left Column — Interactive Artwork Viewer */}
              <div className="lg:col-span-7">
                <ArtworkViewer
                  version={activeVersion}
                  previousVersion={previousVersion}
                  selectedFindingIdx={selectedFindingIdx}
                  onSelectFinding={(idx) => {
                    setSelectedFindingIdx(idx);
                    if (idx !== null) setActiveTab("report");
                  }}
                />
              </div>

              {/* Right Column — Tabbed Workspace */}
              <div className="lg:col-span-5 space-y-4">
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-zinc-200 bg-white p-1 shadow-sm">
                  {(
                    [
                      {
                        id: "report",
                        label: "Check Report",
                        icon: FileSearch,
                        badge: activeVersion.check_findings.length,
                      },
                      {
                        id: "workflow",
                        label: "Workflow",
                        icon: GitPullRequest,
                        badge: null,
                      },
                      {
                        id: "audit",
                        label: "Audit Log",
                        icon: History,
                        badge: artwork.audit_logs.length,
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
                        className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                          active
                            ? "bg-pilgrim text-white shadow-sm"
                            : "text-zinc-600 hover:bg-zinc-100 hover:text-ink"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                        {tab.badge != null && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                              active
                                ? "bg-white/20 text-white"
                                : "bg-zinc-100 text-zinc-600"
                            }`}
                          >
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {activeTab === "report" && (
                  <CheckReportTab
                    artworkId={artwork.id}
                    version={activeVersion}
                    selectedFindingIdx={selectedFindingIdx}
                    onSelectFinding={setSelectedFindingIdx}
                  />
                )}

                {activeTab === "workflow" && (
                  <WorkflowTab version={activeVersion} onMutated={refreshAll} />
                )}

                {activeTab === "audit" && (
                  <AuditLogTab logs={artwork.audit_logs} />
                )}
              </div>
            </div>
          </>
        )}
      </main>

      <AuditVerifyModal
        open={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        initialStatus={auditOverride || bootstrap?.audit_status || null}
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
