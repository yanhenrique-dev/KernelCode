import { copyText } from "../../../platform/tauri/clipboard";
import {
  openPathWithDefaultApp,
  readBinaryFile,
  REMOTE_PATH_PREFIX,
  revealPath,
} from "../../../platform/tauri/fs";

/** The view's single bridge boundary: bytes in, file-manager actions out. */
export { readBinaryFile };

/** A file on a connected machine is opened from that machine, not locally. */
export function isRemoteBinaryPath(path: string): boolean {
  return path.startsWith(REMOTE_PATH_PREFIX);
}

export function openBinaryFileExternally(path: string): void {
  void openPathWithDefaultApp(path).catch(() => {});
}

export function revealBinaryFile(path: string): void {
  void revealPath(path).catch(() => {});
}

export function copyBinaryFilePath(path: string): void {
  void copyText(path).catch(() => {});
}
