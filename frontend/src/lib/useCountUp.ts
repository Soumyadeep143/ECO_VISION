import { useEffect, useRef, useState } from "react";

/**
 * Show a real number, and animate it only when it changes.
 *
 * The first value rendered is always the true value: a screenshot taken
 * immediately after load can never disagree with the API. A number that
 * arrives later (0 -> 4,599 while the dataset index loads) snaps into place
 * rather than counting up, because a half-counted figure is a wrong figure.
 * Only a change between two known values animates, and reduced motion turns
 * even that off.
 */
export function useCountUp(target: number, duration = 650): number {
  const [value, setValue] = useState(target);
  const previous = useRef(target);
  const seen = useRef(false);

  useEffect(() => {
    const from = previous.current;
    previous.current = target;

    if (!seen.current) {
      seen.current = true;
      setValue(target);
      return;
    }
    if (from === target) return;

    const reduced =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || from <= 0 || target <= 0) {
      setValue(target);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else setValue(target);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
