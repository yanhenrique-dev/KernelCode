import { compareSessionSummaries } from "../data/sessionHistory";
import type { SessionSummary } from "../data/sessionStore";
import { TAB_GROUP_COLORS } from "../../workspace/model/tabGroups";
import { parseCustomHex, sanitizeColorIndex } from "./sessionFoldersHelpers";
import { tr } from "./localeText";
import type { SessionFolder, SessionListEntry } from "./sessionFoldersTypes";

export function folderContaining(
  folders: SessionFolder[],
  sessionId: string,
): SessionFolder | undefined {
  return folders.find((folder) => folder.sessionIds.includes(sessionId));
}

export function uniqueFolderName(
  folders: SessionFolder[],
  base?: string,
): string {
  const baseName = base ?? tr("shell.sidebar.new_folder");
  const names = new Set(folders.map((folder) => folder.name));
  if (!names.has(baseName)) return baseName;
  for (let n = 2; ; n += 1) {
    const candidate = `${baseName} ${n}`;
    if (!names.has(candidate)) return candidate;
  }
}

export function ungroupedSessions(
  sessions: SessionSummary[],
  folders: SessionFolder[],
): SessionSummary[] {
  const grouped = new Set<string>();
  for (const folder of folders) {
    for (const id of folder.sessionIds) grouped.add(id);
  }
  return sessions.filter((session) => !grouped.has(session.id));
}

/** Open tabs that belong to a folder but are not in history yet (blank chats). */
export function mergeFolderSessionSummaries(
  visible: SessionSummary[],
  extras: readonly SessionSummary[],
  folders: SessionFolder[],
): SessionSummary[] {
  if (extras.length === 0 || folders.length === 0) return visible;
  const grouped = new Set<string>();
  for (const folder of folders) {
    for (const id of folder.sessionIds) grouped.add(id);
  }
  const have = new Set(visible.map((session) => session.id));
  const extra = extras.filter(
    (session) => grouped.has(session.id) && !have.has(session.id),
  );
  if (extra.length === 0) return visible;
  return [...visible, ...extra];
}

/**
 * Reminders always lead, followed by folders, pins, and loose sessions.
 * Reminder membership only changes this view, preserving saved folders/pins.
 */
export function buildSessionList(
  visible: SessionSummary[],
  folders: SessionFolder[],
  ungrouped: SessionSummary[],
  pinnedCollapsed = false,
  reminderGroup?: { sessionIds: readonly string[]; collapsed: boolean },
): SessionListEntry[] {
  const byId = new Map(visible.map((session) => [session.id, session]));
  const reminderIds = new Set(reminderGroup?.sessionIds);
  const entries: SessionListEntry[] = [];
  const reminderSessions = [...reminderIds].flatMap((id) => {
    const session = byId.get(id);
    return session ? [session] : [];
  });
  if (reminderSessions.length) {
    entries.push({
      kind: "reminders",
      collapsed: reminderGroup?.collapsed ?? false,
      sessions: reminderSessions,
    });
  }
  for (const folder of folders) {
    const members: SessionSummary[] = [];
    for (const id of folder.sessionIds) {
      const session = byId.get(id);
      if (session && !reminderIds.has(id)) members.push(session);
    }
    if (members.length === 0) continue;
    members.sort(compareSessionSummaries);
    entries.push({ kind: "folder", folder, sessions: members });
  }

  const remaining = ungrouped.filter((session) => !reminderIds.has(session.id));
  const pinned = remaining.filter((session) => session.pinned);
  if (pinned.length > 0) {
    entries.push({
      kind: "pinned",
      collapsed: pinnedCollapsed,
      sessions: pinned,
    });
  }
  for (const session of remaining) {
    if (!session.pinned) entries.push({ kind: "session", session });
  }
  return entries;
}

export function sessionListNavigationIds(
  entries: readonly SessionListEntry[],
  expandCollapsed: boolean,
): string[] {
  const ids: string[] = [];
  for (const entry of entries) {
    if (entry.kind === "session") {
      ids.push(entry.session.id);
      continue;
    }
    if (entry.kind === "pinned" || entry.kind === "reminders") {
      if (!entry.collapsed || expandCollapsed) {
        ids.push(...entry.sessions.map((session) => session.id));
      }
      continue;
    }
    if (entry.kind !== "folder") continue;
    if (entry.folder.collapsed && !expandCollapsed) continue;
    ids.push(...entry.sessions.map((session) => session.id));
  }
  return ids;
}

/** Saturated project palette or custom hex, or undefined for the default wash. */
export function folderAccent(
  colorIndex: number | undefined,
  customColor?: string,
): string | undefined {
  const hex = parseCustomHex(customColor);
  if (hex) return hex;
  const index = sanitizeColorIndex(colorIndex ?? null);
  return index == null ? undefined : TAB_GROUP_COLORS[index];
}

/** Quiet fill so a folder tint never reads as a solid chip. */
export function folderShellFill(
  colorIndex: number | undefined,
  customColor?: string,
): string | undefined {
  const accent = folderAccent(colorIndex, customColor);
  if (!accent) return undefined;
  return `color-mix(in srgb, ${accent} 18%, transparent)`;
}
