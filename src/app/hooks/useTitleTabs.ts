import { useRef, type RefObject } from "react";

import {
  findMono,
  monoLook,
  monoState,
  monoWorksOn,
} from "../../features/monos/model/mono";
import type { Session } from "../../features/sessions/model/session";
import {
  APP_VIEW_LABELS,
  appViewTabId,
  monoTabId,
  type AppView,
} from "../../features/workspace/model/appViewTabs";
import type { WorkspaceTab } from "../../features/workspace/model/layout";
import { useLocale } from "../../shared/lib/locale";
import { isBlankWorkspaceTab, toTitleTab } from "../model/titleTabFacts";
import type { Tab as TitleTab } from "../../features/workspace/model/titleTab";
import { titleTabsEqual } from "../model/titleTabs";
import { orderByIds } from "../../shared/lib/reorder";

type Options = {
  deckProjectTabs: readonly WorkspaceTab[];
  sessions: Session[];
  dirtyFiles: Set<string>;
  unseenFinishedIds: ReadonlySet<string>;
  insetLayout: boolean;
  openAppViews: readonly AppView[];
  notesEnabled: boolean;
  shownMonoTabs: readonly string[];
  sidebarCwd: string;
  titleTabOrder: string[];
  settingsOpen: boolean;
  monoCovers: boolean;
  monoViewTabId?: string;
  activeAppView?: AppView | null;
  tabProjectsRef: RefObject<Map<string, string>>;
};

/**
 * The title strip's tabs: the project's workspace tabs, the inset layout's
 * app views, and the Monos that work on the current project. A lone blank
 * workspace tab stays underneath a view tab instead of appearing beside it.
 */
export function useTitleTabs({
  deckProjectTabs,
  sessions,
  dirtyFiles,
  unseenFinishedIds,
  insetLayout,
  openAppViews,
  notesEnabled,
  shownMonoTabs,
  sidebarCwd,
  titleTabOrder,
  settingsOpen,
  monoCovers,
  monoViewTabId,
  activeAppView,
  tabProjectsRef,
}: Options) {
  const { t } = useLocale();
  const orderedTitleTabs: TitleTab[] = orderByIds(
    [
      ...deckProjectTabs.map((tab) =>
        toTitleTab(tab, sessions, dirtyFiles, unseenFinishedIds),
      ),
      ...(insetLayout
        ? openAppViews
            .filter((view) => view !== "notes" || notesEnabled)
            .map(
              (view): TitleTab => ({
                id: appViewTabId(view),
                appView: view,
                project: "",
                title: APP_VIEW_LABELS[view],
                more: [],
                sessionCount: 0,
                harnesses: [],
                busyHarnesses: [],
                files: [],
              }),
            )
        : []),
      ...shownMonoTabs.flatMap((monoId): TitleTab[] => {
        const mono = findMono(monoId);
        // Like the sidebar's Monos, a Mono's tab shows in the projects it
        // works on; it keeps its place for when the project comes back.
        if (!mono || !monoWorksOn(mono, sidebarCwd)) return [];
        const look = monoLook(mono);
        const session = mono.sessionId
          ? sessions.find((entry) => entry.id === mono.sessionId)
          : undefined;
        return [
          {
            id: monoTabId(monoId),
            mono: {
              mascot: look.mascot,
              color: look.color,
              status: session ? monoState(session, t).status : "idle",
            },
            project: "",
            title: look.name,
            more: [],
            sessionCount: 0,
            harnesses: [],
            busyHarnesses: [],
            files: [],
          },
        ];
      }),
    ],
    insetLayout ? titleTabOrder : [],
  );
  // Like a browser, a Mono or app tab can be the only tab. The project's lone
  // blank session tab stays underneath, out of the strip, until closing the
  // last of them shows it again.
  const shownViewTabId = settingsOpen
    ? undefined
    : monoCovers
      ? monoViewTabId
      : activeAppView
        ? appViewTabId(activeAppView)
        : undefined;
  const placeholderTab =
    insetLayout &&
    shownViewTabId &&
    orderedTitleTabs.some((tab) => tab.id === shownViewTabId) &&
    deckProjectTabs.length === 1 &&
    isBlankWorkspaceTab(deckProjectTabs[0], sessions)
      ? deckProjectTabs[0].id
      : undefined;
  const nextTitleTabs = placeholderTab
    ? orderedTitleTabs.filter((tab) => tab.id !== placeholderTab)
    : orderedTitleTabs;
  tabProjectsRef.current = new Map(
    nextTitleTabs.map((tab) => [tab.id, tab.project]),
  );
  const titleTabsRef = useRef(nextTitleTabs);
  if (!titleTabsEqual(titleTabsRef.current, nextTitleTabs)) {
    titleTabsRef.current = nextTitleTabs;
  }
  return { titleTabs: titleTabsRef.current };
}
