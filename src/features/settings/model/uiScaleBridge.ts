/**
 * The one native call behind `applyUiScale`. `uiScale.ts` has importers across
 * the app shell and settings UI; keeping the webview import here leaves that
 * fan-out outside the bridge boundary.
 */
import { getCurrentWebview } from "../../../platform/tauri/webview";

export function applyWebviewZoom(scale: number): Promise<void> {
  return getCurrentWebview().setZoom(scale);
}
