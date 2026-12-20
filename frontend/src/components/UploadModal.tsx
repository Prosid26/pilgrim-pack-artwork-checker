"use client";

import { useState, useRef } from "react";
import { X, UploadCloud, AlertCircle, FileImage } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useActiveUser } from "@/components/UserContext";
import type { ArtworkSummary, ProductMaster } from "@/lib/types";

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
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const canUpload =
    activeUser?.role === "DESIGNER" || activeUser?.role === "DESIGN_LEAD";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!file) {
      setError("Please select an artwork PNG/JPG image file.");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/40 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-zinc-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Upload Pack Artwork
            </h2>
            <p className="text-xs text-zinc-500">
              Runs live Gemini Vision + OpenCV legibility + Rules 1.1–3.3 check
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {!canUpload && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Active user <strong>{activeUser?.name}</strong> (
                {activeUser?.role}) cannot upload artwork. Server guard enforces{" "}
                <code>DESIGNER</code> or <code>DESIGN_LEAD</code> (you can still
                submit to verify HTTP 403 enforcement).
              </span>
            </div>
          )}

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-lg py-2 transition-colors ${
                mode === "new"
                  ? "bg-white text-ink shadow-sm"
                  : "text-zinc-600 hover:text-ink"
              }`}
            >
              New Product Artwork (v1)
            </button>
            <button
              type="button"
              onClick={() => setMode("version")}
              className={`rounded-lg py-2 transition-colors ${
                mode === "version"
                  ? "bg-white text-ink shadow-sm"
                  : "text-zinc-600 hover:text-ink"
              }`}
            >
              New Version (v2+)
            </button>
          </div>

          {mode === "version" && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                Existing Artwork Group
              </label>
              <select
                value={targetArtworkId}
                onChange={(e) => setTargetArtworkId(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-ink focus:border-pilgrim focus:outline-none focus:ring-1 focus:ring-pilgrim"
              >
                <option value="">Select artwork…</option>
                {artworks.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.product_name} (latest: v
                    {a.latest_version_number})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-zinc-500">
                Uploading a new version automatically restarts approvals at Step
                1 (Design Lead).
              </p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700">
              SKU Reference (Optional — auto-detected from pack front)
            </label>
            <select
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-ink focus:border-pilgrim focus:outline-none focus:ring-1 focus:ring-pilgrim"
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

          {/* File drop zone */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700">
              Flat Artwork Image (Front &amp; Back Panels)
            </label>
            <div
              onClick={() => fileInputRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-alabaster px-4 py-6 text-center transition-colors hover:border-pilgrim/50 hover:bg-pilgrim-soft/40"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
              {file ? (
                <div className="flex items-center gap-2 text-sm font-medium text-pilgrim">
                  <FileImage className="h-5 w-5" />
                  <span>{file.name}</span>
                </div>
              ) : (
                <>
                  <UploadCloud className="h-7 w-7 text-zinc-400" />
                  <p className="mt-2 text-xs font-medium text-zinc-700">
                    Click to select a PNG, JPG, or WEBP file
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">
                    Automated check runs synchronously and routes to Step 1
                  </p>
                </>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-700">
              Upload Note (optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Fixed MRP per brand manager review"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-ink placeholder:text-zinc-400 focus:border-pilgrim focus:outline-none focus:ring-1 focus:ring-pilgrim"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-ink hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-pilgrim px-4 py-2 text-xs font-semibold text-white hover:bg-pilgrim-hover disabled:opacity-60"
            >
              {submitting ? "Running 3-Layer Check…" : "Upload & Run Check"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
