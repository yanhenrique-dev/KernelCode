const CHAT_SELECTOR = "[data-transcript-column], [data-session-composer]";

export type ChatSlide = { release: () => void };

/**
 * Resizes every chat column across the pane slide instead of letting it snap
 * when the pane's own animation ends. The text reflows as the width moves, so
 * it settles while the panel is still travelling rather than after it stops.
 *
 * Call it once the layout has committed: `parentWidth` is the pane's final
 * width and `panelWidth` the space the panel ends up taking, so the wider end
 * of the slide is the pane plus whatever the panel has yet to claim.
 */
export function slideChatWidths(
  row: HTMLElement,
  options: {
    opening: boolean;
    panelWidth: number;
    duration: number;
    easing: string;
  },
): ChatSlide {
  const animations: Animation[] = [];
  const columns: HTMLElement[] = [];
  for (const chat of row.querySelectorAll<HTMLElement>(CHAT_SELECTOR)) {
    const parent = chat.parentElement;
    if (!parent || parent.clientWidth <= 0) continue;
    const cap = Number.parseFloat(getComputedStyle(chat).maxWidth);
    const limit = Number.isFinite(cap) ? cap : Number.POSITIVE_INFINITY;
    const narrow = Math.min(limit, parent.clientWidth);
    const wide = Math.min(limit, parent.clientWidth + options.panelWidth);
    if (Math.abs(wide - narrow) < 1) continue;
    const [from, to] = options.opening ? [wide, narrow] : [narrow, wide];
    // Painted at `from` first, so the first frame is the wide one and the
    // reflow happens along the slide instead of ahead of it.
    chat.style.width = `${from}px`;
    columns.push(chat);
    animations.push(
      chat.animate([{ width: `${from}px` }, { width: `${to}px` }], {
        duration: options.duration,
        easing: options.easing,
        fill: "forwards",
      }),
    );
  }
  return {
    release: () => {
      for (const animation of animations) animation.cancel();
      for (const chat of columns) chat.style.removeProperty("width");
      animations.length = 0;
      columns.length = 0;
    },
  };
}
