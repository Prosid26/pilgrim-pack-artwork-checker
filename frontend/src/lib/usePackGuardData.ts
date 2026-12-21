"use client";

import useSWR, { preload } from "swr";
import { API_BASE_URL, fetcher } from "@/lib/api";
import type {
  ArtworkDetail,
  ArtworkSummary,
  AuditVerifyResult,
  BootstrapPayload,
  DashboardStats,
  ProductMaster,
  User,
} from "@/lib/types";

async function hydrateMissingFindingSummaries(
  artworks: ArtworkSummary[]
): Promise<ArtworkSummary[]> {
  const needsHydration = artworks.filter(
    (a) => a.issue_count > 0 && (!a.finding_error_types || a.finding_error_types.length === 0)
  );
  if (needsHydration.length === 0) return artworks;

  const details = await Promise.all(
    needsHydration.map((a) =>
      fetcher<ArtworkDetail>(`/api/artworks/${a.id}`).catch(() => null)
    )
  );

  const byId = new Map<number, ArtworkDetail>();
  for (const d of details) {
    if (d) byId.set(d.id, d);
  }

  return artworks.map((a) => {
    const det = byId.get(a.id);
    if (!det || !det.versions?.length) return a;
    const latest = det.versions[det.versions.length - 1];
    const findings = latest.check_findings || [];
    return {
      ...a,
      critical_count: findings.filter((f) => f.severity === "CRITICAL").length,
      finding_error_types: findings
        .map((f) => f.error_type)
        .filter((x): x is string => Boolean(x)),
      finding_rule_ids: findings
        .map((f) => f.rule_id)
        .filter((x): x is string => Boolean(x)),
    };
  });
}

async function fetchBootstrapWithFallback(): Promise<BootstrapPayload> {
  const res = await fetch(`${API_BASE_URL}/api/bootstrap`, {
    cache: "no-store",
  });
  if (res.ok) {
    const json = (await res.json()) as BootstrapPayload;
    const hydratedArtworks = await hydrateMissingFindingSummaries(json.artworks || []);
    return {
      ...json,
      artworks: hydratedArtworks,
      audit_status: json.audit_summary || json.audit_status,
      audit_summary: json.audit_summary || json.audit_status,
    };
  }

  // Graceful fallback during staggered deployments if /api/bootstrap returns 404
  if (res.status === 404) {
    const [artworksRaw, users, audit_status, products, statsRes] = await Promise.all([
      fetcher<ArtworkSummary[]>("/api/artworks"),
      fetcher<User[]>("/api/users"),
      fetcher<AuditVerifyResult>("/api/audit/verify"),
      fetcher<ProductMaster[]>("/api/products").catch(() => []),
      fetcher<DashboardStats>("/api/stats").catch(() => null),
    ]);

    const artworks = await hydrateMissingFindingSummaries(artworksRaw);
    const derivedStats: DashboardStats = statsRes || {
      total_artworks: artworks.length,
      ready_to_print: artworks.filter((a) => a.workflow_status === "READY_TO_PRINT").length,
      failed_checks: artworks.filter((a) => a.auto_check_status === "AUTO_FAIL").length,
      changes_requested: artworks.filter((a) => a.workflow_status === "CHANGES_REQUESTED").length,
      avg_turnaround_seconds: 0,
      gemini_configured: true,
    };

    return {
      artworks,
      users,
      stats: derivedStats,
      audit_status,
      audit_summary: audit_status,
      products,
    };
  }

  let detail = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    if (body?.detail) detail = body.detail;
  } catch {
    // ignore
  }
  throw new Error(detail);
}

export function usePackGuardBootstrap() {
  return useSWR<BootstrapPayload>(
    "packguard-bootstrap",
    fetchBootstrapWithFallback,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
      keepPreviousData: true,
    }
  );
}

export function useArtworkDetail(artworkId: number | null) {
  return useSWR<ArtworkDetail>(
    artworkId ? `/api/artworks/${artworkId}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
      keepPreviousData: true,
    }
  );
}

export function preloadArtwork(artworkId: number) {
  if (!artworkId) return;
  preload(`/api/artworks/${artworkId}`, fetcher);
}
