"use client";

import { useEffect, useState } from "react";

/**
 * Smooth 550ms ease-out count-up via requestAnimationFrame.
 * Respects `prefers-reduced-motion: reduce`.
 */
export function useCountUp(target: number, durationMs = 550, ready = true): number {
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (!ready) return;
    if (typeof window === "undefined") {
      setValue(target);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || durationMs <= 0) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const startVal = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(startVal + (target - startVal) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs, ready]);

  return value;
}
