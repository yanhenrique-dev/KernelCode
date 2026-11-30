/**
 * The only place the webview opens links or reveals files in the OS. Keeping
 * the plugin import here lets features stay independent of Tauri.
 *
 * On Linux the native `open_url_system` command goes through `gio open` or
 * `xdg-open`, so KDE and GNOME honour their default browser/file handlers.
 * The Tauri plugin stays as a fallback for the web build and tests, where the
 * native bridge is not available.
 */
import {
  openUrl as pluginOpenUrl,
  revealItemInDir,
} from "@tauri-apps/plugin-opener";
import { invoke } from "./invoke";

export async function openUrl(url: string): Promise<void> {
  try {
    await invoke<void>("open_url_system", { url });
  } catch (_error: unknown) {
    await pluginOpenUrl(url);
  }
}

export { revealItemInDir };
