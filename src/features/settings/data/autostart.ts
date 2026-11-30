import { invoke } from "../../../platform/tauri/invoke";

export type AutostartStatus = {
  enabled: boolean;
  minimized: boolean;
};

/** Whether this build starts with the desktop session, and how. */
export function loadAutostart(): Promise<AutostartStatus> {
  return invoke<AutostartStatus>("autostart_status");
}

/** Writes or removes the XDG autostart entry for this executable. */
export function saveAutostart(
  enabled: boolean,
  minimized: boolean,
): Promise<void> {
  return invoke<void>("autostart_set", { enabled, minimized });
}
