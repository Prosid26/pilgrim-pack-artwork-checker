"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useActiveUser } from "@/components/UserContext";
import type { ArtworkSummary, ProductMaster } from "@/lib/types";

const SCAN_STAGES = [
  "Uploading proof sheet",
  "Reading front and back panels",
  "Measuring MRP and net quantity type height",
  "Checking compliance rules and writing ledger entry",
] as const;

export function UploadModal({
  open,
  onClose,
  artworks,
  products,
  defaultArtworkId,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  artworks: ArtworkSummary[];
  products: ProductMaster[];
  defaultArtworkId?: number | null;
  onUploaded: (result: { artwork_id: number; version_number: number }) => void;
}) {
  const { activeUser } = useActiveUser();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<"new" | "version">(
    defaultArtworkId ? "version" : "new"
  );
  const [targetArtworkId, setTargetArtworkId] = useState<string>(
    defaultArtworkId ? String(defaultArtworkId) : ""
  );
  const [productCode, setProductCode] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scanStage, setScanStage] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(defaultArtworkId ? "version" : "new");
      setTargetArtworkId(defaultArtworkId ? String(defaultArtworkId) : "");
      setError(null);
    }
  }, [open, defaultArtworkId]);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!submitting) {
      setScanStage(0);
      setElapsedMs(0);
      return;
    }
    setScanStage(0);
    setElapsedMs(0);
    const start = performance.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Math.max(0, performance.now() - start));
    }, 100);
    const t1 = window.setTimeout(() => setScanStage(1), 650);
    const t2 = window.setTimeout(() => setScanStage(2), 3400);
    const t3 = window.setTimeout(() => setScanStage(3), 5800);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [submitting]);

  if (!open) return null;

  const canUpload =
    activeUser?.role === "DESIGNER" || activeUser?.role === "DESIGN_LEAD";

  const pickFile = (next: File | null | undefined) => {
    if (!next) return;
    setError(null);
    setFile(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError("Please select an artwork PNG, JPG, or WEBP file.");
      return;
    }
    if (mode === "version" && !targetArtworkId) {
      setError("Please select an existing artwork to attach a revision.");
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    if (mode === "version" && targetArtworkId) {
      fd.append("artwork_id", targetArtworkId);
    }
    if (productCode) {
      fd.append("product_code", productCode);
    }
    if (notes.trim()) {
      fd.append("notes", notes.trim());
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        artwork_id: number;
        version_number: number;
      }>("/api/artworks/upload", {
        method: "POST",
        body: fd,
        userId: activeUser?.id,
      });
      setFile(null);
      setNotes("");
      onUploaded(res);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload proof"
    >
      <div className="modal-enter flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden rounded-[2px] border border-rule bg-surface">
        <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
              Preflight Submission
            </div>
            <h2 className="mt-0.5 font-serif text-[22px] font-medium leading-tight text-ink">
              Upload Proof Sheet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[2px] border border-rule text-ink-muted hover:border-ink-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {!canUpload && (
            <div
              className="border-l-2 px-3 py-2.5 text-[12px] leading-relaxed text-ink-secondary"
              style={{
                borderColor: "var(--ochre)",
                backgroundColor: "var(--ochre-soft)",
              }}
            >
              Seated as <strong className="text-ink">{activeUser?.name}</strong> (
              <span className="font-mono text-[11px]">{activeUser?.role}</span>).
              Server guard restricts uploads to{" "}
              <span className="font-mono text-[11px]">DESIGNER</span> or{" "}
              <span className="font-mono text-[11px]">DESIGN_LEAD</span> (HTTP 403).
            </div>
          )}

          <div className="grid grid-cols-2 border border-rule bg-mat p-0.5 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`min-h-[36px] rounded-[1px] px-2 transition-colors ${
                mode === "new"
                  ? "bg-surface text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              New Artwork (v1)
            </button>
            <button
              type="button"
              onClick={() => setMode("version")}
              className={`min-h-[36px] rounded-[1px] px-2 transition-colors ${
                mode === "version"
                  ? "bg-surface text-ink"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              New Revision (v2+)
            </button>
          </div>

          {mode === "version" && (
            <div>
              <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                Existing Artwork
              </label>
              <select
                value={targetArtworkId}
                onChange={(e) => setTargetArtworkId(e.target.value)}
                className="min-h-[40px] w-full rounded-[2px] border border-rule bg-canvas px-3 text-[13px] text-ink focus:border-ink focus:bg-surface focus:outline-none"
              >
                <option value="">Select artwork…</option>
                {artworks.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.product_name} (latest v{a.latest_version_number})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              SKU Catalog Reference (Optional)
            </label>
            <select
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              className="min-h-[40px] w-full rounded-[2px] border border-rule bg-canvas px-3 text-[13px] text-ink focus:border-ink focus:bg-surface focus:outline-none"
            >
              <option value="">Auto-detect from artwork copy</option>
              {products.map((p) => (
                <option key={p.product_code} value={p.product_code}>
                  {p.product_code} — {p.product_name} ({p.net_quantity}, Rs {p.mrp_inr})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              Flat Proof Artwork (PNG, JPG, WEBP)
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                pickFile(e.dataTransfer.files?.[0]);
              }}
              className={`cursor-pointer overflow-hidden rounded-[2px] border border-dashed transition-colors ${
                dragging
                  ? "border-ink bg-mat"
                  : "border-rule bg-canvas hover:border-ink-muted"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => pickFile(e.target.files?.[0])}
              />
              {previewUrl && file ? (
                <div className="p-3">
                  <div className="border border-rule bg-mat p-2">
                    <img
                      src={previewUrl}
                      alt={file.name}
                      className="mx-auto max-h-40 w-full object-contain"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-mono text-ink">
                      {file.name}
                    </span>
                    <span className="shrink-0 underline underline-offset-2 text-ink-muted">
                      Replace
                    </span>
                  </div>
                </div>
              ) : (
                <div className="px-4 py-8 text-center">
                  <p className="text-[13px] font-medium text-ink">
                    Drop flat proof image here, or click to select
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">
                    Front + Back Panels · Runs Preflight Automatically
                  </p>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
              Revision Note (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Updated MRP to Rs 449.00 per catalog"
              className="min-h-[40px] w-full rounded-[2px] border border-rule bg-canvas px-3 text-[13px] text-ink placeholder:text-ink-faint focus:border-ink focus:bg-surface focus:outline-none"
            />
          </div>

          {submitting && (
            <div className="space-y-2 border border-rule bg-mat/40 p-3">
              <div className="flex items-center justify-between border-b border-rule pb-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-muted">
                <span>Live Preflight Pipeline</span>
                <span className="tabular-nums text-ink">
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
              </div>
              {SCAN_STAGES.map((label, idx) => {
                const done = idx < scanStage;
                const active = idx === scanStage;
                return (
                  <div key={label} className="flex items-center gap-2.5 text-[12px]">
                    <span
                      className="h-[6px] w-[6px] shrink-0"
                      style={{
                        backgroundColor: done
                          ? "var(--botanical)"
                          : active
                          ? "var(--ink-primary)"
                          : "var(--border-rule)",
                      }}
                    />
                    <span
                      className={
                        done || active ? "text-ink" : "text-ink-faint"
                      }
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div
              className="border-l-2 px-3 py-2 text-[12px] break-words"
              style={{
                borderColor: "var(--vermilion)",
                backgroundColor: "var(--vermilion-soft)",
                color: "var(--vermilion)",
              }}
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-rule pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[38px] rounded-[2px] border border-rule bg-surface px-4 text-[12px] font-medium text-ink hover:border-ink-muted disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[38px] rounded-[2px] bg-action px-5 text-[12px] font-medium text-action-fg hover:bg-action-hover disabled:opacity-60"
            >
              {submitting ? "Running Preflight…" : "Submit Proof"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
