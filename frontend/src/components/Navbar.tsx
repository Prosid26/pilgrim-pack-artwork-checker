"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sun, Moon, ChevronDown } from "lucide-react";
import { useActiveUser } from "@/components/UserContext";
import { useTheme } from "@/components/ThemeContext";
import { ReadingProgressBar } from "@/components/ReadingProgressBar";
import type { AuditVerifyResult } from "@/lib/types";

function getShortRole(role: string): string {
  switch (role) {
    case "DESIGNER":
      return "DESIGN";
    case "DESIGN_LEAD":
      return "01 LEAD";
    case "BRAND_MANAGER":
      return "02 BRAND";
    case "REGULATORY":
      return "03 REG";
    case "QUALITY":
      return "04 QA";
    case "PRINT_VENDOR":
      return "05 PRINT";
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
    <header className="sticky top-0 z-30 border-b border-rule bg-surface/90 backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-3">
          {/* Masthead Wordmark */}
          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-center gap-2 focus:outline-none sm:gap-3"
          >
            <span className="font-serif text-[19px] font-medium leading-none tracking-[-0.02em] text-ink sm:text-[22px]">
              PackGuard
            </span>
            <span
              className="hidden h-3.5 w-px sm:inline-block"
              style={{ backgroundColor: "var(--gold)" }}
            />
            <span className="hidden font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-gold sm:inline">
              Pilgrim Atelier
            </span>
          </Link>

          {/* Right Controls */}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-3">
            {/* Borderless Underline Search (desktop) */}
            {onSearchChange && (
              <div className="relative hidden w-48 lg:block xl:w-56">
                <input
                  ref={searchRef}
                  type="search"
                  value={searchValue ?? ""}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Find SKU or finding…"
                  aria-label="Search artworks"
                  className="h-8 w-full rounded-none border-b border-rule bg-transparent pr-6 text-[13px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none transition-colors"
                />
                <span className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink-faint">
                  /
                </span>
              </div>
            )}

            {/* Understated Audit Log button with crisp 5px square */}
            <button
              type="button"
              onClick={onOpenAuditModal}
              className="inline-flex min-h-[34px] items-center gap-1.5 px-1 text-[11px] font-medium text-ink-secondary transition-colors hover:text-ink whitespace-nowrap sm:min-h-[36px] sm:gap-2 sm:text-[12px]"
              title="Verify tamper-evident SHA-256 audit log"
            >
              <span
                className="h-[5px] w-[5px] shrink-0"
                style={{
                  backgroundColor: isVerified
                    ? "var(--botanical)"
                    : "var(--vermilion)",
                }}
              />
              <span className="hidden md:inline">
                Audit Log · {isVerified ? "Verified" : "Alert"}
              </span>
              <span className="hidden sm:inline md:hidden">Log</span>
            </button>

            <span className="hidden h-4 w-px bg-rule sm:inline-block" />

            {/* Compact Role Switcher */}
            <div ref={roleRef} className="relative">
              <button
                type="button"
                onClick={() => setRoleOpen((o) => !o)}
                aria-haspopup="listbox"
                aria-expanded={roleOpen}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-[2px] border border-rule bg-surface px-2 text-[11px] transition-colors hover:border-ink-muted sm:min-h-[36px] sm:gap-1.5 sm:px-2.5 sm:text-[12px]"
              >
                <span className="max-w-[60px] truncate font-medium text-ink sm:max-w-[120px]">
                  {activeUser?.name.replace(/\s*\(.*?\)\s*/g, "") || "Role"}
                </span>
                <span className="hidden font-mono text-[10px] uppercase tracking-[0.04em] text-ink-muted xl:inline">
                  {activeUser ? getShortRole(activeUser.role) : ""}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              </button>

              {roleOpen && (
                <div
                  role="listbox"
                  className="absolute right-0 z-40 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-[2px] border border-rule bg-surface py-1"
                >
                  <div className="border-b border-rule px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-muted">
                    Reviewer Seat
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
                        className={`flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                          selected
                            ? "bg-mat text-ink"
                            : "text-ink-secondary hover:bg-mat/50 hover:text-ink"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-medium text-ink">
                            {u.name}
                          </div>
                          <div className="truncate font-mono text-[10px] text-ink-muted">
                            {u.step_label}
                          </div>
                        </div>
                        {selected && (
                          <span className="font-mono text-[10px] uppercase text-ink">
                            Active
                          </span>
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
                className="hidden min-h-[36px] items-center px-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted transition-colors hover:text-ink xl:inline-flex"
                title="Reset demo batch to initial state"
              >
                Reset
              </button>
            )}

            {/* Day / Night Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                mounted && theme === "dark"
                  ? "Switch to Day theme"
                  : "Switch to Night theme"
              }
              title="Toggle Archival / Darkroom mode (T)"
              className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[2px] border border-rule bg-surface text-ink-secondary transition-colors hover:border-ink-muted hover:text-ink sm:min-h-[36px] sm:min-w-[36px]"
            >
              {mounted && theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Primary Sharp-Cornered Upload Proof Button w/ Editorial Dual-Text Slide */}
            <button
              type="button"
              onClick={onOpenUploadModal}
              className="btn-editorial inline-flex min-h-[34px] items-center rounded-[2px] bg-action px-2.5 text-[11px] font-medium text-action-fg transition-colors hover:bg-action-hover whitespace-nowrap sm:min-h-[36px] sm:px-3.5 sm:text-[12px]"
            >
              <span className="btn-label-wrap hidden sm:inline-flex">
                <span className="btn-label-primary">Upload Proof</span>
                <span className="btn-label-hover" aria-hidden="true">
                  Upload Proof
                </span>
              </span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Underline Search Row */}
        {onSearchChange && (
          <div className="pb-2.5 lg:hidden">
            <input
              type="search"
              value={searchValue ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Find SKU, product, status, or preflight finding…"
              aria-label="Search artworks"
              className="h-9 w-full rounded-none border-b border-rule bg-transparent px-0.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none"
            />
          </div>
        )}
      </div>
      <ReadingProgressBar />
    </header>
  );
}
