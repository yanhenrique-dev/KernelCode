import type { BackgroundFit } from "./config";

export type BackgroundLayout = {
  fit: BackgroundFit;
  zoom: number;
  focal: { x: number; y: number };
  mirror: boolean;
};

export const BACKGROUND_LAYOUT_DEFAULT: BackgroundLayout = {
  fit: "cover",
  zoom: 1,
  focal: { x: 0.5, y: 0.5 },
  mirror: false,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function backgroundSizeForFit(fit: BackgroundFit): string {
  if (fit === "fill") return "100% 100%";
  if (fit === "tile" || fit === "center") return "auto";
  return fit;
}

export function backgroundRepeatForFit(fit: BackgroundFit): string {
  return fit === "tile" ? "repeat" : "no-repeat";
}

function percent(value: number) {
  const clamped = clamp(Number.isFinite(value) ? value : 0.5, 0, 1);
  return `${Math.round(clamped * 10000) / 100}%`;
}

export function backgroundPosition(
  focal: { x: number; y: number },
  fallback = BACKGROUND_LAYOUT_DEFAULT.focal,
): string {
  return `${percent(focal?.x ?? fallback.x)} ${percent(focal?.y ?? fallback.y)}`;
}

/**
 * CSS variables shared by the chat pane and every preview. The defaults are
 * exactly the pre-Phase-1 values, so cover with a centered focus does not
 * change the pixels of an existing background.
 */
export function chatBackgroundLayoutStyle(
  layout: BackgroundLayout = BACKGROUND_LAYOUT_DEFAULT,
): Record<string, string> {
  const fit = layout.fit ?? BACKGROUND_LAYOUT_DEFAULT.fit;
  const zoom = clamp(
    Number.isFinite(layout.zoom) ? layout.zoom : 1,
    1,
    4,
  );
  const mirror = layout.mirror === true;
  return {
    "--chat-background-size": backgroundSizeForFit(fit),
    "--chat-background-position": backgroundPosition(
      layout.focal ?? BACKGROUND_LAYOUT_DEFAULT.focal,
    ),
    "--chat-background-repeat": backgroundRepeatForFit(fit),
    "--chat-background-zoom": String(zoom),
    "--chat-background-transform": mirror
      ? `scaleX(-1) scale(${zoom})`
      : `scale(${zoom})`,
  };
}
