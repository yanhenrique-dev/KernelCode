import { layoutTransitionActive } from "../../../shared/lib/layoutTransition";

/** Distance from the end that still counts as reading the latest turn. */
export const NEAR_BOTTOM_PX = 16;

const PROMPT_RISE_MS = 560;
// Keep in sync with the prompt-turn-reveal animation in index.css.
const PROMPT_REVEAL_MS = 320;
const PROMPT_FADE_MS = 480;
// Where the prompt starts, as a fraction of the viewport height from the top.
const PROMPT_RISE_FROM = 0.3;

/** Fades the prompt in while sliding it from the upper viewport to its row. */
export function riseIntoAnchor(
  scroller: HTMLElement | null,
  blockId: string,
): (() => void) | undefined {
  if (!scroller) return;
  const row = scroller?.querySelector<HTMLElement>(
    `[data-prompt-anchor="${CSS.escape(blockId)}"]`,
  );
  if (!row) {
    // Retained turns attach their portal before mounting its children. Wait
    // for that commit so the prompt keeps its existing entry animation.
    let cancel: (() => void) | undefined;
    const observer = new MutationObserver(() => {
      if (
        !scroller.querySelector(`[data-prompt-anchor="${CSS.escape(blockId)}"]`)
      )
        return;
      observer.disconnect();
      cancel = riseIntoAnchor(scroller, blockId);
    });
    observer.observe(scroller, { subtree: true, childList: true });
    return () => {
      observer.disconnect();
      cancel?.();
    };
  }
  if (typeof row.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const view = scroller.getBoundingClientRect();
  const dy =
    view.top + view.height * PROMPT_RISE_FROM - row.getBoundingClientRect().top;
  if (dy <= 1) return;
  const animation = row.animate(
    [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
    { duration: PROMPT_RISE_MS, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
  // The fade gets its own gentler curve; on the rise's sharp ease-out it
  // would be over before the eye catches it.
  const fade = row.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: PROMPT_FADE_MS,
    easing: "ease-out",
  });
  // The rest of the turn waits until the prompt lands, then fades in.
  const turn = row.closest<HTMLElement>(".transcript-turn");
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  turn?.setAttribute("data-prompt-rise", "rising");
  animation.onfinish = () => {
    turn?.setAttribute("data-prompt-rise", "revealing");
    revealTimer = setTimeout(
      () => turn?.removeAttribute("data-prompt-rise"),
      PROMPT_REVEAL_MS,
    );
  };
  return () => {
    animation.cancel();
    fade.cancel();
    clearTimeout(revealTimer);
    turn?.removeAttribute("data-prompt-rise");
  };
}

export function distanceFromEnd(el: HTMLElement): number {
  return el.scrollHeight - el.scrollTop - el.clientHeight;
}

export function isNearBottom(
  el: HTMLElement,
  threshold = NEAR_BOTTOM_PX,
): boolean {
  return distanceFromEnd(el) <= threshold;
}

export function pinToBottom(el: HTMLElement | null) {
  if (!el) return;
  el.scrollTop = el.scrollHeight;
}

/**
 * The reading offset after the transcript viewport changed height by `delta`
 * (positive: it shrank). The composer sits below the transcript, so when it
 * grows, the window loses its bottom edge and hides the lines the reader
 * could see there. Riding the offset along keeps those lines above the
 * composer edge instead of behind it, and hands them back when it shrinks.
 */
export function reanchorTranscriptOffset(
  offset: number,
  maxScroll: number,
  delta: number,
): number {
  return Math.max(
    0,
    Math.min(Math.max(0, maxScroll), Math.max(0, offset + delta)),
  );
}

/**
 * A sliding pane pins the transcript column, so the observer sync can wait for
 * the one call at the end instead of reflowing the neighbour every frame.
 * `eager` is a lab-only opt-out for comparing against the old behavior.
 */
export function paneSlideDefersResize(el: HTMLElement): boolean {
  if (!el.closest("[data-pane-sliding]")) return false;
  if (!el.closest("[data-pane-slide-pinned]")) return false;
  try {
    return localStorage.getItem("kernelcode.paneSlideResize") !== "eager";
  } catch {
    return true;
  }
}

/**
 * Keep the live turn's min-height in lockstep with the visible transcript.
 * The content's top padding comes off too, so an anchored prompt rests as far
 * below the top fade as the first message does.
 */
export function syncTranscriptViewport(el: HTMLElement | null) {
  if (!el || el.clientHeight <= 0) return;
  const inner = el.querySelector<HTMLElement>("[data-transcript-content]");
  const style = inner ? getComputedStyle(inner) : null;
  const pad = style
    ? (Number.parseFloat(style.paddingBottom) || 0) +
      (Number.parseFloat(style.paddingTop) || 0)
    : 0;
  const next = `${Math.max(0, el.clientHeight - pad)}px`;
  const anchors = inner?.querySelectorAll<HTMLElement>(
    ":scope > .transcript-turn-anchor",
  );
  // Changing the inherited value restyles the whole history. While a pane
  // slides, only the anchored turn follows; the rest catches up once at
  // the end.
  if (layoutTransitionActive()) {
    anchors?.forEach((anchor) =>
      anchor.style.setProperty("--transcript-viewport", next),
    );
    return;
  }
  anchors?.forEach((anchor) =>
    anchor.style.removeProperty("--transcript-viewport"),
  );
  if (el.style.getPropertyValue("--transcript-viewport") === next) return;
  el.style.setProperty("--transcript-viewport", next);
}
