"use client";

import { WORKFLOW_STEPS } from "@/lib/format";

export function AutoCheckBadge({
  status,
  issueCount,
  compact = false,
}: {
  status: string;
  issueCount: number;
  compact?: boolean;
}) {
  if (status === "AUTO_PASS" || issueCount === 0) {
    return (
      <span
        className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums whitespace-nowrap"
        style={{ color: "var(--botanical)" }}
      >
        <span
          className="h-[5px] w-[5px] shrink-0"
          style={{ backgroundColor: "var(--botanical)" }}
        />
        {compact ? "Clean" : "0 preflight flags"}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium tabular-nums whitespace-nowrap"
      style={{ color: "var(--vermilion)" }}
    >
      <span
        className="h-[5px] w-[5px] shrink-0"
        style={{ backgroundColor: "var(--vermilion)" }}
      />
      {issueCount} {issueCount === 1 ? "defect" : "defects"}
    </span>
  );
}

export function WorkflowBadge({
  status,
  labelOverride,
}: {
  status: string;
  labelOverride?: string;
}) {
  switch (status) {
    case "READY_TO_PRINT":
      return (
        <span
          className="inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap"
          style={{
            backgroundColor: "var(--botanical-soft)",
            borderColor: "var(--botanical)",
            color: "var(--botanical)",
          }}
        >
          {labelOverride || "Cleared for Press"}
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span
          className="inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap"
          style={{
            backgroundColor: "var(--ochre-soft)",
            borderColor: "var(--ochre)",
            color: "var(--ochre)",
          }}
        >
          {labelOverride || "Held for Revision"}
        </span>
      );
    case "SUPERSEDED":
      return (
        <span className="inline-flex items-center rounded-[2px] border border-rule bg-mat px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-ink-muted whitespace-nowrap">
          {labelOverride || "Superseded"}
        </span>
      );
    default:
      return (
        <span
          className="inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.06em] whitespace-nowrap"
          style={{
            backgroundColor: "var(--pressblue-soft)",
            borderColor: "var(--pressblue)",
            color: "var(--pressblue)",
          }}
        >
          {labelOverride || "In Sign-Off"}
        </span>
      );
  }
}

export function SignOffRuler({
  completedSteps,
  workflowStatus,
  showCount = false,
}: {
  completedSteps: number;
  workflowStatus: string;
  showCount?: boolean;
}) {
  const doneTotal = workflowStatus === "READY_TO_PRINT" ? 5 : completedSteps;
  return (
    <div
      className="inline-flex items-center gap-2"
      aria-label={`${doneTotal} of 5 sign-offs complete`}
    >
      <div className="flex items-center gap-1">
        {WORKFLOW_STEPS.map((step) => {
          const isDone =
            workflowStatus === "READY_TO_PRINT" || step.num <= completedSteps;
          const isCurrent =
            workflowStatus.startsWith("PENDING_") &&
            step.num === completedSteps + 1;
          const isRejected =
            workflowStatus === "CHANGES_REQUESTED" && step.num === 1;

          const color = isDone
            ? "var(--botanical)"
            : isRejected
            ? "var(--ochre)"
            : isCurrent
            ? "var(--pressblue)"
            : "var(--border-rule)";

          const stateText = isDone
            ? "Signed off"
            : isRejected
            ? "Held for revision"
            : isCurrent
            ? "Awaiting sign-off"
            : "Pending";

          return (
            <span
              key={step.num}
              title={`0${step.num} ${step.label}: ${stateText}`}
              className="w-3.5 rounded-[1px]"
              style={{
                backgroundColor: color,
                height: isCurrent ? "4px" : "3px",
              }}
            />
          );
        })}
      </div>
      {showCount && (
        <span className="font-mono text-[10px] tabular-nums text-ink-muted">
          {doneTotal}/5
        </span>
      )}
    </div>
  );
}
