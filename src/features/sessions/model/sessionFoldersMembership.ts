import { orderByIds } from "../../../shared/lib/reorder";
import {
  parseCustomHex,
  removeEmpty,
  removeSessions,
  sanitizeColorIndex,
  uniqueIds,
  withoutColors,
} from "./sessionFoldersHelpers";
import { folderContaining, uniqueFolderName } from "./sessionFoldersList";
import type {
  SessionFolder,
  SessionFolderTarget,
  SessionListDropTarget,
} from "./sessionFoldersTypes";

export function createFolderWithSessions(
  folders: SessionFolder[],
  sessionIds: string[],
  name?: string,
): { folders: SessionFolder[]; id: string } {
  const ids = uniqueIds(sessionIds);
  if (ids.length === 0) return { folders, id: "" };
  const next = removeSessions(folders, ids);
  const id = crypto.randomUUID();
  const folder: SessionFolder = {
    id,
    name: name ?? uniqueFolderName(next),
    sessionIds: ids,
    collapsed: false,
  };
  return { folders: [folder, ...next], id };
}

export function addSessionToFolder(
  folders: SessionFolder[],
  folderId: string,
  sessionId: string,
): SessionFolder[] {
  if (!sessionId || !folders.some((folder) => folder.id === folderId)) {
    return folders;
  }
  const current = folderContaining(folders, sessionId);
  if (current?.id === folderId) return folders;
  return removeEmpty(
    folders.map((folder) => {
      if (folder.id === folderId) {
        return { ...folder, sessionIds: [...folder.sessionIds, sessionId] };
      }
      if (!folder.sessionIds.includes(sessionId)) return folder;
      return {
        ...folder,
        sessionIds: folder.sessionIds.filter((id) => id !== sessionId),
      };
    }),
  );
}

export function placeSessionInFolder(
  folders: SessionFolder[],
  sessionId: string,
  target: SessionFolderTarget,
): SessionFolder[] {
  if (target.kind === "existing") {
    return setFolderCollapsed(
      addSessionToFolder(folders, target.folderId, sessionId),
      target.folderId,
      false,
    );
  }
  const name = target.name.trim();
  if (!name) return folders;
  return createFolderWithSessions(folders, [sessionId], name).folders;
}

export function removeSessionFromFolder(
  folders: SessionFolder[],
  sessionId: string,
): SessionFolder[] {
  if (!folderContaining(folders, sessionId)) return folders;
  return removeEmpty(
    folders.map((folder) =>
      folder.sessionIds.includes(sessionId)
        ? {
            ...folder,
            sessionIds: folder.sessionIds.filter((id) => id !== sessionId),
          }
        : folder,
    ),
  );
}

export function dissolveFolder(
  folders: SessionFolder[],
  folderId: string,
): SessionFolder[] {
  if (!folders.some((folder) => folder.id === folderId)) return folders;
  return folders.filter((folder) => folder.id !== folderId);
}

export function renameFolder(
  folders: SessionFolder[],
  folderId: string,
  name: string,
): SessionFolder[] {
  const trimmed = name.trim();
  if (!trimmed) return folders;
  const folder = folders.find((entry) => entry.id === folderId);
  if (!folder || folder.name === trimmed) return folders;
  return folders.map((entry) =>
    entry.id === folderId ? { ...entry, name: trimmed } : entry,
  );
}

export function setFolderCollapsed(
  folders: SessionFolder[],
  folderId: string,
  collapsed: boolean,
): SessionFolder[] {
  const folder = folders.find((entry) => entry.id === folderId);
  if (!folder || folder.collapsed === collapsed) return folders;
  return folders.map((entry) =>
    entry.id === folderId ? { ...entry, collapsed } : entry,
  );
}

export function setFolderColor(
  folders: SessionFolder[],
  folderId: string,
  colorIndex: number | null,
): SessionFolder[] {
  const folder = folders.find((entry) => entry.id === folderId);
  const nextIndex = sanitizeColorIndex(colorIndex);
  if (
    !folder ||
    (folder.colorIndex === nextIndex && folder.customColor == null)
  ) {
    return folders;
  }
  return folders.map((entry) => {
    if (entry.id !== folderId) return entry;
    const next = withoutColors(entry);
    return nextIndex == null ? next : { ...next, colorIndex: nextIndex };
  });
}

export function setFolderCustomColor(
  folders: SessionFolder[],
  folderId: string,
  color: string | null,
): SessionFolder[] {
  const folder = folders.find((entry) => entry.id === folderId);
  if (!folder) return folders;
  if (color == null) {
    if (folder.customColor == null) return folders;
    return folders.map((entry) =>
      entry.id === folderId ? withoutColors(entry) : entry,
    );
  }
  const hex = parseCustomHex(color);
  if (hex == null) return folders;
  if (folder.customColor === hex && folder.colorIndex == null) return folders;
  return folders.map((entry) =>
    entry.id === folderId
      ? { ...withoutColors(entry), customColor: hex }
      : entry,
  );
}

/** Reorder only the named folders; anything else keeps its slot. */
export function reorderSessionFolders(
  folders: SessionFolder[],
  ids: string[],
): SessionFolder[] {
  const idSet = new Set(ids);
  const moving = folders.filter((folder) => idSet.has(folder.id));
  const ordered = orderByIds(moving, ids);
  if (
    ordered.length !== moving.length ||
    ordered.every((folder, index) => folder.id === moving[index]?.id)
  ) {
    return folders;
  }
  let next = 0;
  return folders.map((folder) =>
    idSet.has(folder.id) ? (ordered[next++] ?? folder) : folder,
  );
}

/**
 * Dropping on a folder (or a session already in one) joins that folder.
 * Dropping on an ungrouped session opens a new folder around both.
 */
export function applySessionListDrop(
  folders: SessionFolder[],
  draggedId: string,
  target: SessionListDropTarget,
): { folders: SessionFolder[]; createdId?: string } {
  if (!draggedId) return { folders };
  if (target.kind === "session" && target.id === draggedId) {
    return { folders };
  }
  if (target.kind === "folder") {
    const next = addSessionToFolder(folders, target.id, draggedId);
    return { folders: setFolderCollapsed(next, target.id, false) };
  }
  const dest = folderContaining(folders, target.id);
  if (dest) {
    if (folderContaining(folders, draggedId)?.id === dest.id) {
      return { folders };
    }
    const next = addSessionToFolder(folders, dest.id, draggedId);
    return { folders: setFolderCollapsed(next, dest.id, false) };
  }
  const { folders: next, id } = createFolderWithSessions(folders, [
    draggedId,
    target.id,
  ]);
  return id ? { folders: next, createdId: id } : { folders };
}

export function pruneSessionFolders(
  folders: SessionFolder[],
  knownIds: ReadonlySet<string>,
): SessionFolder[] {
  let changed = false;
  const next: SessionFolder[] = [];
  for (const folder of folders) {
    const sessionIds = folder.sessionIds.filter((id) => knownIds.has(id));
    if (sessionIds.length === 0) {
      changed = true;
      continue;
    }
    if (sessionIds.length !== folder.sessionIds.length) {
      changed = true;
      next.push({ ...folder, sessionIds });
    } else {
      next.push(folder);
    }
  }
  return changed ? next : folders;
}
