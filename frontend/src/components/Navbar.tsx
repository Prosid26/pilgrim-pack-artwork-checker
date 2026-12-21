"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Sun,
  Moon,
  Upload,
  Search,
  ChevronDown,
  Check,
  ShieldAlert,
  RotateCcw,
} from "lucide-react";
import { useActiveUser } from "@/components/UserContext";
import { useTheme } from "@/components/ThemeContext";
import type { AuditVerifyResult } from "@/lib/types";

function getInitials(name: string): string {
  const clean = name.replace(/\(.*?\)/g, "").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShortRole(role: string): string {
  switch (role) {
    case "DESIGNER":
      return "Designer";
    case "DESIGN_LEAD":
      return "Step 1 · Lead";
    case "BRAND_MANAGER":
      return "Step 2 · Brand";
    case "REGULATORY":
      return "Step 3 · Reg";
    case "QUALITY":
      return "Step 4 · QA";
    case "PRINT_VENDOR":
      return "Step 5 · Print";
    default:
      return role;
  }
}

export function PackGuardLogo() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="28" height="28" rx="8" fill="var(--accent)" />
      <path
        d="M14 6.2L20.4 9.5V14.7C20.4 18.2 17.6 21.1 14 22.1C10.4 21.1 7.6 18.2 7.6 14.7V9.5L14 6.2Z"
        stroke="var(--accent-fg)"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="M11.2 14.1L13.1 16L16.9 12.1"
        stroke="var(--accent-fg)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Navbar({
  auditStatus,
  searchValue,
  onSearchChange,
  onOpenAuditModal,
  onOpenUploadModal,
  onResetDemo,
}: {
  auditStatus?: AuditVerifyResult | null;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  onOpenAuditModal: () => void;
  onOpenUploadModal: () => void;
  onResetDemo?: () => void;
}) {
  const { users, activeUser, setActiveUserId } = useActiveUser();
  const { theme, mounted, toggleTheme } = useTheme();
  const [roleOpen, setRoleOpen] = useState(false);
  const roleRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const isVerified = auditStatus?.valid ?? true;

  // Close role dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (roleRef.current && !roleRef.current.contains(e.target as Node)) {
        setRoleOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  // Keyboard shortcut `/` to focus search (ignoring editable targets)
  useEffect(() => {
    if (!onSearchChange) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key !== "/") return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.tagName === "SELECT" ||
          t.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSearchChange]);

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-surface/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-3 sm:px-5 lg:px-6">
        <div className="flex min-h-[56px] items-center justify-between gap-2 py-2">
          {/* Brand lockup */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <PackGuardLogo />
              <div className="flex min-w-0 items-baseline gap-1.5">
                <span className="text-[15px] font-bold tracking-tight text-primary">
                  PackGuard
                </span>
                <span className="hidden text-caption sm:inline">×</span>
                <span className="hidden truncate text-xs font-medium text-muted sm:inline">
                  Pilgrim
                </span>
              </div>
            </Link>
          </div>

          {/* Center Search (desktop) */}
          {onSearchChange && (
            <div className="relative hidden w-full max-w-sm lg:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                ref={searchRef}
                type="search"
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search SKU, product, status, error…"
                aria-label="Search artworks"
                className="h-9 w-full rounded-lg border border-hairline bg-subtle/70 pl-8 pr-9 text-xs text-primary placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15 transition-colors"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-caption">
                /
              </kbd>
            </div>
          )}

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Audit Chain Pill */}
            <button
              type="button"
              onClick={onOpenAuditModal}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 text-xs font-medium transition-colors hover:bg-subtle sm:px-3"
              title="Open SHA-256 tamper-evident audit chain verifier"
            >
              {isVerified ? (
                <span className="relative flex h-2 w-2 shrink-0">
                  <span
                    className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
                    style={{ backgroundColor: "var(--pass)" }}
                  />
                  <span
                    className="relative inline-flex h-2 w-2 rounded-full"
                    style={{ backgroundColor: "var(--pass)" }}
                  />
                </span>
              ) : (
                <ShieldAlert
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--danger)" }}
                />
              )}
              <span
                className="hidden sm:inline"
                style={{ color: isVerified ? "var(--pass)" : "var(--danger)" }}
              >
                {isVerified ? "Chain Verified" : "Chain Alert"}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-muted">
                {auditStatus?.total_entries ?? "—"}
              </span>
            </button>

            {/* Role Switcher */}
            <div ref={roleRef} className="relative">
              <button
                type="button"
                onClick={() => setRoleOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={roleOpen}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-hairline bg-surface px-2 text-xs transition-colors hover:bg-subtle sm:px-2.5"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[10px] font-bold text-accent">
                  {activeUser ? getInitials(activeUser.name) : "PG"}
                </span>
                <span className="hidden max-w-[120px] truncate font-medium text-primary md:inline">
                  {activeUser?.name.replace(/\s*\(.*?\)\s*/g, "") || "User"}
                </span>
                <span className="hidden rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-secondary xl:inline">
                  {activeUser ? getShortRole(activeUser.role) : ""}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted" />
              </button>

              {roleOpen && (
                <div
                  role="listbox"
                  className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-hairline bg-surface p-1.5 shadow-float"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-caption">
                    Switch Active Reviewer Role
                  </div>
                  {users.map((u) => {
                    const selected = activeUser?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setActiveUserId(u.id);
                          setRoleOpen(false);
                        }}
                        className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          selected
                            ? "bg-accent-soft text-primary"
                            : "text-secondary hover:bg-subtle"
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            selected
                              ? "bg-accent text-accent-fg"
                              : "bg-subtle text-primary"
                          }`}
                        >
                          {getInitials(u.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-primary">
                            {u.name}
                          </div>
                          <div className="truncate font-mono text-[10px] text-muted">
                            {u.step_label}
                          </div>
                        </div>
                        {selected && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {onResetDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                aria-label="Reset demo data"
                title="Reset demo data to initial seeded state"
                className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-hairline bg-surface text-muted transition-colors hover:bg-subtle hover:text-primary sm:inline-flex"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Day / Night Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                mounted && theme === "dark"
                  ? "Switch to Day theme"
                  : "Switch to Night theme"
              }
              title="Toggle Day / Night theme (shortcut: T)"
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-hairline bg-surface text-secondary transition-colors hover:bg-subtle hover:text-primary"
            >
              {mounted && theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {/* Primary Upload CTA */}
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-fg transition-colors hover:bg-accent-hover sm:px-3.5"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Upload Artwork</span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Search Row */}
        {onSearchChange && (
          <div className="pb-2.5 lg:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search SKU, product, status, or error type…"
                aria-label="Search artworks"
                className="h-10 w-full rounded-lg border border-hairline bg-subtle/70 pl-9 pr-3 text-xs text-primary placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
