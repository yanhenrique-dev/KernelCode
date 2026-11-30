import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";

type ScrollPillProps<T extends HTMLElement> = {
  targetRef: RefObject<T | null>;
  /** Minimum pill height in CSS pixels. */
  minThumb?: number;
  className?: string;
};

type PillMetrics = {
  visible: boolean;
  top: number;
  height: number;
};

const HIDDEN: PillMetrics = { visible: false, top: 0, height: 0 };

/** Compute the pill geometry independently from DOM observation. */
export function scrollPillMetrics(
  clientHeight: number,
  scrollHeight: number,
  scrollTop: number,
  minThumb: number,
): PillMetrics {
  const maxScroll = scrollHeight - clientHeight;
  if (clientHeight <= 0 || maxScroll <= 0) return HIDDEN;

  const proportional = (clientHeight * clientHeight) / scrollHeight;
  const height = Math.min(clientHeight, Math.max(minThumb, proportional));
  const clampedScroll = Math.min(Math.max(scrollTop, 0), maxScroll);
  const top = (clampedScroll / maxScroll) * (clientHeight - height);
  return { visible: true, top, height };
}

/**
 * A visual scrollbar pill for a hidden native scrollbar.
 *
 * The pill is intentionally non-interactive: wheel, touchpad, keyboard and
 * programmatic scrolling keep working, while the pill reports position and
 * thumb size. It hides when the target does not overflow.
 */
export function ScrollPill<T extends HTMLElement>({
  targetRef,
  minThumb = 24,
  className = "",
}: ScrollPillProps<T>) {
  const [metrics, setMetrics] = useState<PillMetrics>(HIDDEN);
  const measure = useCallback(() => {
    const target = targetRef.current;
    if (!target) {
      setMetrics(HIDDEN);
      return;
    }

    const next = scrollPillMetrics(
      target.clientHeight,
      target.scrollHeight,
      target.scrollTop,
      minThumb,
    );
    setMetrics((previous) =>
      previous.visible === next.visible &&
      Math.abs(previous.top - next.top) < 0.5 &&
      Math.abs(previous.height - next.height) < 0.5
        ? previous
        : next,
    );
  }, [minThumb, targetRef]);

  useLayoutEffect(measure, [measure]);

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;

    const onScroll = () => measure();
    target.addEventListener("scroll", onScroll, { passive: true });
    // The target can receive its metrics after this component mounted (for
    // example a flex child measured on the next frame).
    measure();

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    resizeObserver?.observe(target);

    const mutationObserver =
      typeof MutationObserver === "undefined"
        ? undefined
        : new MutationObserver(measure);
    mutationObserver?.observe(target, { childList: true, subtree: true });

    window.addEventListener("resize", onScroll);
    return () => {
      target.removeEventListener("scroll", onScroll);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener("resize", onScroll);
    };
  }, [measure, targetRef]);

  if (!metrics.visible) return null;

  return (
    <div
      data-scroll-pill
      aria-hidden="true"
      className={`pointer-events-none absolute right-0.5 z-10 w-1 rounded-full bg-content/25 ${className}`}
      style={{ top: metrics.top, height: metrics.height }}
    />
  );
}
