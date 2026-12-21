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
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap"
        style={{ backgroundColor: "var(--pass-soft)", color: "var(--pass)" }}
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: "var(--pass)" }}
        />
        {compact ? "Clean" : "0 Defects"}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap"
      style={{ backgroundColor: "var(--danger-soft)", color: "var(--danger)" }}
    >
      <span
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: "var(--danger)" }}
      />
      {issueCount} {issueCount === 1 ? "Defect" : "Defects"}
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
        <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] text-accent-fg whitespace-nowrap">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-fg/80" />
          {labelOverride || "Ready to Print"}
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap"
          style={{ backgroundColor: "var(--warn-soft)", color: "var(--warn)" }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: "var(--warn)" }}
          />
          {labelOverride || "Changes Req"}
        </span>
      );
    case "SUPERSEDED":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.04em] text-muted ring-1 ring-inset ring-hairline whitespace-nowrap">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-caption" />
          {labelOverride || "Superseded"}
        </span>
      );
    default:
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap"
          style={{ backgroundColor: "var(--info-soft)", color: "var(--info)" }}
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: "var(--info)" }}
          />
          {labelOverride || "In Review"}
        </span>
      );
  }
}

export function StepDots({
  completedSteps,
  workflowStatus,
  showCount = true,
  variant = "dots",
}: {
  completedSteps: number;
  workflowStatus: string;
  showCount?: boolean;
  variant?: "dots" | "bars";
}) {
  const doneTotal = workflowStatus === "READY_TO_PRINT" ? 5 : completedSteps;
  return (
    <div
      className="inline-flex items-center gap-2"
      aria-label={`${doneTotal} of 5 approvals complete`}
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

          const bg = isDone
            ? "var(--pass)"
            : isRejected
            ? "var(--warn)"
            : isCurrent
            ? "var(--info)"
            : "var(--border-hairline)";

          const stateText = isDone
            ? "Approved"
            : isRejected
            ? "Changes requested"
            : isCurrent
            ? "Waiting here"
            : "Pending";

          return variant === "bars" ? (
            <span
              key={step.num}
              title={`Step 0${step.num} · ${step.label}: ${stateText}`}
              className="h-[3px] w-4 rounded-full transition-colors"
              style={{ backgroundColor: bg }}
            />
          ) : (
            <span
              key={step.num}
              title={`Step 0${step.num} · ${step.label}: ${stateText}`}
              className={`h-1.5 w-1.5 rounded-full transition-colors ${
                isCurrent ? "ring-2 ring-info/30" : ""
              }`}
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
      {showCount && (
        <span className="font-mono text-[10px] font-medium tabular-nums text-muted">
          {doneTotal}/5
        </span>
      )}
    </div>
  );
}
