"use client";

import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Layers,
  ShieldCheck,
} from "lucide-react";

export function AutoCheckBadge({
  status,
  issueCount,
}: {
  status: string;
  issueCount: number;
}) {
  if (status === "AUTO_PASS" || issueCount === 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-600/20">
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
        Pass · 0 issues
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-800 ring-1 ring-inset ring-rose-600/20">
      <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
      {issueCount} {issueCount === 1 ? "issue" : "issues"}
    </span>
  );
}

export function WorkflowBadge({ status }: { status: string }) {
  switch (status) {
    case "READY_TO_PRINT":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-pilgrim px-2.5 py-0.5 text-xs font-semibold text-white">
          <ShieldCheck className="h-3.5 w-3.5" />
          READY TO PRINT
        </span>
      );
    case "CHANGES_REQUESTED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-inset ring-amber-600/25">
          <XCircle className="h-3.5 w-3.5 text-amber-700" />
          Changes Requested
        </span>
      );
    case "SUPERSEDED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600 ring-1 ring-inset ring-zinc-300">
          <Layers className="h-3.5 w-3.5 text-zinc-500" />
          Superseded
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-900 ring-1 ring-inset ring-sky-600/20">
          <Clock className="h-3.5 w-3.5 text-sky-600" />
          In Review
        </span>
      );
  }
}

export function StepDots({
  completedSteps,
  workflowStatus,
}: {
  completedSteps: number;
  workflowStatus: string;
}) {
  return (
    <div className="flex items-center gap-1" title={`${completedSteps}/5 approvals complete`}>
      {[1, 2, 3, 4, 5].map((step) => {
        let color = "bg-zinc-200";
        if (workflowStatus === "READY_TO_PRINT" || step <= completedSteps) {
          color = "bg-pilgrim";
        } else if (workflowStatus === "CHANGES_REQUESTED" && step === 1) {
          color = "bg-amber-500";
        } else if (
          workflowStatus.startsWith("PENDING_") &&
          step === completedSteps + 1
        ) {
          color = "bg-sky-500 ring-2 ring-sky-200";
        }
        return (
          <span
            key={step}
            className={`h-2 w-2 rounded-full transition-colors ${color}`}
          />
        );
      })}
      <span className="ml-1.5 text-[11px] font-medium tabular-nums text-zinc-500">
        {workflowStatus === "READY_TO_PRINT" ? "5/5" : `${completedSteps}/5`}
      </span>
    </div>
  );
}
