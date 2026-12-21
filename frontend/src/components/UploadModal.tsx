"use client";

import { useEffect, useRef, useState } from "react";
import {
  X,
  UploadCloud,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useActiveUser } from "@/components/UserContext";
import type { ArtworkSummary, ProductMaster } from "@/lib/types";

const SCAN_STAGES = [
  { label: "Uploading flat artwork PNG", icon: UploadCloud },
  { label: "Gemini Vision extracting front & back text", icon: Sparkles },
  { label: "OpenCV measuring MRP & Net Qty legibility", icon: ScanLine },
  { label: "Evaluating Rules 1.1–3.3 & hashing audit block", icon: ShieldCheck },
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
      <div className="flex w-[calc(100vw-2rem)] max-w-lg max-h-[90dvh] flex-col overflow-hidden rounded-2xl border border-hairline bg-surface shadow-float">
        <div className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-primary">
              Upload Pack Artwork
            </h2>
            <p className="text-xs text-muted">
              Runs Gemini Vision + OpenCV legibility + Rules 1.1–3.3 live
            </p>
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
              className="flex items-start gap-2.5 rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: "var(--warn-soft)",
                borderColor: "var(--warn)",
                color: "var(--text-primary)",
              }}
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--warn)" }}
              />
              <span className="leading-relaxed">
                Active user <strong>{activeUser?.name}</strong> (
                <code className="font-mono text-[11px]">{activeUser?.role}</code>
                ) cannot upload artwork. Server guard enforces{" "}
                <code className="font-mono text-[11px]">DESIGNER</code> or{" "}
                <code className="font-mono text-[11px]">DESIGN_LEAD</code> (HTTP
                403 remains testable).
              </span>
            </div>
          )}

          {/* Mode Segmented Control */}
          <div className="grid grid-cols-2 rounded-xl border border-hairline bg-subtle p-1 text-xs font-medium">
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
              <label className="mb-1.5 block text-xs font-medium text-secondary">
                Existing Artwork Group
              </label>
              <select
                value={targetArtworkId}
                onChange={(e) => setTargetArtworkId(e.target.value)}
                className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-xs text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
              >
                <option value="">Select artwork…</option>
                {artworks.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.product_name} (latest v{a.latest_version_number})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-muted">
                Uploading a new version automatically restarts approvals at Step 1.
              </p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-secondary">
              SKU Reference (optional — auto-detected from artwork)
            </label>
            <select
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-xs text-primary focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            >
              <option value="">Auto-detect from artwork text</option>
              {products.map((p) => (
                <option key={p.product_code} value={p.product_code}>
                  {p.product_code} — {p.product_name} ({p.net_quantity}, Rs{" "}
                  {p.mrp_inr})
                </option>
              ))}
            </select>
          </div>

          {/* Drag & Drop + Preview */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-secondary">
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
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono font-medium text-primary">
                      {file.name}
                    </span>
                    <span className="shrink-0 text-[11px] font-medium text-accent">
                      Change file
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-4 py-7 text-center">
                  <UploadCloud className="h-7 w-7 text-muted" />
                  <p className="mt-2 text-xs font-medium text-primary">
                    Drop a PNG, JPG, or WEBP here, or click to browse
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Runs live 3-layer compliance scan &amp; routes to Step 1
                  </p>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-secondary">
              Upload Note (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Fixed MRP per Brand Manager feedback"
              className="min-h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-xs text-primary placeholder:text-caption focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>

          {/* Multi-stage scanning indicator */}
          {submitting && (
            <div className="space-y-2 rounded-xl border border-hairline bg-subtle/70 p-3.5">
              {SCAN_STAGES.map((stage, idx) => {
                const Icon = stage.icon;
                const done = idx < scanStage;
                const active = idx === scanStage;
                return (
                  <div key={stage.label} className="flex items-center gap-2.5 text-xs">
                    {done ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        style={{ color: "var(--pass)" }}
                      />
                    ) : active ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" />
                    ) : (
                      <Icon className="h-4 w-4 shrink-0 text-caption" />
                    )}
                    <span
                      className={
                        done || active
                          ? "font-medium text-primary"
                          : "text-caption"
                      }
                    >
                      {stage.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div
              className="flex items-start gap-2 rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: "var(--danger-soft)",
                borderColor: "var(--danger)",
                color: "var(--danger)",
              }}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-hairline pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[40px] rounded-lg border border-hairline bg-surface px-4 text-xs font-medium text-primary hover:bg-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-semibold text-accent-fg hover:bg-accent-hover disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Scanning…
                </>
              ) : (
                "Upload & Run Check"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
