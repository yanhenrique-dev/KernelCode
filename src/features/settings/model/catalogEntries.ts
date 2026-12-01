import {
  CHAT_ENTRIES,
  MCP_ENTRIES,
  MONOS_ENTRIES,
  PROVIDERS_ENTRIES,
} from "./catalogEntriesAgents";
import { APPEARANCE_ENTRIES } from "./catalogEntriesAppearance";
import { GENERAL_ENTRIES } from "./catalogEntriesGeneral";
import {
  ARCHIVE_ENTRIES,
  CONNECTIONS_ENTRIES,
  INBOX_ENTRIES,
  WORKTREES_ENTRIES,
} from "./catalogEntriesWorkspace";
import type { SettingsEntry } from "./catalogTypes";

/**
 * The searchable rows in display order: the remote and worktree rows first,
 * then the page rows in rail order.
 */
export const SETTINGS_INDEX: SettingsEntry[] = [
  ...CONNECTIONS_ENTRIES,
  ...MCP_ENTRIES,
  ...MONOS_ENTRIES,
  ...WORKTREES_ENTRIES,
  ...GENERAL_ENTRIES,
  ...APPEARANCE_ENTRIES,
  ...CHAT_ENTRIES,
  ...PROVIDERS_ENTRIES,
  ...INBOX_ENTRIES,
  ...ARCHIVE_ENTRIES,
];
