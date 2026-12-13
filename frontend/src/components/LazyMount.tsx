import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Mount heavy children only when they are close to the viewport.
 *
 * The chart and map libraries are the largest scripts on the page. Loading them
 * during first paint costs main-thread time on a phone for content nobody can
 * see yet. The fallback keeps the space reserved, so nothing jumps.
 */
export function LazyMount({
  children,
  fallback,
  rootMargin = "600px 0px",
}: {
  children: ReactNode;
  fallback: ReactNode;
  rootMargin?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [rootMargin]);

  return <div ref={ref}>{near ? children : fallback}</div>;
}
