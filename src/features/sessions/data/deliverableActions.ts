import { copyText } from "../../../platform/tauri/clipboard";
import { openPathWithDefaultApp, revealPath } from "../../../platform/tauri/fs";

/**
 * What a deliverable card does with the file it shows. The actions live here,
 * not in the card, so the transcript UI stays off the bridge; a failure to
 * open a path is the user's desktop saying no, and the card has nothing to
 * add to it.
 */
export function openDeliverable(path: string): void {
  void openPathWithDefaultApp(path).catch(() => undefined);
}

export function revealDeliverable(path: string): void {
  void revealPath(path).catch(() => undefined);
}

export function copyDeliverablePath(path: string): void {
  void copyText(path).catch(() => undefined);
}
