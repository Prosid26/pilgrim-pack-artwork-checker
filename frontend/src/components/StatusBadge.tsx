"use client";

import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Layers,
  ShieldCheck,
} from "lucide-react";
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
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
        style={{
          backgroundColor: "var(--pass-soft)",
          color: "var(--pass)",
        }}
      >
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        {compact ? "Clean" : "Clean · 0"}
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{
        backgroundColor: "var(--danger-soft)",
        color: "var(--danger)",
      }}
    >
      <AlertTriangle className="h-3 w-3 shrink-0" />
      <span className="tabular-nums">
        {issueCount} {issueCount === 1 ? "Error" : "Errors"}
      </span>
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
        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-fg whitespace-nowrap">
          <ShieldCheck className="h-3 w-3 shrink-0" />
          {labelOverride || "Ready to Print"}
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
          style={{
            backgroundColor: "var(--warn-soft)",
            color: "var(--warn)",
          }}
        >
          <XCircle className="h-3 w-3 shrink-0" />
          {labelOverride || "Needs Fix"}
        </span>
      );
    case "SUPERSEDED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted ring-1 ring-inset ring-hairline whitespace-nowrap">
          <Layers className="h-3 w-3 shrink-0" />
          {labelOverride || "Superseded"}
        </span>
      );
    default:
      return (
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
          style={{
            backgroundColor: "var(--info-soft)",
            color: "var(--info)",
          }}
        >
          <Clock className="h-3 w-3 shrink-0" />
          {labelOverride || "In Review"}
        </span>
      );
  }
}

export function StepDots({
  completedSteps,
  workflowStatus,
  showCount = true,
}: {
  completedSteps: number;
  workflowStatus: string;
  showCount?: boolean;
}) {
  return (
    <div
      className="inline-flex items-center gap-1.5"
      aria-label={`${
        workflowStatus === "READY_TO_PRINT" ? 5 : completedSteps
      } of 5 approvals complete`}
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

          return (
            <span
              key={step.num}
              title={`Step ${step.num} · ${step.label}: ${stateText}`}
              className={`h-2 w-2 rounded-full transition-colors ${
                isCurrent ? "ring-2 ring-info/30" : ""
              }`}
              style={{ backgroundColor: bg }}
            />
          );
        })}
      </div>
      {showCount && (
        <span className="font-mono text-[11px] font-medium tabular-nums text-muted">
          {workflowStatus === "READY_TO_PRINT" ? "5/5" : `${completedSteps}/5`}
        </span>
      )}
    </div>
  );
}
