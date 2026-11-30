import { useSyncExternalStore } from "react";

/**
 * The one source for the part of the viewport covered by the window chrome.
 * Fullscreen keeps the title bar but drops the menu bar, so overlays that
 * float in viewport coordinates must start below whatever remains. The value
 * is 0 outside fullscreen to keep the windowed layering unchanged.
 */
let inset = 0;
const listeners = new Set<() => void>();

export function topChromeInset(): number {
  return inset;
}

export function subscribeTopChromeInset(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setTopChromeInset(value: number): void {
  const next = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  if (next === inset) return;
  inset = next;
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty(
      "--top-chrome-inset",
      `${next}px`,
    );
  }
  for (const listener of listeners) listener();
}

/** Reads the measured inset and re-renders when the chrome changes. */
export function useTopChromeInset(): number {
  return useSyncExternalStore(
    subscribeTopChromeInset,
    topChromeInset,
    topChromeInset,
  );
}
