/** Read one CSS duration token in milliseconds; unreadable values become 0. */
function cssDurationMs(style: CSSStyleDeclaration, token: string): number {
  const value = style.getPropertyValue(token).trim();
  const milliseconds = parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
}

/** Read the shared CSS tokens so pointer gestures and CSS use the same timing. */
export function reorderMotion(): { duration: number; easing: string } {
  const style = window.getComputedStyle(document.documentElement);
  return {
    duration: cssDurationMs(style, "--motion-reorder-duration"),
    easing: style.getPropertyValue("--motion-ease-out").trim() || "linear",
  };
}

export function tabCloseDuration(): number {
  const style = window.getComputedStyle(document.documentElement);
  const duration = cssDurationMs(style, "--motion-tab-close-duration");
  return (duration > 0 ? duration : 0) || 180;
}

/**
 * True when the app or the system asks for less motion. The stylesheet turns
 * animations off for html[data-effects="reduced"], so callers that wait for an
 * animationend must finish immediately instead of waiting for an event that
 * will never fire.
 */
export function motionIsReduced(): boolean {
  if (typeof document === "undefined" || typeof window === "undefined")
    return false;
  if (document.documentElement.dataset.effects === "reduced") return true;
  return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
