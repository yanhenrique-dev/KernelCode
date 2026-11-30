/** The only place the webview talks to the native updater and relaunch APIs. */
export { BundleType, getBundleType, getVersion } from "@tauri-apps/api/app";
export { relaunch } from "@tauri-apps/plugin-process";
export {
  check,
  type DownloadEvent,
  type Update,
} from "@tauri-apps/plugin-updater";
