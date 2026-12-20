"use client";

import { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  ShieldCheck,
  AlertCircle,
  Send,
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
      ? "This version is already finalized as READY_TO_PRINT."
      : version.workflow_status === "SUPERSEDED"
      ? "This version has been superseded by a newer READY_TO_PRINT version."
      : "This version was rejected (CHANGES_REQUESTED). Upload a new version (v2+) to restart approvals at Step 1."
    : isUploader
    ? `Self-approval blocked: ${activeUser?.name} uploaded this version. Rule 4 prohibits approving your own upload.`
    : !isMatchingRole
    ? `Waiting on ${requiredStep?.label} (${requiredStep?.role}). Active user ${activeUser?.name} has role ${activeUser?.role}.`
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
            ? "Approval recorded and appended to tamper-evident audit chain."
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
    <div className="space-y-4">
      {/* 5-step Sequential Stepper */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-100">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-600">
            Sequential Approval Chain (Rule 4)
          </h3>
          {version.workflow_status === "READY_TO_PRINT" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-pilgrim px-2.5 py-0.5 text-[11px] font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5" />
              Final · Ready to Print
            </span>
          ) : version.waiting_on_role ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-900">
              <Clock className="h-3.5 w-3.5 text-sky-600" />
              Waiting on: {formatRoleLabel(version.waiting_on_role)} ·{" "}
              {formatDuration(version.waiting_seconds)}
            </span>
          ) : null}
        </div>

        <ol className="mt-4 space-y-3">
          {WORKFLOW_STEPS.map((step) => {
            const reviewsForStep = (version.reviews || []).filter(
              (r) => r.step_number === step.num
            );
            const latestReview =
              reviewsForStep.length > 0
                ? reviewsForStep[reviewsForStep.length - 1]
                : null;
            const isCurrent = version.workflow_status === step.status;
            const isApproved =
              latestReview?.decision === "APPROVED" &&
              (version.workflow_status === "READY_TO_PRINT" ||
                version.workflow_status === "SUPERSEDED" ||
                version.current_step > step.num ||
                version.workflow_status === "CHANGES_REQUESTED");
            const isRejected = latestReview?.decision === "REJECTED";

            return (
              <li
                key={step.num}
                className={`flex gap-3 rounded-xl border p-3 transition-colors ${
                  isCurrent
                    ? "border-sky-300 bg-sky-50/50"
                    : isRejected
                    ? "border-amber-300 bg-amber-50/50"
                    : isApproved
                    ? "border-emerald-200/80 bg-emerald-50/30"
                    : "border-zinc-100 bg-alabaster/60"
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {isRejected ? (
                    <XCircle className="h-5 w-5 text-amber-600" />
                  ) : isApproved ? (
                    <CheckCircle2 className="h-5 w-5 text-pilgrim" />
                  ) : isCurrent ? (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white ring-4 ring-sky-100">
                      {step.num}
                    </div>
                  ) : (
                    <div className="flex h-5 w-5 items-center justify-center rounded-full border border-zinc-300 bg-white text-[11px] font-semibold text-zinc-500">
                      {step.num}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink">
                        {step.num}. {step.label}
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        {step.role}
                      </span>
                    </div>
                    {latestReview ? (
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium tabular-nums text-zinc-700 ring-1 ring-inset ring-zinc-200">
                        Turnaround: {formatDuration(latestReview.duration_seconds)}
                      </span>
                    ) : isCurrent ? (
                      <span className="rounded bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-900">
                        Pending · {formatDuration(version.waiting_seconds)}
                      </span>
                    ) : null}
                  </div>

                  {latestReview ? (
                    <div className="mt-1.5 text-xs text-zinc-700">
                      <span className="font-medium">
                        {latestReview.reviewer_name}
                      </span>{" "}
                      <span
                        className={
                          latestReview.decision === "APPROVED"
                            ? "font-semibold text-emerald-700"
                            : "font-semibold text-amber-800"
                        }
                      >
                        {latestReview.decision.toLowerCase()}
                      </span>{" "}
                      <span className="text-zinc-500">
                        · {formatTimestamp(latestReview.decided_at)}
                      </span>
                      {latestReview.comment && (
                        <p className="mt-1 rounded-lg bg-white px-2.5 py-1.5 text-xs italic text-zinc-700 border border-zinc-100">
                          “{latestReview.comment}”
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {isCurrent
                        ? "Awaiting human review decision."
                        : "Locked until previous step approves."}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Action Panel */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-700">
            Reviewer Action · Acting as{" "}
            <span className="text-pilgrim">
              {activeUser?.name ?? "Select User"}
            </span>
          </h4>
          {lockReason && (
            <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
              <Lock className="h-3 w-3" />
              Server-Guarded
            </span>
          )}
        </div>

        {lockReason && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{lockReason}</span>
          </div>
        )}

        <div className="mt-3">
          <label
            htmlFor="review-comment"
            className="mb-1 block text-xs font-medium text-zinc-700"
          >
            Review Comment{" "}
            <span className="text-zinc-400">
              (optional to approve, required to reject)
            </span>
          </label>
          <textarea
            id="review-comment"
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Add context for your decision or specify required fixes…"
            className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-ink placeholder:text-zinc-400 focus:border-pilgrim focus:outline-none focus:ring-1 focus:ring-pilgrim"
          />
        </div>

        {feedback && (
          <div
            className={`mt-3 flex items-start gap-2 rounded-lg border p-3 text-xs ${
              feedback.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {feedback.type === "error" ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
              canApproveNow
                ? "bg-pilgrim text-white hover:bg-pilgrim-hover"
                : "border border-zinc-300 bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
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
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
              canApproveNow
                ? "border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100"
                : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
            }`}
          >
            <XCircle className="h-3.5 w-3.5" />
            {canApproveNow ? "Reject & Return to Design" : "Test Guard: Try Reject"}
          </button>
        </div>
        <p className="mt-2 text-[11px] text-zinc-500">
          All workflow permissions are enforced server-side in FastAPI (returning
          HTTP 403 for wrong role/self-approval and HTTP 400 for empty rejection
          comments).
        </p>
      </div>
    </div>
  );
}
