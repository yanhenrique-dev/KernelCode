import { pathKey } from "../../../shared/lib/paths";
import { readJson, writeJson } from "./storage";
import { loadSidebarTabOrder, type SidebarTabId } from "./appearance";

const KEY = "kernelcode.projectSidebarTabs.v1";

type ProjectSidebarTab = Exclude<SidebarTabId, "inbox">;
type StoredTabs = Record<string, ProjectSidebarTab>;

function isProjectSidebarTab(value: unknown): value is ProjectSidebarTab {
  return value === "sessions" || value === "files" || value === "changes";
}

function readAll(): StoredTabs {
  const parsed = readJson<unknown>(KEY, null);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return {};
  const tabs: StoredTabs = {};
  for (const [key, tab] of Object.entries(parsed)) {
    if (isProjectSidebarTab(tab)) tabs[key] = tab;
  }
  return tabs;
}

function writeAll(tabs: StoredTabs): void {
  writeJson(KEY, tabs);
}

export function loadProjectSidebarTab(project: string): ProjectSidebarTab {
  const saved = readAll()[pathKey(project)];
  return saved ?? loadSidebarTabOrder().find(isProjectSidebarTab) ?? "sessions";
}

export function saveProjectSidebarTab(
  project: string,
  tab: SidebarTabId,
): void {
  if (project === "~" || !isProjectSidebarTab(tab)) return;
  writeAll({ ...readAll(), [pathKey(project)]: tab });
}

export function clearProjectSidebarTab(project: string): void {
  const tabs = readAll();
  const key = pathKey(project);
  if (!Object.prototype.hasOwnProperty.call(tabs, key)) return;
  delete tabs[key];
  writeAll(tabs);
}

export function rebaseProjectSidebarTab(from: string, to: string): void {
  const oldKey = pathKey(from);
  const newKey = pathKey(to);
  if (oldKey === newKey) return;
  const tabs = readAll();
  if (!Object.prototype.hasOwnProperty.call(tabs, oldKey)) return;
  tabs[newKey] = tabs[oldKey];
  delete tabs[oldKey];
  writeAll(tabs);
}
