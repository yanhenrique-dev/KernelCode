/**
 * The only place the webview reaches the native file and message dialogs.
 * Features keep their existing `ask`/`message`/`open`/`save` call shapes.
 */
export { ask, message, open, save } from "@tauri-apps/plugin-dialog";
