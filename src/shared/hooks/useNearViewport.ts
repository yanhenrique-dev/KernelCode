import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * True once the element has come within `rootMargin` of the viewport. The
 * observer disconnects after the first intersection, so long histories only
 * load media that can actually be seen.
 */
export function useNearViewport<T extends Element>(
  rootMargin = "400px",
): { ref: RefObject<T | null>; near: boolean } {
  const ref = useRef<T | null>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, rootMargin]);

  return { ref, near };
}
