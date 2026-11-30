import type { WorkspaceMonoChromeState } from "./useWorkspaceMonoChrome";

import { TitleBar } from "../shell/TitleBar";

/** Stable empty tab list for the title bar while a Mono is in full view. */
const NO_TITLE_TABS: [] = [];
import { appViewTabId } from "../../features/workspace/model/appViewTabs";
import { looksLikeProject } from "../../features/projects/model/recents";
import { monoLook } from "../../features/monos/model/mono";
import { monoState } from "../../features/monos/model/mono";

export function useWorkspaceTitleBar(state: WorkspaceMonoChromeState) {
  const {
    activeAppView,
    activeTabId,
    fullscreen,
    insetLayout,
    monoCovers,
    monoOverviewOpen,
    monoOverviewPanel,
    monoViewId,
    monoViewMono,
    monoViewSession,
    monoViewTabId,
    notesEnabled,
    onArchiveTitleTab,
    onCloseAllDisplayedTabs,
    onCloseDisplayedTab,
    onCloseDisplayedTabs,
    onDeleteTitleTab,
    onGoToFile,
    onNewFromTitleBar,
    onNewTerminal,
    onOpenInbox,
    onOpenMonoViewSettings,
    onOpenNotes,
    onOpenSettings,
    onPinFile,
    onPlaceTabOnPane,
    onRailBack,
    onRailForward,
    onReorderDisplayedTabs,
    onSelectProject,
    onSelectTitleTab,
    onToggleMonoOverview,
    onToggleRightPanel,
    onToggleSessionSidebar,
    onToggleSidebar,
    projectRailOpen,
    recents,
    rightPanelChanges,
    rightPanelOpen,
    sessionSidebarOpen,
    setSettingsHeaderHost,
    settingsOpen,
    showRightPanelToggle,
    sidebarCwd,
    t,
    tabVisitNav,
    titleTabs,
  } = state;

  const workspaceTitleBar = (
    <TitleBar
      // A Mono in full view stands apart from the project's tabs, except
      // in the inset layout, where it is one of them.
      tabs={monoCovers && !insetLayout ? NO_TITLE_TABS : titleTabs}
      content={
        insetLayout && settingsOpen ? (
          <div
            ref={setSettingsHeaderHost}
            data-settings-title
            className="flex h-full min-w-0 flex-1"
          />
        ) : undefined
      }
      mono={
        monoCovers && monoViewMono && monoViewSession
          ? {
              look: monoLook(monoViewMono),
              state: monoState(monoViewSession, t),
            }
          : undefined
      }
      // The inset layout keeps these in the Mono's pane, under its tab.
      onToggleMonoOverview={
        monoCovers && !insetLayout ? onToggleMonoOverview : undefined
      }
      monoOverviewOpen={monoOverviewOpen}
      onOpenMonoSettings={
        monoCovers && !insetLayout ? onOpenMonoViewSettings : undefined
      }
      hideWindowControls={
        (monoCovers && monoOverviewOpen && !!monoOverviewPanel) || fullscreen
      }
      activeId={
        monoViewSession
          ? insetLayout
            ? (monoViewTabId ?? "")
            : ""
          : insetLayout && activeAppView
            ? appViewTabId(activeAppView)
            : activeTabId
      }
      cwd={sidebarCwd}
      projectRailOpen={projectRailOpen}
      sessionSidebarOpen={sessionSidebarOpen}
      inset={insetLayout}
      rightPanelOpen={rightPanelOpen}
      onToggleRightPanel={showRightPanelToggle ? onToggleRightPanel : undefined}
      rightPanelDot={(rightPanelChanges?.files ?? 0) > 0}
      rightPanelUnavailable={!!activeAppView}
      canGoBack={!!monoViewId || tabVisitNav.canBack}
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onToggleSidebar={onToggleSidebar}
      onToggleSessionSidebar={onToggleSessionSidebar}
      onSelect={onSelectTitleTab}
      onNewTerminal={onNewTerminal}
      onNewSession={
        !settingsOpen && looksLikeProject(sidebarCwd)
          ? onNewFromTitleBar
          : undefined
      }
      onGoToFile={onGoToFile}
      onOpenSettings={onOpenSettings}
      onOpenInbox={onOpenInbox}
      onOpenNotes={notesEnabled ? onOpenNotes : undefined}
      onClose={onCloseDisplayedTab}
      onCloseMany={onCloseDisplayedTabs}
      onCloseAll={onCloseAllDisplayedTabs}
      onArchiveTab={onArchiveTitleTab}
      onDeleteTab={onDeleteTitleTab}
      onReorder={onReorderDisplayedTabs}
      onPlaceOnPane={onPlaceTabOnPane}
      onPinFile={onPinFile}
      recents={recents}
      onSelectProject={onSelectProject}
    />
  );

  return {
    ...state,
    workspaceTitleBar,
  };
}


export type WorkspaceTitleBarState = ReturnType<typeof useWorkspaceTitleBar>;
