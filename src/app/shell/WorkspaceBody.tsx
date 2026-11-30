import { WorkspaceTabStack } from "../ui/WorkspaceTabStack";
import { WorkspaceDock } from "../ui/WorkspaceDock";
import { LinkedWorkItemPanels } from "../overlays/LinkedWorkItemPanels";
import { MenuBar } from "../shell/MenuBar";
import { applyUiScale } from "../../features/settings/model/uiScale";
import { loadUiScale } from "../../features/settings/model/uiScale";
import { saveUiScale } from "../../features/settings/model/uiScale";
import { UI_SCALE_DEFAULT } from "../../features/settings/model/uiScale";
import { zoomInUiScale } from "../../features/settings/model/uiScale";
import { zoomOutUiScale } from "../../features/settings/model/uiScale";
import type { WorkspaceSidebarState } from "./useWorkspaceSidebar";

export function WorkspaceBody({ state }: { state: WorkspaceSidebarState }) {
  const {
    active,
    activeLinkedWorkItemPanel,
    activeTabId,
    automationsViewOpen,
    closeLinkedWorkItemPanel,
    commitDockSize,
    composerFocusToken,
    composerFocused,
    dirtyFiles,
    dockClosingShown,
    dockGridRef,
    fileErrorCounts,
    focusProjectTerminal,
    fullscreen,
    inboxViewOpen,
    linkedWorkItemPanels,
    monoCovers,
    monoOverviewPanel,
    monoSettingsDialog,
    monoTabStack,
    monoViewId,
    notesEnabled,
    notesViewOpen,
    onCloseAllTabs,
    onCloseOtherProjectTerminals,
    onCloseOtherTabs,
    onCloseProjectTerminal,
    onCloseTab,
    onFindInProject,
    onGoToFile,
    onHideProjectTerminal,
    onNew,
    onNewTerminal,
    onOpenInbox,
    onOpenInboxSession,
    onOpenNotes,
    onOpenSearch,
    onProjectTerminalSide,
    onRatio,
    onReorderProjectTerminals,
    onRepairChecks,
    onSelectProjectTerminal,
    onTerminalMetaChange,
    onToggleChanges,
    onToggleProjectTerminal,
    onToggleSessionSidebarShortcut,
    onToggleSidebar,
    paintDockSize,
    paneProps,
    pickProject,
    projectCwd,
    projectTerminalFocused,
    projectTerminals,
    recents,
    repairSessions,
    searchViewOpen,
    sessionPaneProps,
    sessions,
    settingsOpen,
    tabs,
    titleBarInBody,
    toggleFullscreen,
    workspaceTitleBar,
  } = state;

  return (
    <div
    className={
      searchViewOpen ||
      settingsOpen ||
      inboxViewOpen ||
      notesViewOpen ||
      automationsViewOpen
        ? "hidden"
        : "flex min-h-0 min-w-0 flex-1 flex-col"
    }
    aria-hidden={
      searchViewOpen ||
      settingsOpen ||
      inboxViewOpen ||
      notesViewOpen ||
      automationsViewOpen
    }
    inert={
      searchViewOpen ||
      settingsOpen ||
      inboxViewOpen ||
      notesViewOpen ||
      automationsViewOpen ||
      undefined
    }
  >
    {!fullscreen ? (
      <MenuBar
        onNew={onNew}
        onNewTerminal={onNewTerminal}
        onToggleTerminal={onToggleProjectTerminal}
        onGoToFile={onGoToFile}
        onToggleSidebar={onToggleSidebar}
        onToggleSessionSidebar={onToggleSessionSidebarShortcut}
        onShowSourceControl={onToggleChanges}
        onCloseCurrentTab={
          activeTabId ? () => onCloseTab(activeTabId) : undefined
        }
        onCloseOtherTabs={onCloseOtherTabs}
        onCloseAllTabs={onCloseAllTabs}
        onPickProject={pickProject}
        onFindInProject={onFindInProject}
        onSearch={onOpenSearch}
        onOpenInbox={onOpenInbox}
        onOpenNotes={notesEnabled ? onOpenNotes : undefined}
        onZoomIn={() => {
          const next = saveUiScale(zoomInUiScale(loadUiScale()));
          void applyUiScale(next);
        }}
        onZoomOut={() => {
          const next = saveUiScale(zoomOutUiScale(loadUiScale()));
          void applyUiScale(next);
        }}
        onZoomReset={() => {
          saveUiScale(UI_SCALE_DEFAULT);
          void applyUiScale(UI_SCALE_DEFAULT);
        }}
        onToggleFullscreen={toggleFullscreen}
      />
    ) : null}
    <div className="flex min-h-0 min-w-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {titleBarInBody ? workspaceTitleBar : null}

        <main className="relative flex min-h-0 min-w-0 flex-1">
          <div
            ref={dockGridRef}
            className="grid h-full min-h-0 min-w-0 flex-1"
          >
            <WorkspaceDock
              docks={projectTerminals}
              closingShown={dockClosingShown}
              monoCovers={monoCovers}
              projectCwd={projectCwd}
              focused={projectTerminalFocused}
              onFocus={focusProjectTerminal}
              onHide={onHideProjectTerminal}
              onSideChange={onProjectTerminalSide}
              onSizePaint={paintDockSize}
              onSizeCommit={commitDockSize}
              onAddTerminal={onNewTerminal}
              onSelectTerminal={onSelectProjectTerminal}
              onCloseTerminal={onCloseProjectTerminal}
              onCloseOtherTerminals={onCloseOtherProjectTerminals}
              onReorderTerminals={onReorderProjectTerminals}
              onTerminalMetaChange={onTerminalMetaChange}
            />
            <WorkspaceTabStack
              tabs={tabs}
              sessions={sessions}
              activeTabId={activeTabId}
              activeSessionId={active?.id}
              monoCovers={monoCovers}
              inboxViewOpen={inboxViewOpen}
              monoViewId={monoViewId}
              projectTerminalFocused={projectTerminalFocused}
              composerFocused={composerFocused}
              composerFocusToken={composerFocusToken}
              dirtyFiles={dirtyFiles}
              fileErrorCounts={fileErrorCounts}
              sessionProps={sessionPaneProps}
              paneProps={paneProps}
              onPaneRatio={onRatio}
              mono={monoTabStack}
            />
          </div>
          <LinkedWorkItemPanels
            panels={[...linkedWorkItemPanels.values()]}
            activeSessionId={activeLinkedWorkItemPanel?.sessionId}
            hidden={
              searchViewOpen ||
              settingsOpen ||
              inboxViewOpen ||
              notesViewOpen ||
              automationsViewOpen ||
              !!monoViewId
            }
            repairSessions={repairSessions}
            onRepairChecks={onRepairChecks}
            onOpenInboxSession={onOpenInboxSession}
            recents={recents}
            onClosePanel={closeLinkedWorkItemPanel}
          />
        </main>
      </div>
      {monoCovers ? monoOverviewPanel : null}
      {monoSettingsDialog}
    </div>
  </div>
  );
}
