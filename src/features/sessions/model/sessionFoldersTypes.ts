import type { SessionSummary } from "../data/sessionStore";

export type SessionFolder = {
  id: string;
  name: string;
  sessionIds: string[];
  collapsed: boolean;
  /** Palette index from `TAB_GROUP_COLORS`. Missing or 0 is the default wash. */
  colorIndex?: number;
  /** Custom hex from the folder color picker. Wins over `colorIndex`. */
  customColor?: string;
};

export type SessionFolderTarget =
  { kind: "existing"; folderId: string } | { kind: "new"; name: string };

export type SessionListDropTarget =
  { kind: "folder"; id: string } | { kind: "session"; id: string };

export type SessionListEntry =
  | {
      kind: "folder";
      folder: SessionFolder;
      sessions: SessionSummary[];
    }
  | {
      kind: "pinned";
      collapsed: boolean;
      sessions: SessionSummary[];
    }
  | {
      kind: "reminders";
      collapsed: boolean;
      sessions: SessionSummary[];
    }
  | { kind: "session"; session: SessionSummary };

/** Raw folder shape read from localStorage before validation. */
export type StoredFolder = {
  id?: unknown;
  name?: unknown;
  sessionIds?: unknown;
  collapsed?: unknown;
  colorIndex?: unknown;
  customColor?: unknown;
};
