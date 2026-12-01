const MATCH_HIGHLIGHT = "kernelcode-file-preview-search-match";
const CURRENT_HIGHLIGHT = "kernelcode-file-preview-search-current";
const HIGHLIGHT_STYLE_ID = "kernelcode-file-preview-search-styles";

let highlightOwner: symbol | null = null;

export function paintHighlights(
  owner: symbol,
  ranges: Range[],
  current: number,
) {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;
  ensureHighlightStyles(ranges[0]?.startContainer.ownerDocument);
  const registry = CSS.highlights;
  if (highlightOwner !== owner) {
    registry.delete(MATCH_HIGHLIGHT);
    registry.delete(CURRENT_HIGHLIGHT);
  }
  highlightOwner = owner;
  registry.set(MATCH_HIGHLIGHT, new Highlight(...ranges));
  registry.delete(CURRENT_HIGHLIGHT);
  if (current >= 0 && ranges[current]) {
    registry.set(CURRENT_HIGHLIGHT, new Highlight(ranges[current]));
  }
}

export function clearHighlights(owner: symbol) {
  if (highlightOwner !== owner) return;
  if (typeof CSS !== "undefined" && "highlights" in CSS) {
    CSS.highlights.delete(MATCH_HIGHLIGHT);
    CSS.highlights.delete(CURRENT_HIGHLIGHT);
  }
  highlightOwner = null;
}

function ensureHighlightStyles(document: Document | null | undefined) {
  if (!document || document.getElementById(HIGHLIGHT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = HIGHLIGHT_STYLE_ID;
  style.textContent = `
    ::highlight(${MATCH_HIGHLIGHT}) {
      background-color: rgba(226, 192, 141, 0.46);
      background-color: color-mix(in srgb, #e2c08d 46%, transparent);
    }
    ::highlight(${CURRENT_HIGHLIGHT}) {
      background-color: rgba(69, 155, 247, 0.62);
      background-color: color-mix(in srgb, var(--color-accent) 62%, transparent);
    }
  `;
  document.head.append(style);
}

export function revealRange(range: Range, root: HTMLElement | null) {
  if (!root) return;
  const rangeWithRect = range as Range & {
    getBoundingClientRect?: () => DOMRect;
  };
  const scroller = root.querySelector<HTMLElement>(".markdown-preview") ?? root;
  const rangeRect = rangeWithRect.getBoundingClientRect?.();
  if (rangeRect) {
    const scrollerRect = scroller.getBoundingClientRect();
    if (
      rangeRect.top >= scrollerRect.top &&
      rangeRect.bottom <= scrollerRect.bottom
    ) {
      return;
    }
    scroller.scrollTo({
      top:
        scroller.scrollTop +
        rangeRect.top -
        scrollerRect.top -
        scroller.clientHeight / 2,
    });
    return;
  }
  range.startContainer.parentElement?.scrollIntoView({ block: "center" });
}
