import { invokeCommand } from "../../../platform/tauri/commands";
import { convertFileSrc } from "../../../platform/tauri/invoke";
import type { Rgb } from "../../../shared/lib/colorUtils";

/**
 * The few native calls the appearance model needs. Kept apart from
 * `appearance.ts`: that module has dozens of importers, and a single bridge
 * import there makes every one of them a consumer of the bridge.
 */
export function setWindowGlass(
  enabled: boolean,
  background: Rgb,
): Promise<void> {
  return invokeCommand("set_window_glass_enabled", {
    enabled,
    background,
  });
}

export function setWindowBackgroundBlur(enabled: boolean): Promise<boolean> {
  return invokeCommand("set_window_background_blur", { enabled });
}

/** File paths need the asset scheme before the webview can paint them. */
export function chatBackgroundAssetUrl(path: string, revision: number): string {
  return `${convertFileSrc(path)}?v=${revision}`;
}
