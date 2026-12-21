"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api";
import {
  WORKFLOW_STEPS,
  formatDuration,
  formatRoleLabel,
  formatTimestamp,
} from "@/lib/format";
import { useActiveUser } from "@/components/UserContext";
import type { ArtworkVersion } from "@/lib/types";

export function WorkflowTab({
  version,
  onMutated,
}: {
  version: ArtworkVersion;
  onMutated: () => void;
}) {
  const { activeUser } = useActiveUser();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);

  const isReviewable = version.workflow_status.startsWith("PENDING_");
  const isUploader =
    activeUser != null && activeUser.id === version.uploaded_by;
  const requiredStep = WORKFLOW_STEPS.find(
    (s) => s.status === version.workflow_status
  );
  const isMatchingRole =
    activeUser != null &&
    requiredStep != null &&
    activeUser.role === requiredStep.role;
  const canApproveNow = isReviewable && isMatchingRole && !isUploader;

  const lockReason = !isReviewable
    ? version.workflow_status === "READY_TO_PRINT"
      ? "Finalized as READY_TO_PRINT."
      : version.workflow_status === "SUPERSEDED"
      ? "Superseded by a newer READY_TO_PRINT version."
      : "Rejected (CHANGES_REQUESTED). Upload a new version (v2+) to restart at Step 1."
    : isUploader
    ? `Self-approval blocked: ${activeUser?.name} uploaded this version (Rule 4).`
    : !isMatchingRole
    ? `Waiting on ${requiredStep?.label} (${requiredStep?.role}). Acting as ${activeUser?.name} (${activeUser?.role}).`
    : null;

  const handleAction = async (action: "approve" | "reject") => {
    setFeedback(null);
    setBusy(true);
    try {
      await apiRequest(`/api/versions/${version.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment }),
        userId: activeUser?.id,
      });
      setComment("");
      setFeedback({
        type: "success",
        text:
          action === "approve"
            ? "Approval recorded and chained to the immutable audit log."
            : "Rejection recorded with comment. Routed back to Designer.",
      });
      onMutated();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Action failed",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 space-y-3.5">
      {/* Vertical 5-step timeline (Zero decorative icons) */}
      <div className="rounded-xl border border-hairline bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <h3 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            5-Step Approval Timeline
          </h3>
          {version.workflow_status === "READY_TO_PRINT" ? (
            <span className="rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-accent-fg">
              Final · Ready
            </span>
          ) : version.waiting_on_role ? (
            <span
              className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-medium tabular-nums"
              style={{ backgroundColor: "var(--info-soft)", color: "var(--info)" }}
            >
              Wait · {formatRoleLabel(version.waiting_on_role)} ·{" "}
              {formatDuration(version.waiting_seconds)}
            </span>
          ) : null}
        </div>

        <ol className="mt-3.5 space-y-2">
          {WORKFLOW_STEPS.map((step) => {
            const reviewsForStep = (version.reviews || []).filter(
              (r) => r.step_number === step.num
            );
            const latestReview =
              reviewsForStep.length > 0
                ? reviewsForStep[reviewsForStep.length - 1]
                : null;
            const isCurrent = version.workflow_status === step.status;
            const isRejected = latestReview?.decision === "REJECTED";
            const isApproved =
              latestReview?.decision === "APPROVED" &&
              (version.workflow_status === "READY_TO_PRINT" ||
                version.workflow_status === "SUPERSEDED" ||
                version.current_step > step.num ||
                version.workflow_status === "CHANGES_REQUESTED");

            return (
              <li
                key={step.num}
                className="flex gap-3 rounded-xl border p-3 transition-colors"
                style={{
                  borderColor: isCurrent
                    ? "var(--info)"
                    : isRejected
                    ? "var(--warn)"
                    : isApproved
                    ? "var(--pass)"
                    : "var(--border-hairline)",
                  backgroundColor: isCurrent
                    ? "var(--info-soft)"
                    : isRejected
                    ? "var(--warn-soft)"
                    : isApproved
                    ? "var(--pass-soft)"
                    : "var(--bg-subtle)",
                }}
              >
                <div
                  className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold"
                  style={{
                    backgroundColor: isRejected
                      ? "var(--warn)"
                      : isApproved
                      ? "var(--pass)"
                      : isCurrent
                      ? "var(--info)"
                      : "var(--bg-surface)",
                    color:
                      isRejected || isApproved || isCurrent
                        ? "#ffffff"
                        : "var(--text-muted)",
                    border:
                      isRejected || isApproved || isCurrent
                        ? "none"
                        : "1px solid var(--border-hairline)",
                  }}
                >
                  0{step.num}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[13px] font-semibold text-primary">
                        {step.label}
                      </span>
                      <span className="font-mono text-[10px] text-muted">
                        {step.role}
                      </span>
                    </div>
                    {latestReview ? (
                      <span className="rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-secondary">
                        Turnaround: {formatDuration(latestReview.duration_seconds)}
                      </span>
                    ) : isCurrent ? (
                      <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-info">
                        Pending · {formatDuration(version.waiting_seconds)}
                      </span>
                    ) : null}
                  </div>

                  {latestReview ? (
                    <div className="mt-1.5 text-[12px] text-secondary">
                      <span className="font-medium text-primary">
                        {latestReview.reviewer_name}
                      </span>{" "}
                      <span
                        className="font-mono text-[10px] font-semibold uppercase"
                        style={{
                          color:
                            latestReview.decision === "APPROVED"
                              ? "var(--pass)"
                              : "var(--warn)",
                        }}
                      >
                        {latestReview.decision}
                      </span>{" "}
                      <span className="font-mono text-[10px] tabular-nums text-muted">
                        · {formatTimestamp(latestReview.decided_at)}
                      </span>
                      {latestReview.comment && (
                        <p className="mt-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-[12px] italic text-secondary break-words">
                          “{latestReview.comment}”
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-[11px] text-muted">
                      {isCurrent
                        ? "Awaiting reviewer decision."
                        : "Locked until previous gate approves."}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Inline Decision Controls */}
      <div className="rounded-xl border border-hairline bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
            Acting as{" "}
            <span className="text-primary">{activeUser?.name ?? "User"}</span>
          </h4>
          {lockReason && (
            <span className="rounded bg-subtle px-2 py-0.5 font-mono text-[10px] font-medium text-muted">
              RBAC Guarded
            </span>
          )}
        </div>

        {lockReason && (
          <div
            className="mt-2.5 rounded-lg border p-2.5 text-[12px] leading-relaxed text-primary"
            style={{
              backgroundColor: "var(--warn-soft)",
              borderColor: "var(--warn)",
            }}
          >
            {lockReason}
          </div>
        )}

        <div className="mt-3">
          <label
            htmlFor="review-comment"
            className="mb-1 block text-[12px] font-medium text-secondary"
          >
            Review Comment{" "}
            <span className="text-caption">
              (optional to approve, required to reject)
            </span>
          </label>
          <textarea
            id="review-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add decision context or specify required fixes…"
            className="w-full rounded-lg border border-hairline bg-subtle/40 px-3 py-2 text-[13px] text-primary placeholder:text-caption focus:border-accent focus:bg-surface focus:outline-none focus:ring-1 focus:ring-accent/40"
          />
        </div>

        {feedback && (
          <div
            className="mt-2.5 rounded-lg border p-2.5 text-[12px] break-words"
            style={{
              backgroundColor:
                feedback.type === "error"
                  ? "var(--danger-soft)"
                  : "var(--pass-soft)",
              borderColor:
                feedback.type === "error" ? "var(--danger)" : "var(--pass)",
              color:
                feedback.type === "error" ? "var(--danger)" : "var(--pass)",
            }}
          >
            {feedback.text}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className={`min-h-[40px] rounded-full px-4 text-[12px] font-semibold transition-colors disabled:opacity-60 ${
              canApproveNow
                ? "bg-accent text-accent-fg hover:bg-accent-hover"
                : "border border-hairline bg-subtle text-secondary hover:bg-surface hover:text-primary"
            }`}
          >
            {canApproveNow
              ? `Approve Step ${requiredStep?.num}`
              : "Test Guard: Try Approve"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("reject")}
            className="min-h-[40px] rounded-full border px-4 text-[12px] font-semibold transition-colors disabled:opacity-60"
            style={
              canApproveNow
                ? {
                    backgroundColor: "var(--danger-soft)",
                    borderColor: "var(--danger)",
                    color: "var(--danger)",
                  }
                : {
                    backgroundColor: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--text-secondary)",
                  }
            }
          >
            {canApproveNow ? "Reject & Return" : "Test Guard: Try Reject"}
          </button>
        </div>
        <p className="mt-2 text-[10px] text-muted">
          Enforced server-side (HTTP 403 wrong role/self-approval, HTTP 400 empty comment).
        </p>
      </div>
    </div>
  );
}
