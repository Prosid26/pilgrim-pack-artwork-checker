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
      ? "This revision is cleared for press."
      : version.workflow_status === "SUPERSEDED"
      ? "Superseded by a newer revision cleared for press."
      : "Held for revision. Upload a new version to restart the sign-off ledger from Gate 01."
    : isUploader
    ? `Self-approval prohibited: ${activeUser?.name} uploaded this revision (Rule 4).`
    : !isMatchingRole
    ? `Waiting on ${requiredStep?.label} (${requiredStep?.role}). Seated as ${activeUser?.name} (${activeUser?.role}).`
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
            ? "Sign-off recorded in the immutable audit log."
            : "Held for revision with comment. Returned to Design.",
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
    <div className="min-w-0 divide-y divide-rule">
      {/* Header status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
        <span>Sign-Off Ledger · 01–05</span>
        {version.workflow_status === "READY_TO_PRINT" ? (
          <span style={{ color: "var(--botanical)" }}>Cleared for Press</span>
        ) : version.waiting_on_role ? (
          <span style={{ color: "var(--pressblue)" }}>
            Awaiting {formatRoleLabel(version.waiting_on_role)} ·{" "}
            {formatDuration(version.waiting_seconds)}
          </span>
        ) : null}
      </div>

      {/* 5-Step Vertical Ruled Ledger */}
      <ol className="divide-y divide-rule">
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

          const barColor = isRejected
            ? "var(--ochre)"
            : isApproved
            ? "var(--botanical)"
            : isCurrent
            ? "var(--pressblue)"
            : "transparent";

          return (
            <li
              key={step.num}
              className="border-l-2 px-4 py-3.5"
              style={{
                borderLeftColor: barColor,
                backgroundColor: isCurrent
                  ? "var(--pressblue-soft)"
                  : isRejected
                  ? "var(--ochre-soft)"
                  : undefined,
              }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-[10px] text-ink-faint">
                    0{step.num}
                  </span>
                  <span className="text-[13px] font-medium text-ink">
                    {step.label}
                  </span>
                </div>
                {latestReview ? (
                  <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                    {formatDuration(latestReview.duration_seconds)}
                  </span>
                ) : isCurrent ? (
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.06em]"
                    style={{ color: "var(--pressblue)" }}
                  >
                    Pending · {formatDuration(version.waiting_seconds)}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-ink-faint">
                    Locked
                  </span>
                )}
              </div>

              {latestReview ? (
                <div className="mt-1.5 pl-6 text-[12px] text-ink-secondary">
                  <span className="font-medium text-ink">
                    {latestReview.reviewer_name}
                  </span>{" "}
                  <span
                    className="font-mono text-[10px] uppercase tracking-[0.04em]"
                    style={{
                      color:
                        latestReview.decision === "APPROVED"
                          ? "var(--botanical)"
                          : "var(--ochre)",
                    }}
                  >
                    {latestReview.decision === "APPROVED" ? "Signed off" : "Held"}
                  </span>{" "}
                  <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                    · {formatTimestamp(latestReview.decided_at)}
                  </span>
                  {latestReview.comment && (
                    <p className="mt-1.5 border-l border-rule pl-2.5 font-serif text-[13px] italic text-ink-secondary break-words">
                      “{latestReview.comment}”
                    </p>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      {/* Inline Decision Form */}
      <div className="space-y-3 bg-surface px-4 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          <span>Seat · {activeUser?.name ?? "Reviewer"}</span>
          {lockReason && <span>RBAC Enforced</span>}
        </div>

        {lockReason && (
          <div
            className="border-l-2 px-3 py-2 text-[12px] leading-relaxed text-ink-secondary"
            style={{
              borderColor: "var(--ochre)",
              backgroundColor: "var(--ochre-soft)",
            }}
          >
            {lockReason}
          </div>
        )}

        <div>
          <label
            htmlFor="review-comment"
            className="mb-1 block text-[11px] font-medium text-ink-secondary"
          >
            Reviewer Note{" "}
            <span className="text-ink-faint">(required to hold / reject)</span>
          </label>
          <textarea
            id="review-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Record approval context or required revision…"
            className="w-full rounded-[2px] border border-rule bg-canvas px-3 py-2 text-[13px] text-ink placeholder:text-ink-faint focus:border-ink focus:bg-surface focus:outline-none"
          />
        </div>

        {feedback && (
          <div
            className="border-l-2 px-3 py-2 text-[12px] break-words"
            style={{
              borderColor:
                feedback.type === "error"
                  ? "var(--vermilion)"
                  : "var(--botanical)",
              backgroundColor:
                feedback.type === "error"
                  ? "var(--vermilion-soft)"
                  : "var(--botanical-soft)",
              color:
                feedback.type === "error"
                  ? "var(--vermilion)"
                  : "var(--botanical)",
            }}
          >
            {feedback.text}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className={`min-h-[38px] rounded-[2px] px-4 text-[12px] font-medium transition-colors disabled:opacity-60 ${
              canApproveNow
                ? "bg-action text-action-fg hover:bg-action-hover"
                : "border border-rule bg-mat text-ink-secondary hover:border-ink-muted hover:text-ink"
            }`}
          >
            {canApproveNow
              ? `Sign Off Gate 0${requiredStep?.num}`
              : "Test Guard: Try Approve"}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("reject")}
            className="min-h-[38px] rounded-[2px] border px-4 text-[12px] font-medium transition-colors disabled:opacity-60"
            style={
              canApproveNow
                ? {
                    borderColor: "var(--vermilion)",
                    backgroundColor: "var(--vermilion-soft)",
                    color: "var(--vermilion)",
                  }
                : {
                    borderColor: "var(--border-rule)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--ink-secondary)",
                  }
            }
          >
            {canApproveNow ? "Hold for Revision" : "Test Guard: Try Reject"}
          </button>
        </div>

        <p className="font-mono text-[10px] text-ink-faint">
          HTTP 403 wrong role / self-approval · HTTP 400 empty rejection comment
        </p>
      </div>
    </div>
  );
}
