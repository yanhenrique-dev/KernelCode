export const MESSAGE_IMAGE_EXPORT_EXCLUDE_ATTRIBUTE =
  "data-message-image-export-exclude";

/** Rows whose only job is interaction (copy, notes) stay out of the capture. */
export const MESSAGE_IMAGE_ACTION_SELECTORS = [
  "[data-turn-actions]",
  ".user-message-actions",
] as const;

export const MESSAGE_IMAGE_EXPORT_PADDING_PX = 24;
export const MESSAGE_IMAGE_EXPORT_PIXEL_RATIO = 2;

export function cloneMessageExportSource(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll(`[${MESSAGE_IMAGE_EXPORT_EXCLUDE_ATTRIBUTE}="true"]`)
    .forEach((element) => element.remove());
  for (const selector of MESSAGE_IMAGE_ACTION_SELECTORS) {
    clone.querySelectorAll<HTMLElement>(selector).forEach((row) => {
      row.style.display = "none";
    });
  }
  // A captured turn must measure itself, not inherit lazy virtual rendering.
  clone.style.contentVisibility = "visible";
  clone.style.containIntrinsicSize = "none";
  clone.querySelectorAll<HTMLElement>("*").forEach((element) => {
    element.style.contentVisibility = "visible";
    element.style.containIntrinsicSize = "none";
  });
  return clone;
}

/** The paved surface behind the answer, or the nearest ancestor's own fill. */
export function resolveExportBackground(source: HTMLElement): string {
  const computed = window.getComputedStyle(source);
  if (hasVisibleFill(computed.backgroundColor)) {
    return computed.backgroundColor;
  }
  let anchor: HTMLElement | null = source.parentElement;
  while (anchor) {
    const ancestorFill = window.getComputedStyle(anchor).backgroundColor;
    if (hasVisibleFill(ancestorFill)) return ancestorFill;
    anchor = anchor.parentElement;
  }
  const root = window.getComputedStyle(document.documentElement);
  return (
    root.getPropertyValue("--color-background-base").trim() ||
    root.getPropertyValue("--background").trim() ||
    window.getComputedStyle(document.body).backgroundColor
  );
}

function hasVisibleFill(color: string): boolean {
  return !!color && !color.startsWith("rgba(0, 0, 0, 0)");
}

export type MessageExportPrepared = {
  wrapper: HTMLDivElement;
  background: string;
  cleanup: () => void;
};

export function prepareMessageExport(source: HTMLElement): MessageExportPrepared {
  const background = resolveExportBackground(source);
  const computed = window.getComputedStyle(source);
  const wrapper = document.createElement("div");
  wrapper.setAttribute("data-message-image-export", "true");
  wrapper.style.cssText = [
    `padding: ${MESSAGE_IMAGE_EXPORT_PADDING_PX}px`,
    `background-color: ${background}`,
    "display: inline-block",
  ].join("; ");
  const clone = cloneMessageExportSource(source);
  clone.style.cssText = `${computed.cssText} transform: none; contain: none;`;
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);
  return {
    wrapper,
    background,
    cleanup: () => {
      if (wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
    },
  };
}

export async function exportMessageAsPng(
  source: HTMLElement,
): Promise<{ dataUrl: string; background: string; cleanup: () => void }> {
  const { toPng } = await import("html-to-image");
  const { wrapper, background, cleanup } = prepareMessageExport(source);
  try {
    const dataUrl = await toPng(wrapper, {
      quality: 1,
      pixelRatio: MESSAGE_IMAGE_EXPORT_PIXEL_RATIO,
      backgroundColor: background,
    });
    return { dataUrl, background, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

const DATA_URL_PREFIX = "data:image/png;base64,";

export function splitPngDataUrl(dataUrl: string): string {
  return dataUrl.startsWith(DATA_URL_PREFIX)
    ? dataUrl.slice(DATA_URL_PREFIX.length)
    : dataUrl;
}
