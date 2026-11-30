import { useEffect, useState } from "react";
import type { ImageSize } from "../model/chatBackground/geometry";

const sizeCache = new Map<string, ImageSize>();
const SIZE_CACHE_LIMIT = 32;

/** Natural size of the image behind a URL, cached per URL and revision. */
export function useImageSize(src: string | null): ImageSize | null {
  const [size, setSize] = useState<ImageSize | null>(() =>
    src ? (sizeCache.get(src) ?? null) : null,
  );

  useEffect(() => {
    if (!src) {
      setSize(null);
      return;
    }
    const cached = sizeCache.get(src);
    if (cached) {
      setSize(cached);
      return;
    }
    let cancelled = false;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      const next = {
        width: image.naturalWidth,
        height: image.naturalHeight,
      };
      if (next.width <= 0 || next.height <= 0) return;
      if (sizeCache.size >= SIZE_CACHE_LIMIT) {
        const oldest = sizeCache.keys().next().value;
        if (oldest !== undefined) sizeCache.delete(oldest);
      }
      sizeCache.set(src, next);
      if (!cancelled) setSize(next);
    };
    image.onerror = () => {
      if (!cancelled) setSize(null);
    };
    image.src = src;
    return () => {
      cancelled = true;
      image.onload = null;
      image.onerror = null;
    };
  }, [src]);

  return size;
}

const PANE_FALLBACK = { width: 1600, height: 1000, aspect: 1.6 };

/**
 * Size of the chat pane the preview imitates. The settings view keeps the
 * panes mounted, so measuring one gives the real aspect; without a pane the
 * 16:10 fallback is used.
 */
export function useChatPaneMetrics() {
  const [metrics, setMetrics] = useState(PANE_FALLBACK);

  useEffect(() => {
    const update = () => {
      const panes = document.querySelectorAll<HTMLElement>(
        ".chat-pane-background",
      );
      for (const pane of panes) {
        const rect = pane.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          setMetrics({
            width: rect.width,
            height: rect.height,
            aspect: rect.width / rect.height,
          });
          return;
        }
      }
    };
    update();
    window.addEventListener("resize", update);
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => update());
    document
      .querySelectorAll<HTMLElement>(".chat-pane-background")
      .forEach((pane) => observer?.observe(pane));
    return () => {
      window.removeEventListener("resize", update);
      observer?.disconnect();
    };
  }, []);

  return metrics;
}
