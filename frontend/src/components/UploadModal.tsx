"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useActiveUser } from "@/components/UserContext";
import type { ArtworkSummary, ProductMaster } from "@/lib/types";

const SCAN_STAGES = [
  "Uploading flat artwork PNG",
  "Gemini Vision extracting front & back text",
  "OpenCV measuring MRP & Net Qty legibility",
  "Evaluating Rules 1.1–3.3 & hashing audit block",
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
      return;
    }
    setScanStage(0);
    const t1 = window.setTimeout(() => setScanStage(1), 650);
    const t2 = window.setTimeout(() => setScanStage(2), 3400);
    const t3 = window.setTimeout(() => setScanStage(3), 5800);
    return () => {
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
      setError("Please select an existing artwork to attach a new version.");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Upload pack artwork"
    >
      <div className="flex max-h-[90dvh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-float">
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted">
              Live Inspection Pipeline
            </div>
            <h2 className="mt-0.5 text-base font-semibold tracking-[-0.02em] text-primary">
              Upload Pack Artwork
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-primary"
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
              className="rounded-xl border p-3 text-[12px] leading-relaxed text-primary"
              style={{
                backgroundColor: "var(--warn-soft)",
                borderColor: "var(--warn)",
              }}
            >
              Active user <strong>{activeUser?.name}</strong> (
              <code className="font-mono text-[11px]">{activeUser?.role}</code>)
              cannot upload artwork. Server guard enforces{" "}
              <code className="font-mono text-[11px]">DESIGNER</code> or{" "}
              <code className="font-mono text-[11px]">DESIGN_LEAD</code> (HTTP
              403 remains testable).
            </div>
          )}

          <div className="grid grid-cols-2 rounded-xl border border-hairline bg-subtle p-1 text-[12px] font-medium">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`min-h-[38px] rounded-lg px-2 transition-colors ${
                mode === "new"
                  ? "bg-surface text-primary shadow-card"
                  : "text-muted hover:text-primary"
              }`}
            >
              New Product (v1)
            </button>
            <button
              type="button"
              onClick={() => setMode("version")}
              className={`min-h-[38px] rounded-lg px-2 transition-colors ${
                mode === "version"
                  ? "bg-surface text-primary shadow-card"
                  : "text-muted hover:text-primary"
              }`}
            >
              New Version (v2+)
            </button>
          </div>

          {mode === "version" && (
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-secondary">
                Existing Artwork Group
              </label>
              <select
                value={targetArtworkId}
                onChange={(e) => setTargetArtworkId(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-[13px] text-primary focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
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
            <label className="mb-1.5 block text-[12px] font-medium text-secondary">
              SKU Reference (optional — auto-detected)
            </label>
            <select
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-[13px] text-primary focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
            >
              <option value="">Auto-detect from artwork text</option>
              {products.map((p) => (
                <option key={p.product_code} value={p.product_code}>
                  {p.product_code} — {p.product_name} ({p.net_quantity}, Rs {p.mrp_inr})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-secondary">
              Flat Artwork Image (Front &amp; Back Panels)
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
              className={`cursor-pointer overflow-hidden rounded-xl border-2 border-dashed transition-colors ${
                dragging
                  ? "border-accent bg-accent-soft"
                  : "border-hairline bg-subtle/50 hover:border-accent/60 hover:bg-subtle"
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
                  <div className="studio-dot-grid overflow-hidden rounded-lg border border-hairline">
                    <img
                      src={previewUrl}
                      alt={file.name}
                      className="mx-auto max-h-44 w-full object-contain p-2"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                    <span className="truncate font-mono font-medium text-primary">
                      {file.name}
                    </span>
                    <span className="shrink-0 font-medium text-accent">
                      Replace
                    </span>
                  </div>
                </div>
              ) : (
                <div className="px-4 py-8 text-center">
                  <p className="text-[13px] font-medium text-primary">
                    Drop PNG, JPG, or WEBP here — or click to browse
                  </p>
                  <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                    Gemini Vision · OpenCV · Rules 1.1–3.3
                  </p>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-secondary">
              Upload Note (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Fixed MRP per Brand Manager feedback"
              className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-[13px] text-primary placeholder:text-caption focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent/40"
            />
          </div>

          {submitting && (
            <div className="space-y-2 rounded-xl border border-hairline bg-subtle/70 p-3.5">
              {SCAN_STAGES.map((label, idx) => {
                const done = idx < scanStage;
                const active = idx === scanStage;
                return (
                  <div key={label} className="flex items-center gap-2.5 text-[12px]">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        active ? "animate-pulse" : ""
                      }`}
                      style={{
                        backgroundColor: done
                          ? "var(--pass)"
                          : active
                          ? "var(--accent)"
                          : "var(--border-hairline)",
                      }}
                    />
                    <span
                      className={
                        done || active
                          ? "font-medium text-primary"
                          : "text-caption"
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
              className="rounded-xl border p-3 text-[12px] break-words"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[40px] rounded-full border border-hairline bg-surface px-4 text-[12px] font-medium text-primary hover:bg-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[40px] rounded-full bg-accent px-5 text-[12px] font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-60"
            >
              {submitting ? "Scanning…" : "Upload & Run Check"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
