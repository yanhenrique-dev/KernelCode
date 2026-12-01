import { copyText } from "../../../platform/tauri/clipboard";
import {
  basename,
  openPathWithDefaultApp,
  revealPath,
} from "../../../platform/tauri/fs";
import { displayPath } from "../../../shared/lib/paths";
import {
  isChangesTab,
  isFilesystemTab,
  type FilePaneTab,
} from "../model/layout";

/** Filesystem action behind a tab menu item; null when the tab has no path. */
export function surfaceTabAction(
  file: FilePaneTab,
  id: string,
): Promise<void> | null {
  if (!isFilesystemTab(file) || isChangesTab(file)) return null;

  switch (id) {
    case "open-default":
      return openPathWithDefaultApp(file.path);
    case "reveal":
      return revealPath(file.path);
    case "copy-path":
      return copyText(file.path);
    case "copy-relative-path":
      return copyText(displayPath(file.path, file.cwd));
    case "copy-name":
      return copyText(basename(file.path));
    default:
      return null;
  }
}
