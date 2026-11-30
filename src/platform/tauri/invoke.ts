/**
 * The only place the webview imports the Tauri core API. Features and app
 * models use this bridge instead of reaching for `@tauri-apps/api/core`.
 */
export { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
