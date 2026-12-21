"use client";

import { useEffect, useRef, useState } from "react";

export interface SlidingTabItem<T extends string> {
  id: T;
  label: string;
  count?: number | null;
}

export function SlidingTabs<T extends string>({
  items,
  activeId,
  onChange,
  className = "",
  compact = false,
}: {
  items: readonly SlidingTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ x: number; w: number; ready: boolean }>({
    x: 0,
    w: 0,
    ready: false,
  });

  useEffect(() => {
    const update = () => {
      const container = containerRef.current;
      const btn = btnRefs.current[activeId];
      if (!container || !btn) return;
      const cRect = container.getBoundingClientRect();
      const bRect = btn.getBoundingClientRect();
      setIndicator({
        x: bRect.left - cRect.left + container.scrollLeft,
        w: bRect.width,
        ready: true,
      });
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [activeId, items]);

  return (
    <div
      ref={containerRef}
      className={`relative flex max-w-full items-center gap-5 overflow-x-auto ${className}`}
    >
      {items.map((item) => {
        const active = activeId === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            type="button"
            onClick={() => onChange(item.id)}
            className={`relative shrink-0 whitespace-nowrap transition-colors ${
              compact ? "py-2.5 text-[12px]" : "pb-2.5 text-[13px]"
            } font-medium ${
              active ? "text-ink" : "text-ink-muted hover:text-ink"
            }`}
          >
            {item.label}
            {item.count != null && (
              <sup className="ml-1 font-mono text-[9px] tabular-nums text-ink-faint">
                {item.count}
              </sup>
            )}
          </button>
        );
      })}

      {/* Gliding 2px Champagne Gold Underline */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 h-[2px]"
        style={{
          backgroundColor: "var(--gold)",
          width: `${indicator.w}px`,
          transform: `translateX(${indicator.x}px)`,
          opacity: indicator.ready ? 1 : 0,
          transition:
            "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), width 260ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
    </div>
  );
}
