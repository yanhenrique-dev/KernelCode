import { t as translate, type Translate } from "../../shared/lib/locale";
import { APP_VIEW_KEYS } from "../../features/workspace/model/appViewTabs";
import type { Tab } from "../../features/workspace/model/titleTab";

const enTranslate: Translate = (key, vars) => translate("en", key, vars);

function sessionMeta(tab: Tab, tr: Translate): string {
  if (tab.more.length === 1) return tab.more[0];
  if (tab.sessionCount > 1)
    return `${tab.sessionCount} ${tr("shell.sidebar.unit.sessions")}`;
  return "";
}

/** The visible and tooltip text for a title-bar tab. */
export function tabCopy(
  tab: Tab,
  tr: Translate = enTranslate,
): {
  headline: string;
  meta: string;
  tooltip: string;
} {
  if (tab.appView) {
    const headline = tr(APP_VIEW_KEYS[tab.appView]);
    return { headline, meta: "", tooltip: headline };
  }
  if (tab.mono) return { headline: tab.title, meta: "", tooltip: tab.title };
  const project = tab.project.trim() || "~";
  const conversation = tab.title.trim();
  const file = tab.files[0] ?? "";
  const sessions = sessionMeta(tab, tr);
  const untitled = tr("shell.title.new_session");

  let headline: string;
  const metaParts: string[] = [];

  if (tab.multiPane) {
    if (tab.fileFocused && file) {
      headline = file;
      if (conversation) metaParts.push(conversation);
      else if (sessions) metaParts.push(sessions);
    } else if (conversation) {
      headline = conversation;
      if (file) metaParts.push(file);
      else if (sessions) metaParts.push(sessions);
    } else if (file) {
      headline = file;
      if (sessions) metaParts.push(sessions);
    } else {
      headline = untitled;
      if (sessions) metaParts.push(sessions);
    }
  } else {
    headline = conversation || file || untitled;
    if (sessions) metaParts.push(sessions);
  }

  const meta = metaParts.join(" · ");

  const tooltipParts = [project];
  if (conversation) tooltipParts.push(conversation);
  tooltipParts.push(...tab.more);
  if (tab.files.length > 0) tooltipParts.push(tab.files.join(", "));
  if (tab.dirty) tooltipParts.push(tr("menu.tab.unsaved"));

  return { headline, meta, tooltip: tooltipParts.join(" · ") };
}

/** Which tab-strip edges still have overflow to scroll toward. */
export function tabStripOverflow(
  scrollLeft: number,
  clientWidth: number,
  scrollWidth: number,
): { left: boolean; right: boolean } {
  const maxScroll = scrollWidth - clientWidth;
  if (maxScroll <= 1) return { left: false, right: false };
  return {
    left: scrollLeft > 1,
    right: scrollLeft < maxScroll - 1,
  };
}

export function titleTabClosable(tab: Tab, tabCount: number): boolean {
  return tabCount > 1 || !tab.blank;
}

/** Close All has work unless the only tab left is already blank. */
export function titleTabsCanCloseAll(tabs: readonly Tab[]): boolean {
  return tabs.some((tab) => titleTabClosable(tab, tabs.length));
}

export type TitleTabContextAction = "others" | "right" | "left";

/** Tab ids affected by a context-menu action relative to its clicked tab. */
export function titleTabContextCloseIds(
  tabs: readonly Tab[],
  targetId: string,
  action: TitleTabContextAction,
): string[] {
  const targetIndex = tabs.findIndex((tab) => tab.id === targetId);
  if (targetIndex < 0) return [];
  if (action === "left") {
    return tabs.slice(0, targetIndex).map((tab) => tab.id);
  }
  if (action === "right") {
    return tabs.slice(targetIndex + 1).map((tab) => tab.id);
  }
  return tabs.filter((tab) => tab.id !== targetId).map((tab) => tab.id);
}
