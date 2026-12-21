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

async function fetchBootstrapWithFallback(): Promise<BootstrapPayload> {
  const res = await fetch(`${API_BASE_URL}/api/bootstrap`, {
    cache: "no-store",
  });
  if (res.ok) {
    const json = (await res.json()) as BootstrapPayload;
    return {
      ...json,
      audit_status: json.audit_summary || json.audit_status,
      audit_summary: json.audit_summary || json.audit_status,
    };
  }

  // Graceful fallback during staggered deployments if /api/bootstrap returns 404
  if (res.status === 404) {
    const [artworks, users, audit_status, products, statsRes] = await Promise.all([
      fetcher<ArtworkSummary[]>("/api/artworks"),
      fetcher<User[]>("/api/users"),
      fetcher<AuditVerifyResult>("/api/audit/verify"),
      fetcher<ProductMaster[]>("/api/products").catch(() => []),
      fetcher<DashboardStats>("/api/stats").catch(() => null),
    ]);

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
