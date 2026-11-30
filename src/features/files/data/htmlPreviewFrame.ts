import { invoke } from "../../../platform/tauri/invoke";

export type PreparedHtmlPreview = {
  readonly token: string;
  readonly url: string;
};

/**
 * Registers the editor buffer as a preview page and returns the URL the frame
 * loads. The page's relative assets are later read from the file's own folder.
 */
export function prepareHtmlPreview(
  path: string,
  body: string,
): Promise<PreparedHtmlPreview> {
  return invoke<PreparedHtmlPreview>("file_preview_prepare", { path, body });
}

/** Forgets a preview the pane no longer shows. A failed release is harmless. */
export function releaseHtmlPreview(token: string): void {
  void invoke("file_preview_release", { token }).catch(() => undefined);
}
