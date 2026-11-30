import { WorkspaceAppViews } from "../ui/WorkspaceAppViews";
import { WorkspaceRightPanel } from "../ui/WorkspaceRightPanel";
import { WorkspaceOverlays } from "../ui/WorkspaceOverlays";
import { GlobalOverlays } from "../overlays/GlobalOverlays";
import { WorkspaceFrame } from "../ui/WorkspaceFrame";
import { SessionStateContext } from "../../features/sessions/model/sessionStateStore";
import { OrchestrationActions } from "../../features/orchestration/ui/OrchestrationActions";
import { OrchestrationWorkers } from "../../features/orchestration/ui/OrchestrationActions";
import { TranscriptPoolOutlet } from "../../features/sessions/ui/TranscriptPool";
import { requestTranscriptJump } from "../../features/sessions/model/transcriptJump";
import { WorkspaceBody } from "./WorkspaceBody";
import type { WorkspaceSidebarState } from "./useWorkspaceSidebar";

export function WorkspaceShell({ state }: { state: WorkspaceSidebarState }) {
  const {
    actions,
    activeSessionId,
    appViewScope,
    automationsViewOpen,
    closeFilePicker,
    collapsedProjectRailMode,
    compactProjectRail,
    composerFocusToken,
    composerFocused,
    confirmSessionDelete,
    failedProjectRemoval,
    filePickerInitialQuery,
    filePickerOpen,
    filePickerResetToken,
    filesCwd,
    gitCwd,
    harnessUpdateHeight,
    hiddenApprovalToasts,
    inboxAskPortal,
    inboxRelatedSessions,
    inboxViewOpen,
    insetLayout,
    insetRightPanelShown,
    launchAutomation,
    notesEnabled,
    notesViewOpen,
    notificationProjectPath,
    notificationSettingsRequest,
    onApproval,
    onArchiveHistorySession,
    onAskInboxItem,
    onCheckWorktreeRemoval,
    onCloseSettings,
    onDeleteHistorySession,
    onDeleteWorktreeSessions,
    onLeaveAutomations,
    onLeaveInbox,
    onLeaveNotes,
    onLeaveSearch,
    onOpenApprovalSession,
    onOpenArchivedSession,
    onOpenAutomationSession,
    onOpenFile,
    onOpenInboxIntegrations,
    onOpenInboxSession,
    onOpenWhatsNew,
    onRemoveProject,
    onRemoveWorktree,
    onRepairChecks,
    onRestartInboxAsk,
    onRestoreProject,
    onSelectHistorySession,
    onSelectProject,
    onSelectSettingsSection,
    onStartInboxItem,
    onStop,
    onToggleSidebar,
    openAppViews,
    openFilePaths,
    openSettings,
    orchestrationActions,
    orchestrationWorkers,
    pressureChipHost,
    projectCwd,
    projectHistory,
    projectRailOpen,
    recents,
    reminderNoticesHeight,
    remoteProjectDialogOpen,
    repairSessions,
    rightPanelClosing,
    rightPanelResize,
    searchViewFocusToken,
    searchViewOpen,
    sessionDeleteDialog,
    sessionPaneProps,
    sessionReminders,
    sessionSidebar,
    sessionState,
    sessions,
    sessionsRef,
    setCollapsedProjectRailMode,
    setFailedProjectRemoval,
    setHarnessUpdateHeight,
    setInboxAskPortal,
    setInsetRailHost,
    setReminderNoticesHeight,
    setRemoteProjectDialogOpen,
    setRightPanelHost,
    setRightPanelRef,
    setWhatsNewVersion,
    settingsAnchor,
    settingsHeaderHost,
    settingsOpen,
    settingsSection,
    settleSessionDeleteDialog,
    sidebarCwd,
    sidebarHistory,
    t,
    titleBarSpansWindow,
    transcriptPool,
    usageFooter,
    whatsNewVersion,
    workspaceTitleBar,
  } = state;

  return (
    <SessionStateContext.Provider value={sessionState}>
      <OrchestrationActions.Provider value={orchestrationActions}>
        <OrchestrationWorkers.Provider value={orchestrationWorkers}>
          <WorkspaceFrame
            insetLayout={insetLayout}
            windowTitleBar={titleBarSpansWindow ? workspaceTitleBar : null}
            sidebar={sessionSidebar}
            setInsetRailHost={setInsetRailHost}
            rightPanel={
              insetLayout ? (
                // Part of the card: the project tools beside the workspace,
                // behind a hairline.
                <WorkspaceRightPanel
                  closing={rightPanelClosing}
                  shown={insetRightPanelShown}
                  resize={rightPanelResize}
                  setRef={setRightPanelRef}
                  setHost={setRightPanelHost}
                  labels={{
                    tools: t("shell.rail.project_tools"),
                    resize: t("shell.rail.resize_sidebar"),
                  }}
                />
              ) : null
            }
            footer={
              insetLayout
                ? (usageFooter ?? (
                    // Settings has no footer, so the card runs down to the same
                    // gutter as its right edge.
                    <div
                      className={`${settingsOpen ? "h-1.5" : "h-[30px]"} shrink-0`}
                    />
                  ))
                : null
            }
            overlays={
              <WorkspaceOverlays
                filePickerOpen={filePickerOpen}
                filePickerResetToken={filePickerResetToken}
                filesCwd={filesCwd}
                openFilePaths={openFilePaths}
                filePickerInitialQuery={filePickerInitialQuery}
                onOpenFile={onOpenFile}
                onReload={() => actions.current.onReload()}
                onCloseFilePicker={closeFilePicker}
                sessionDelete={sessionDeleteDialog}
                onCloseSessionDelete={() => settleSessionDeleteDialog(false)}
                onConfirmSessionDelete={confirmSessionDelete}
                reminderNoticesHeight={reminderNoticesHeight}
                harnessUpdateHeight={harnessUpdateHeight}
                onHarnessUpdateHeight={setHarnessUpdateHeight}
                sessionsRef={sessionsRef}
                onStopAgent={(id) => onStop(id, true)}
                onStopSession={onStop}
                onPressureChange={transcriptPool.setResourcePressure}
                pressureChipHost={pressureChipHost}
                insetLayout={insetLayout}
                approvalNotices={hiddenApprovalToasts}
                onFocusApprovalSession={onOpenApprovalSession}
                onApproval={onApproval}
                reminderNotices={{
                  reminders: sessionReminders.due,
                  error: sessionReminders.error,
                  onOpen: sessionReminders.open,
                  onSnooze: sessionReminders.schedule,
                  onDismiss: sessionReminders.cancel,
                  onRetry: sessionReminders.refresh,
                  onOpenSettings: () =>
                    openSettings("general", "notifications"),
                }}
                onReminderNoticesHeight={setReminderNoticesHeight}
                whatsNewVersion={whatsNewVersion}
                onCloseWhatsNew={() => setWhatsNewVersion(null)}
                remoteProjectDialogOpen={remoteProjectDialogOpen}
                onCancelRemoteProject={() => setRemoteProjectDialogOpen(false)}
                onOpenRemoteProject={(key) => {
                  setRemoteProjectDialogOpen(false);
                  onSelectProject(key);
                }}
              />
            }
          >
            <WorkspaceBody state={state} />
            <WorkspaceAppViews
              insetLayout={insetLayout}
              openAppViews={openAppViews}
              notesEnabled={notesEnabled}
              searchOpen={searchViewOpen}
              inboxOpen={inboxViewOpen}
              notesOpen={notesViewOpen}
              automationsOpen={automationsViewOpen}
              settingsOpen={settingsOpen}
              recents={recents}
              projectRailOpen={projectRailOpen}
              compactProjectRail={compactProjectRail}
              onToggleSidebar={onToggleSidebar}
              gitCwd={gitCwd}
              sidebarCwd={sidebarCwd}
              projectCwd={projectCwd}
              appViewScope={appViewScope}
              projectHistory={projectHistory}
              searchFocusToken={searchViewFocusToken}
              sessions={sessions}
              inboxSessions={inboxRelatedSessions}
              repairSessions={repairSessions}
              onRepairChecks={onRepairChecks}
              inboxAskPortal={inboxAskPortal}
              composerFocused={composerFocused}
              composerFocusToken={composerFocusToken}
              sessionProps={sessionPaneProps}
              notesSessionId={activeSessionId}
              onLeaveSearch={onLeaveSearch}
              onOpenFile={onOpenFile}
              onOpenSearchSession={(sessionId, blockId, query) => {
                if (blockId) requestTranscriptJump(sessionId, blockId, query);
                void onSelectHistorySession(sessionId);
              }}
              onOpenProject={onSelectProject}
              onLeaveInbox={onLeaveInbox}
              onStartInboxItem={onStartInboxItem}
              onAskInboxItem={onAskInboxItem}
              onRestartInboxAsk={onRestartInboxAsk}
              onAskMount={setInboxAskPortal}
              onOpenInboxSession={onOpenInboxSession}
              onOpenInboxIntegrations={onOpenInboxIntegrations}
              onLeaveNotes={onLeaveNotes}
              onLeaveAutomations={onLeaveAutomations}
              onLaunchAutomation={(automation, run) =>
                launchAutomation(automation, run, true)
              }
              onOpenAutomationSession={onOpenAutomationSession}
              settingsSection={settingsSection}
              settingsAnchor={settingsAnchor}
              notificationProjectPath={notificationProjectPath}
              notificationSettingsRequest={notificationSettingsRequest}
              settingsHeaderHost={settingsHeaderHost}
              onCloseSettings={onCloseSettings}
              onSelectSettingsSection={onSelectSettingsSection}
              onOpenArchivedSession={onOpenArchivedSession}
              onArchiveHistorySession={onArchiveHistorySession}
              onDeleteHistorySession={onDeleteHistorySession}
              onRestoreProject={onRestoreProject}
              onDeleteProject={(path) =>
                onRemoveProject(path, { purgeData: true })
              }
              onOpenWhatsNew={onOpenWhatsNew}
              collapsedProjectRailMode={collapsedProjectRailMode}
              onCollapsedProjectRailModeChange={setCollapsedProjectRailMode}
              onRemoveWorktree={onRemoveWorktree}
              onCheckWorktreeRemoval={onCheckWorktreeRemoval}
              onDeleteWorktreeSessions={onDeleteWorktreeSessions}
              sidebarHistory={sidebarHistory}
            />
            {insetLayout ? null : usageFooter}
          </WorkspaceFrame>
          <TranscriptPoolOutlet pool={transcriptPool} />
          <GlobalOverlays
            failedProjectRemoval={failedProjectRemoval}
            onDismissProjectRemoval={() => setFailedProjectRemoval(null)}
            message={t("project.remove.incomplete")}
          />
        </OrchestrationWorkers.Provider>
      </OrchestrationActions.Provider>
    </SessionStateContext.Provider>
  );
}
