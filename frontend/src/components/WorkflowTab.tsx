"use client";

import { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Lock,
  ShieldCheck,
  AlertCircle,
  Send,
  Clock,
} from "lucide-react";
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
      ? "This version is finalized as READY_TO_PRINT."
      : version.workflow_status === "SUPERSEDED"
      ? "Superseded by a newer READY_TO_PRINT version."
      : "Rejected (CHANGES_REQUESTED). Upload a new version (v2+) to restart at Step 1."
    : isUploader
    ? `Self-approval blocked: ${activeUser?.name} uploaded this version. Rule 4 forbids approving your own upload.`
    : !isMatchingRole
    ? `Waiting on ${requiredStep?.label} (${requiredStep?.role}). Acting user ${activeUser?.name} has role ${activeUser?.role}.`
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
    <div className="space-y-3.5 min-w-0">
      {/* Vertical 5-step timeline */}
      <div className="rounded-xl border border-hairline bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
            5-Step Approval Timeline
          </h3>
          {version.workflow_status === "READY_TO_PRINT" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-semibold text-accent-fg">
              <ShieldCheck className="h-3 w-3" />
              Final · Ready to Print
            </span>
          ) : version.waiting_on_role ? (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium"
              style={{
                backgroundColor: "var(--info-soft)",
                color: "var(--info)",
              }}
            >
              <Clock className="h-3 w-3" />
              Waiting on: {formatRoleLabel(version.waiting_on_role)} ·{" "}
              <span className="tabular-nums">
                {formatDuration(version.waiting_seconds)}
              </span>
            </span>
          ) : null}
        </div>

        <ol className="mt-4 space-y-2.5">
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
                <div className="mt-0.5 shrink-0">
                  {isRejected ? (
                    <XCircle className="h-5 w-5" style={{ color: "var(--warn)" }} />
                  ) : isApproved ? (
                    <CheckCircle2 className="h-5 w-5" style={{ color: "var(--pass)" }} />
                  ) : isCurrent ? (
                    <div
                      className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ backgroundColor: "var(--info)" }}
                    >
                      {step.num}
                    </div>
                  ) : (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full border border-hairline bg-surface font-mono text-[10px] font-semibold text-muted">
                      {step.num}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-primary">
                        {step.num}. {step.label}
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
                    <div className="mt-1.5 text-xs text-secondary">
                      <span className="font-medium text-primary">
                        {latestReview.reviewer_name}
                      </span>{" "}
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            latestReview.decision === "APPROVED"
                              ? "var(--pass)"
                              : "var(--warn)",
                        }}
                      >
                        {latestReview.decision.toLowerCase()}
                      </span>{" "}
                      <span className="font-mono text-[10px] tabular-nums text-muted">
                        · {formatTimestamp(latestReview.decided_at)}
                      </span>
                      {latestReview.comment && (
                        <p className="mt-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-[11px] italic text-secondary break-words">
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
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
            Acting as{" "}
            <span className="text-accent">{activeUser?.name ?? "User"}</span>
          </h4>
          {lockReason && (
            <span className="inline-flex items-center gap-1 rounded bg-subtle px-2 py-0.5 text-[10px] font-medium text-muted">
              <Lock className="h-3 w-3" />
              RBAC Guarded
            </span>
          )}
        </div>

        {lockReason && (
          <div
            className="mt-2.5 flex items-start gap-2 rounded-lg border p-2.5 text-xs"
            style={{
              backgroundColor: "var(--warn-soft)",
              borderColor: "var(--warn)",
              color: "var(--text-primary)",
            }}
          >
            <Lock
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--warn)" }}
            />
            <span className="leading-relaxed">{lockReason}</span>
          </div>
        )}

        <div className="mt-3">
          <label
            htmlFor="review-comment"
            className="mb-1 block text-xs font-medium text-secondary"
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
            className="w-full rounded-lg border border-hairline bg-subtle/40 px-3 py-2 text-xs text-primary placeholder:text-caption focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        {feedback && (
          <div
            className="mt-2.5 flex items-start gap-2 rounded-lg border p-2.5 text-xs"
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
            {feedback.type === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors disabled:opacity-60 ${
              canApproveNow
                ? "bg-accent text-accent-fg hover:bg-accent-hover"
                : "border border-hairline bg-subtle text-secondary hover:bg-surface hover:text-primary"
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            {canApproveNow
              ? `Approve Step ${requiredStep?.num}`
              : "Test Guard: Try Approve"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("reject")}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-4 text-xs font-semibold transition-colors disabled:opacity-60"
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
            <XCircle className="h-3.5 w-3.5" />
            {canApproveNow ? "Reject & Return to Design" : "Test Guard: Try Reject"}
          </button>
        </div>
        <p className="mt-2 text-[10px] text-muted">
          All guards are enforced server-side (HTTP 403 for wrong role/self-approval,
          HTTP 400 for empty rejection comment).
        </p>
      </div>
    </div>
  );
}
