import { projectKey } from "../../../shared/lib/paths";
import { clearProjectLogo } from "./projectLogos";
import { clearProjectChatBackground } from "./chatBackground";
import {
  clearProjectChatBackgroundSetting,
  rebaseProjectChatBackgroundSetting,
} from "./projectChatBackground";
import { normalizeProjectPath } from "./recents";
import { deleteSession, listSessionsByProject } from "../../sessions/data/sessionStore";
import {
  clearTabGroupSettings,
  rebaseProjectTabGroupSettings,
} from "../../workspace/model/tabGroups";
import {
  rebaseProjectGroupAssignment,
  removeProjectGroupAssignment,
} from "./projectGroups";
import { rebaseSessionFolderSettings } from "../../sessions/model/sessionFolders";
import { clearProjectProviders, rebaseProjectProviders } from "../../sessions/model/projectProviders";
import {
  clearProjectSidebarTab,
  rebaseProjectSidebarTab,
} from "../../settings/model/projectSidebarTab";

/** Saved chats filed under this project, so the confirm prompt can count them. */
export async function projectSessionCount(path: string): Promise<number> {
  const sessions = await listSessionsByProject(path).catch(() => []);
  return sessions.length;
}

/** Steps that could not be completed; empty when the project left no traces. */
export type ProjectRemovalFailure = "chats" | "logo" | "background";

/**
 * Everything we persist for a project: saved chats plus its rail appearance.
 * A step that fails is reported instead of hidden, and the copied appearance
 * is kept while the chats it belongs to still exist, so a later retry can
 * finish the removal instead of losing the only pointer to those files.
 */
export async function removeProjectData(
  path: string,
): Promise<ProjectRemovalFailure[]> {
  const normalized = normalizeProjectPath(path);
  const key = projectKey(normalized);
  const failures: ProjectRemovalFailure[] = [];
  let chatsRemoved = true;
  try {
    const sessions = await listSessionsByProject(normalized);
    for (const session of sessions) {
      try {
        await deleteSession(session.id);
      } catch {
        chatsRemoved = false;
      }
    }
  } catch {
    chatsRemoved = false;
  }
  if (chatsRemoved) {
    try {
      await clearProjectLogo(key);
    } catch {
      failures.push("logo");
    }
    try {
      await clearProjectChatBackground(key);
    } catch {
      failures.push("background");
    }
    clearProjectChatBackgroundSetting(key);
  } else {
    failures.push("chats");
  }
  clearTabGroupSettings(key);
  removeProjectGroupAssignment(normalized);
  clearProjectProviders(key);
  clearProjectSidebarTab(normalized);
  return failures;
}

/** Move local project settings after the filesystem resolver finds a rename. */
export function rebaseProjectData(from: string, to: string): void {
  const oldKey = projectKey(normalizeProjectPath(from));
  const newKey = projectKey(normalizeProjectPath(to));
  rebaseProjectTabGroupSettings(from, to);
  rebaseProjectGroupAssignment(from, to);
  rebaseProjectChatBackgroundSetting(oldKey, newKey);
  rebaseSessionFolderSettings(from, to);
  rebaseProjectProviders(oldKey, newKey);
  rebaseProjectSidebarTab(from, to);
}
