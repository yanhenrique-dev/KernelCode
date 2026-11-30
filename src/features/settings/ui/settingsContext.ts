import { createContext } from "react";

/**
 * The `data-setting-id` Settings should reveal when it opens: one of the ids in
 * `SETTINGS_INDEX`. Inbox integrations pass their provider id.
 */
export type SettingsAnchor = string;

export const settingDomId = (id: string) => `setting-${id}`;

/** The row or group Settings just jumped to, so it can flash where you landed. */
export const RevealedSetting = createContext<string | null>(null);

/**
 * The id of the row description above the control. The control names itself
 * with its own label; this is how the explanation ("needs a restart") reaches
 * a screen reader.
 */
export const SettingDescription = createContext<string | null>(null);
