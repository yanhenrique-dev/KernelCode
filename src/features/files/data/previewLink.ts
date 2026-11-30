import { openUrl } from "../../../platform/tauri/opener";

/**
 * Open a link the reader clicked in an HTML preview. The URL comes from
 * `previewLinkUrl`, which already rejected anything but http(s); the preview
 * never navigates the app itself.
 */
export function openPreviewLink(url: string): void {
  void openUrl(url).catch(() => undefined);
}
