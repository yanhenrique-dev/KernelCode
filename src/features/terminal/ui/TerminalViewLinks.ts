import { WebLinksAddon } from "@xterm/addon-web-links";
import { openUrl } from "../../../platform/tauri/opener";

/**
 * Open an HTTP(S) terminal link in the default browser, ignoring other schemes
 * and opener failures.
 */
export function openTerminalLink(uri: string) {
  if (!/^https?:\/\//i.test(uri)) return;
  void openUrl(uri).catch(() => undefined);
}

/** OSC 8 link activation, guarded by the same HTTP(S)-only rule. */
export function terminalLinkHandler() {
  return {
    activate: (_event: MouseEvent, uri: string) => openTerminalLink(uri),
  };
}

/** Plain-text URL detection (WebLinksAddon) with the same activation guard. */
export function createTerminalWebLinksAddon() {
  return new WebLinksAddon((_event, uri) => openTerminalLink(uri));
}
