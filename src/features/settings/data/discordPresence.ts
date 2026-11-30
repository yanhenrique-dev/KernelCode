import { invoke } from "../../../platform/tauri/invoke";
import { invokeCommand } from "../../../platform/tauri/commands";
import { listen, type UnlistenFn } from "../../../platform/tauri/events";
import { DISCORD_PRESENCE_STATUS_EVENT } from "../../../shared/lib/tauriEvents";

/** What Discord shows. The frontend decides the text; Rust validates it. */
export type DiscordActivity = {
  details: string;
  state?: string;
  /** Start of the turn in Unix milliseconds. */
  startedAt?: number;
};

export type DiscordPresenceUser = {
  id: string;
  username: string;
  globalName?: string;
  avatar?: string;
};

export type DiscordPresenceStatus = {
  enabled: boolean;
  connected: boolean;
  reason?: string;
  user?: DiscordPresenceUser;
};

/** Rust emits the live connection state on this event. */
export { DISCORD_PRESENCE_STATUS_EVENT };

/** `null` clears the activity. */
export function setDiscordActivity(
  activity: DiscordActivity | null,
): Promise<void> {
  return invokeCommand("discord_presence_set", { activity });
}

export function discordPresenceStatus(): Promise<DiscordPresenceStatus> {
  return invoke<DiscordPresenceStatus>("discord_presence_status");
}

/** Push transitions from the Rust worker, without the settings UI touching the bridge. */
export function subscribeDiscordPresenceStatus(
  onStatus: (status: DiscordPresenceStatus) => void,
): Promise<UnlistenFn> {
  return listen<DiscordPresenceStatus>(
    DISCORD_PRESENCE_STATUS_EVENT,
    ({ payload }) => onStatus(payload),
  );
}
