import type { WorkspaceTitleBarState } from "./useWorkspaceTitleBar";

import { Sidebar } from "../shell/Sidebar";
import { UsageFooter } from "../../features/sessions/ui/UsageFooter";
import { selectedChangeKind } from "../model/titleTabFacts";
import { selectedChangePath } from "../model/titleTabFacts";
import { selectedCommitSha } from "../model/titleTabFacts";
import { pickTextHarness } from "../../integrations/harness";
import { isLocalProject } from "../../features/projects/model/recents";

export function useWorkspaceSidebar(state: WorkspaceTitleBarState) {
  const {
    active,
    activeAppView,
    activeSessionId,
    activeTab,
    approvalSessionIds,
    automationsViewOpen,
    busyProjectPaths,
    busySessionIds,
    chromeSurfaceOpen,
    compactProjectRail,
    currentProjectDock,
    explorerRootLabel,
    filesSearchOpen,
    gitCwd,
    historyFailed,
    historyPending,
    inboxUnseen,
    inboxViewOpen,
    insetLayout,
    linkedSessionUpdateIds,
    liveAgents,
    monoCovers,
    monoViewId,
    notesEnabled,
    notesViewOpen,
    onArchiveHistorySession,
    onArchiveHistorySessions,
    onCloseSettings,
    onDeleteHistorySession,
    onDeleteHistorySessions,
    onDismissUpdate,
    onFileDeleted,
    onFileMoved,
    onFindInProject,
    onGoToFile,
    onNew,
    onNewTerminal,
    onOpenAllChanges,
    onOpenAutomations,
    onOpenCommit,
    onOpenFile,
    onOpenInbox,
    onOpenLinkedWorkItem,
    onOpenNotes,
    onOpenNotificationSettings,
    onOpenSearch,
    onOpenSettings,
    onOpenTerminal,
    onOpenWhatsNew,
    onOpenWorkingTreeDiff,
    onPinHistorySession,
    onPinHistorySessions,
    onPlaceSessionOnPane,
    onPrefetchHistorySession,
    onRailBack,
    onRailForward,
    onRemoteSessionDeleted,
    onRemoveProject,
    onRenameHistorySession,
    onSelectHistorySession,
    onSelectLiveAgent,
    onSelectProject,
    onSelectRemoteSession,
    onSelectSettingsSection,
    onSelectWorkspace,
    onSessionNavigationOrder,
    onSetHistorySessionLinkedWorkItem,
    onToggleProjectRail,
    onToggleProjectTerminal,
    onToggleRunningTerminal,
    openProjectSessions,
    pickProject,
    projectCwd,
    projectRailOpen,
    recents,
    rightPanelClosing,
    rightPanelHost,
    rightPanelOpen,
    rightPanelTab,
    runningTerminalOpen,
    runningTerminals,
    searchFocusToken,
    searchViewOpen,
    sessionReminders,
    sessionSidebarOpen,
    setFilesSearchOpen,
    setPressureChipHost,
    setSidebarTab,
    settingsOpen,
    settingsSection,
    showRightPanel,
    sidebarCwd,
    sidebarHistory,
    sidebarMonos,
    sidebarTab,
    tabVisitNav,
    unseenFinishedIds,
    updateNotice,
    usageProviders,
    usageSession,
    workspaceNavigation,
    worktreeTabStats,
  } = state;

  const sessionSidebar = (
    <Sidebar
      cwd={sidebarCwd}
      gitCwd={gitCwd}
      worktreeTabStats={worktreeTabStats}
      onSelectWorkspace={onSelectWorkspace}
      workspaceSwitchPending={
        workspaceNavigation.pending?.project === sidebarCwd
      }
      workspaceSwitchError={
        workspaceNavigation.error?.project === sidebarCwd
          ? workspaceNavigation.error?.message
          : undefined
      }
      explorerRootLabel={explorerRootLabel}
      open={sessionSidebarOpen}
      tab={insetLayout ? "sessions" : sidebarTab}
      onTabChange={setSidebarTab}
      rightPanel={
        insetLayout && !settingsOpen && !monoCovers
          ? {
              host: rightPanelHost,
              open: rightPanelOpen || rightPanelClosing,
              tab: rightPanelTab,
              onTabChange: showRightPanel,
            }
          : undefined
      }
      filesSearchOpen={filesSearchOpen}
      onFilesSearchOpenChange={setFilesSearchOpen}
      onOpenFilesSearch={onFindInProject}
      searchFocusToken={searchFocusToken}
      sessions={sidebarHistory}
      busySessionIds={busySessionIds}
      approvalSessionIds={approvalSessionIds}
      activeSessionId={activeSessionId}
      status={historyFailed ? "error" : "idle"}
      pending={historyPending}
      onSelectSession={onSelectHistorySession}
      onSelectRemoteSession={onSelectRemoteSession}
      onRemoteSessionDeleted={onRemoteSessionDeleted}
      onPrefetchSession={onPrefetchHistorySession}
      onSessionNavigationOrder={onSessionNavigationOrder}
      onPlaceSessionOnPane={onPlaceSessionOnPane}
      onRenameSession={onRenameHistorySession}
      onArchiveSession={onArchiveHistorySession}
      onArchiveSessions={onArchiveHistorySessions}
      onPinSession={onPinHistorySession}
      onPinSessions={onPinHistorySessions}
      onSetSessionLinkedWorkItem={onSetHistorySessionLinkedWorkItem}
      reminders={sessionReminders.reminders}
      onSetReminders={sessionReminders.schedule}
      onCancelReminders={sessionReminders.cancel}
      onDeleteSession={onDeleteHistorySession}
      onDeleteSessions={onDeleteHistorySessions}
      onOpenFile={onOpenFile}
      onOpenTerminal={onOpenTerminal}
      onFileMoved={onFileMoved}
      onFileDeleted={onFileDeleted}
      canGoBack={
        !!monoViewId ||
        tabVisitNav.canBack ||
        searchViewOpen ||
        settingsOpen ||
        inboxViewOpen ||
        notesViewOpen ||
        automationsViewOpen
      }
      canGoForward={tabVisitNav.canForward}
      onGoBack={onRailBack}
      onGoForward={onRailForward}
      onOpenDiff={onOpenWorkingTreeDiff}
      onOpenAllChanges={onOpenAllChanges}
      onOpenCommit={onOpenCommit}
      selectedDiffPath={
        activeTab ? selectedChangePath(activeTab, gitCwd) : undefined
      }
      selectedDiffKind={activeTab ? selectedChangeKind(activeTab) : undefined}
      selectedCommitSha={activeTab ? selectedCommitSha(activeTab) : undefined}
      textHarness={pickTextHarness(active?.harness)}
      recents={recents}
      busyProjectPaths={busyProjectPaths}
      liveAgents={liveAgents}
      onSelectAgent={onSelectLiveAgent}
      onSelectProject={onSelectProject}
      onOpenProject={pickProject}
      onRemoveProject={onRemoveProject}
      monos={sidebarMonos}
      monoViewActive={monoCovers}
      onNew={onNew}
      openSessions={openProjectSessions}
      onNewTerminal={onNewTerminal}
      onSearch={onOpenSearch}
      onOpenInbox={onOpenInbox}
      onOpenInboxItem={onOpenLinkedWorkItem}
      onOpenNotes={notesEnabled ? onOpenNotes : undefined}
      onOpenAutomations={onOpenAutomations}
      onGoToFile={onGoToFile}
      searchActive={searchViewOpen}
      inboxActive={inboxViewOpen}
      notesActive={notesViewOpen}
      automationsActive={automationsViewOpen}
      notesEnabled={notesEnabled}
      // The inset layout has no project rail: the sidebar header's menu
      // switches projects.
      projectRailOpen={!insetLayout && projectRailOpen}
      compactProjectRail={!insetLayout && compactProjectRail}
      titleBarAbove={insetLayout}
      inset={insetLayout}
      onToggleProjectRail={onToggleProjectRail}
      unseenFinishedIds={unseenFinishedIds}
      inboxUnseen={inboxUnseen}
      linkedSessionUpdateIds={linkedSessionUpdateIds}
      settingsOpen={settingsOpen}
      settingsSection={settingsSection}
      onOpenSettings={onOpenSettings}
      onOpenNotificationSettings={onOpenNotificationSettings}
      onSelectSettingsSection={onSelectSettingsSection}
      onCloseSettings={onCloseSettings}
      updateNotice={updateNotice}
      onOpenWhatsNew={onOpenWhatsNew}
      onDismissUpdate={onDismissUpdate}
    />
  );

  const usageFooter =
    (chromeSurfaceOpen && !(insetLayout && activeAppView)) ||
    (monoCovers && !insetLayout) ? null : (
      <UsageFooter
        pressureSlot={setPressureChipHost}
        providers={usageProviders}
        session={usageSession}
        // A Mono in full view has no terminal of its own.
        terminals={monoCovers ? undefined : runningTerminals}
        terminalOpen={!monoCovers && runningTerminalOpen}
        onToggleTerminal={onToggleRunningTerminal}
        onNewTerminal={
          !monoCovers && isLocalProject(projectCwd) ? onNewTerminal : undefined
        }
        onToggleProjectTerminal={
          !monoCovers && isLocalProject(projectCwd)
            ? onToggleProjectTerminal
            : undefined
        }
        projectTerminalActive={
          !monoCovers &&
          !!currentProjectDock &&
          currentProjectDock.pane.files.length > 0
        }
        projectTerminalOpen={!monoCovers && !!currentProjectDock?.open}
        inset={insetLayout}
      />
    );

  return {
    ...state,
    sessionSidebar,
    usageFooter,
  };
}


export type WorkspaceSidebarState = ReturnType<typeof useWorkspaceSidebar>;
