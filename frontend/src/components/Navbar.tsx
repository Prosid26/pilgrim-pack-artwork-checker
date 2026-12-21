"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sun, Moon, ChevronDown } from "lucide-react";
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
      return "01 Lead";
    case "BRAND_MANAGER":
      return "02 Brand";
    case "REGULATORY":
      return "03 Reg";
    case "QUALITY":
      return "04 QA";
    case "PRINT_VENDOR":
      return "05 Print";
    default:
      return role;
  }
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

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (roleRef.current && !roleRef.current.contains(e.target as Node)) {
        setRoleOpen(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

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
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-3">
          {/* Minimal Editorial Wordmark */}
          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-baseline gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded"
          >
            <span className="text-[15px] font-semibold tracking-[-0.03em] text-primary">
              PackGuard
            </span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-muted sm:inline">
              Pilgrim Studio
            </span>
          </Link>

          {/* Minimal Borderless Search (desktop) */}
          {onSearchChange && (
            <div className="relative hidden w-full max-w-xs lg:block">
              <input
                ref={searchRef}
                type="search"
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search SKU, product, defect…"
                aria-label="Search artworks"
                className="h-8 w-full rounded-md bg-subtle/70 px-3 pr-8 text-[13px] text-primary placeholder:text-muted focus:bg-subtle focus:outline-none focus:ring-1 focus:ring-accent/40 transition-colors"
              />
              <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-caption">
                /
              </kbd>
            </div>
          )}

          {/* Right Utility Controls */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Audit Chain Status Dot + Label */}
            <button
              type="button"
              onClick={onOpenAuditModal}
              className="inline-flex min-h-[36px] items-center gap-2 rounded-full border border-hairline bg-surface px-2.5 text-[12px] font-medium transition-colors hover:bg-subtle sm:px-3"
              title="Open SHA-256 audit chain verifier"
            >
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: isVerified ? "var(--pass)" : "var(--danger)",
                }}
              />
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
                className="inline-flex min-h-[36px] items-center gap-2 rounded-full border border-hairline bg-surface px-2 text-[12px] transition-colors hover:bg-subtle sm:px-2.5"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-[9px] font-semibold text-accent">
                  {activeUser ? getInitials(activeUser.name) : "PG"}
                </span>
                <span className="hidden max-w-[100px] truncate font-medium text-primary md:inline">
                  {activeUser?.name.replace(/\s*\(.*?\)\s*/g, "") || "User"}
                </span>
                <span className="hidden font-mono text-[10px] text-muted xl:inline">
                  {activeUser ? getShortRole(activeUser.role) : ""}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
              </button>

              {roleOpen && (
                <div
                  role="listbox"
                  className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-hairline bg-surface p-1.5 shadow-float"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-caption">
                    Active Reviewer Role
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
                        className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          selected
                            ? "bg-accent-soft text-primary"
                            : "text-secondary hover:bg-subtle"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-semibold ${
                            selected
                              ? "bg-accent text-accent-fg"
                              : "bg-subtle text-primary"
                          }`}
                        >
                          {getInitials(u.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium text-primary">
                            {u.name}
                          </div>
                          <div className="truncate font-mono text-[10px] text-muted">
                            {u.step_label}
                          </div>
                        </div>
                        {selected && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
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
                className="hidden min-h-[36px] items-center rounded-md px-2 text-[11px] font-medium text-muted transition-colors hover:bg-subtle hover:text-primary xl:inline-flex"
                title="Reset demo data to initial seeded state"
              >
                Reset
              </button>
            )}

            {/* Day / Night Toggle (Allowed utility icon) */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                mounted && theme === "dark"
                  ? "Switch to Day theme"
                  : "Switch to Night theme"
              }
              title="Toggle Day / Night theme (T)"
              className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-hairline bg-surface text-secondary transition-colors hover:bg-subtle hover:text-primary"
            >
              {mounted && theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Primary Upload Button (Zero icon) */}
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="inline-flex min-h-[36px] items-center rounded-full bg-accent px-3.5 text-[12px] font-semibold text-accent-fg transition-colors hover:bg-accent-hover whitespace-nowrap"
            >
              <span className="hidden sm:inline">Upload Artwork</span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Search Row */}
        {onSearchChange && (
          <div className="pb-2.5 lg:hidden">
            <input
              type="search"
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search SKU, product, status, or defect…"
              aria-label="Search artworks"
              className="h-9 w-full rounded-md bg-subtle/80 px-3 text-[13px] text-primary placeholder:text-muted focus:bg-subtle focus:outline-none focus:ring-1 focus:ring-accent/40"
            />
          </div>
        )}
      </div>
    </header>
  );
}
