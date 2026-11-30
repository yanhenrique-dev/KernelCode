import {
  defineFlagPref,
  subscribeToStorageKeys,
} from "./prefFactory";
import { readString, writeString } from "./storage";

/** Fired on window whenever any Discord presence preference changes. */
export const DISCORD_PRESENCE_EVENT = "kernelcode:discord-presence-change";

const KEY_ENABLED = "kernelcode.discordPresence";
const KEY_PROJECT = "kernelcode.discordPresenceProject";
const KEY_APPROVAL = "kernelcode.discordPresenceApproval";
const KEY_STYLE = "kernelcode.discordPresenceStyle";

/** Master switch. Off by default: presence is opt-in. */
export const discordPresenceEnabled = defineFlagPref({
  key: KEY_ENABLED,
  default: false,
  event: DISCORD_PRESENCE_EVENT,
});

/** Send the folder name with the activity. Off keeps the generic text. */
export const discordPresenceProject = defineFlagPref({
  key: KEY_PROJECT,
  default: false,
  event: DISCORD_PRESENCE_EVENT,
});

/** Reveal that a card is waiting for the user's decision. */
export const discordPresenceApproval = defineFlagPref({
  key: KEY_APPROVAL,
  default: true,
  event: DISCORD_PRESENCE_EVENT,
});

/**
 * Which line Discord shows. The project name only appears when the project
 * switch is on, so choosing a project style is not enough to leak it.
 */
export type DiscordPresenceStyle = "working" | "project" | "branded";

export const DISCORD_PRESENCE_STYLE_DEFAULT: DiscordPresenceStyle = "working";

/** One validation for both paths: never persist a value a read would discard. */
function normalizeDiscordPresenceStyle(
  value: unknown,
): DiscordPresenceStyle {
  return value === "project" || value === "branded"
    ? value
    : DISCORD_PRESENCE_STYLE_DEFAULT;
}

export function loadDiscordPresenceStyle(): DiscordPresenceStyle {
  return normalizeDiscordPresenceStyle(readString(KEY_STYLE));
}

export function saveDiscordPresenceStyle(style: DiscordPresenceStyle): void {
  writeString(KEY_STYLE, normalizeDiscordPresenceStyle(style));
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(DISCORD_PRESENCE_EVENT));
}

export function subscribeDiscordPresence(onChange: () => void): () => void {
  return subscribeToStorageKeys(
    [KEY_ENABLED, KEY_PROJECT, KEY_APPROVAL, KEY_STYLE],
    DISCORD_PRESENCE_EVENT,
    onChange,
  );
}
