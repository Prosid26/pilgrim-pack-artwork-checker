export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return "—";
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const remSec = seconds % 60;
  if (mins < 60) {
    return remSec > 0 && mins < 10 ? `${mins}m ${remSec}s` : `${mins}m`;
  }
  const hours = Math.floor(mins / 60);
  const remMin = mins % 60;
  if (hours < 24) {
    return remMin > 0 ? `${hours}h ${remMin}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
}

export function formatRoleLabel(role: string | null | undefined): string {
  switch (role) {
    case "DESIGNER":
      return "Designer";
    case "DESIGN_LEAD":
      return "Design Lead";
    case "BRAND_MANAGER":
      return "Brand Manager";
    case "REGULATORY":
      return "Regulatory";
    case "QUALITY":
      return "Quality";
    case "PRINT_VENDOR":
      return "Print Vendor";
    case "SYSTEM":
      return "PackGuard Checker";
    default:
      return role || "—";
  }
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function truncateHash(hash: string | null | undefined): string {
  if (!hash) return "—";
  if (hash.length <= 14) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export const WORKFLOW_STEPS = [
  { num: 1, role: "DESIGN_LEAD", status: "PENDING_DESIGN_LEAD", label: "Design Lead" },
  { num: 2, role: "BRAND_MANAGER", status: "PENDING_BRAND_MANAGER", label: "Brand Manager" },
  { num: 3, role: "REGULATORY", status: "PENDING_REGULATORY", label: "Regulatory" },
  { num: 4, role: "QUALITY", status: "PENDING_QUALITY", label: "Quality" },
  { num: 5, role: "PRINT_VENDOR", status: "PENDING_PRINT_VENDOR", label: "Print Vendor" },
] as const;
