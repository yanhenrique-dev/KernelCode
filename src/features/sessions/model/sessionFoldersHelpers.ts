import { isHexColor } from "../../../shared/lib/colorUtils";
import { TAB_GROUP_COLORS } from "../../workspace/model/tabGroups";
import type { SessionFolder } from "./sessionFoldersTypes";

export function sanitizeColorIndex(
  colorIndex: number | null,
): number | undefined {
  if (
    colorIndex == null ||
    !Number.isInteger(colorIndex) ||
    colorIndex <= 0 ||
    colorIndex >= TAB_GROUP_COLORS.length
  ) {
    return undefined;
  }
  return colorIndex;
}

export function parseCustomHex(
  color: string | null | undefined,
): string | undefined {
  if (typeof color !== "string" || !isHexColor(color)) return undefined;
  return color.toLowerCase();
}

export function withoutColors(folder: SessionFolder): SessionFolder {
  const { colorIndex: _index, customColor: _custom, ...rest } = folder;
  return rest;
}

/**
 * Deduplicates and drops empty ids. Persistence and folder creation share it
 * so a legacy store and a fresh drop normalize membership the same way.
 */
export function uniqueIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Removes the given sessions from every folder, dropping empty folders. */
export function removeSessions(
  folders: SessionFolder[],
  sessionIds: string[],
): SessionFolder[] {
  const drop = new Set(sessionIds);
  return removeEmpty(
    folders.map((folder) => {
      if (!folder.sessionIds.some((id) => drop.has(id))) return folder;
      return {
        ...folder,
        sessionIds: folder.sessionIds.filter((id) => !drop.has(id)),
      };
    }),
  );
}

export function removeEmpty(folders: SessionFolder[]): SessionFolder[] {
  return folders.filter((folder) => folder.sessionIds.length > 0);
}
