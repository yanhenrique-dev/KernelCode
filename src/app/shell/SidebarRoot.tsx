import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { LAYER } from "../../shared/lib/layers";
import { isShellRunning } from "../../features/sessions/model/backgroundShells";
import {
  SidebarChangesPane,
  SidebarFilesPane,
  SidebarGraphPane,
  SidebarTasksPane,
} from "./SidebarPanes";
import { RightPanel } from "./SidebarRightPanel";
import { SidebarRails } from "./SidebarRails";
import type { SidebarRuntime as Runtime } from "./useSidebarController";

const SidebarRuntimeContext = createContext<Runtime | null>(null);

export function SidebarRuntimeProvider({
  value,
  children,
}: {
  value: Runtime;
  children: ReactNode;
}) {
  return (
    <SidebarRuntimeContext.Provider value={value}>
      {children}
    </SidebarRuntimeContext.Provider>
  );
}

export function useSidebarRuntime(): Runtime {
  const value = useContext(SidebarRuntimeContext);
  if (!value) throw new Error("SidebarRuntimeProvider is missing");
  return value;
}

/** The sidebar's root: the rails, the aside or its drawer/peek hosts, and the
 * inset right panel. */
export function SidebarRoot({ sidebarContent }: { sidebarContent: ReactNode }) {
  const runtime = useSidebarRuntime();
  const {
    railVisible,
    compactRailVisible,
    sidebarVisible,
    drawerRendered,
    drawerRef,
    drawerClosing,
    peekRendered,
    peekBackdropRef,
    peekRef,
    peekClosing,
    paneHost,
    paneTab,
    rightTabOrder,
    onReorderRightTabs,
    changesLabel,
    hasChangeStats,
    changeAdditions,
    changeDeletions,
    shellTasks,
    unseenFinishedTasks,
    filesSearchOpen,
    searchFocusToken,
    gitRoot,
    cwd,
    explorer,
    inset,
    remoteProject,
    gitStatuses,
    onOpenFile,
    onOpenTerminal,
    onFileMoved,
    onFileDeleted,
    onOpenFilesSearch,
    onFilesSearchOpenChange,
    panesOpen,
    textHarness,
    selectedDiffPath,
    selectedDiffKind,
    selectedCommitSha,
    onOpenDiff,
    onOpenAllChanges,
    onOpenCommit,
    activeSessionId,
    sessionShellHistory,
  } = runtime;

  const filesPane = (
    <SidebarFilesPane
      active={paneTab === "files"}
      filesSearchOpen={filesSearchOpen}
      searchFocusToken={searchFocusToken}
      gitRoot={gitRoot}
      cwd={cwd}
      explorer={explorer.current}
      inset={inset}
      remoteProject={remoteProject}
      gitStatuses={gitStatuses}
      onOpenFile={onOpenFile}
      onOpenTerminal={onOpenTerminal}
      onFileMoved={onFileMoved}
      onFileDeleted={onFileDeleted}
      onOpenFilesSearch={onOpenFilesSearch}
      onFilesSearchOpenChange={onFilesSearchOpenChange}
    />
  );
  const changesPane = (
    <SidebarChangesPane
      active={paneTab === "changes"}
      gitRoot={gitRoot}
      panesOpen={panesOpen}
      inset={inset}
      textHarness={textHarness}
      selectedDiffPath={selectedDiffPath}
      selectedDiffKind={selectedDiffKind}
      selectedCommitSha={selectedCommitSha}
      onOpenDiff={onOpenDiff}
      onOpenFile={onOpenFile}
      onOpenAllChanges={onOpenAllChanges}
      onOpenCommit={onOpenCommit}
    />
  );
  const graphPane = paneHost ? (
    <SidebarGraphPane
      active={paneTab === "graph"}
      gitRoot={gitRoot}
      panesOpen={panesOpen}
      selectedCommitSha={selectedCommitSha}
      onOpenCommit={onOpenCommit}
    />
  ) : null;
  const tasksPane = paneHost ? (
    <SidebarTasksPane
      active={paneTab === "tasks"}
      gitRoot={gitRoot}
      activeSessionId={activeSessionId}
      remoteProject={remoteProject}
      tasks={shellTasks.tasks}
      history={sessionShellHistory.history}
      historyLoading={sessionShellHistory.loading}
      historyLoaded={sessionShellHistory.loaded}
      onRefreshHistory={sessionShellHistory.refresh}
      unreachable={shellTasks.unreachable}
      onClearFinished={shellTasks.clearFinished}
      onRemove={shellTasks.removeTask}
    />
  ) : null;

  const rails = (
    <SidebarRails
      compactVisible={compactRailVisible}
      projectMounted={
        runtime.railMounted &&
        !!runtime.onSelectProject &&
        !!runtime.onOpenProject
      }
      projectVisible={railVisible}
      inset={inset}
      sharedWidth={runtime.railSharedWidth}
      cwd={cwd}
      recents={runtime.recents ?? []}
      busyProjectPaths={runtime.busyProjectPaths}
      visibleTabs={runtime.visibleTabs}
      tab={runtime.tab}
      panelOpen={runtime.panelOpen}
      changesLabel={changesLabel}
      changeAdditions={changeAdditions}
      changeDeletions={changeDeletions}
      hasChanges={runtime.hasChanges}
      hasUnseenFinished={runtime.hasUnseenFinished}
      inboxUnseen={runtime.inboxUnseen}
      onSelectProject={runtime.onSelectProject}
      onOpenProject={runtime.onOpenProject}
      onRemoveProject={runtime.onRemoveProject}
      onCompactTabPick={runtime.onCompactTabPick}
      onSearch={runtime.onSearch}
      searchActive={runtime.searchActive}
      onOpenInbox={runtime.onOpenInbox}
      inboxActive={runtime.inboxActive}
      onOpenNotificationSettings={runtime.onOpenNotificationSettings}
      notesEnabled={runtime.notesEnabled}
      onOpenNotes={runtime.onOpenNotes}
      notesActive={runtime.notesActive}
      onOpenAutomations={runtime.onOpenAutomations}
      automationsActive={runtime.automationsActive}
      onOpenSettings={runtime.onOpenSettings}
      onToggleProjectRail={runtime.onToggleProjectRail}
      onGoBack={runtime.onGoBack}
      onGoForward={runtime.onGoForward}
      canGoBack={runtime.canGoBack}
      canGoForward={runtime.canGoForward}
      titleBarAbove={runtime.titleBarAbove}
      railMonos={runtime.railMonos}
      monoViewActive={runtime.monoViewActive}
      liveAgents={runtime.liveAgents ?? []}
      activeSessionId={activeSessionId}
      onSelectAgent={runtime.onSelectAgent}
      settingsOpen={runtime.settingsOpen}
      settingsSection={runtime.settingsSection}
      onSelectSettingsSection={runtime.onSelectSettingsSection}
      onCloseSettings={runtime.onCloseSettings}
      updateNotice={runtime.updateNotice}
      onOpenWhatsNew={runtime.onOpenWhatsNew}
      onDismissUpdate={runtime.onDismissUpdate}
    />
  );

  return (
    <div
      className={`flex h-full shrink-0 ${
        railVisible || compactRailVisible || sidebarVisible || drawerRendered
          ? ""
          : "hidden"
      }`}
    >
      {rails}
      {sidebarVisible ? sidebarContent : null}
      {paneHost?.host && paneTab
        ? createPortal(
            <RightPanel
              tab={paneHost.tab}
              tabs={rightTabOrder}
              onReorder={onReorderRightTabs}
              changesLabel={changesLabel}
              hasChangeStats={hasChangeStats}
              changeAdditions={changeAdditions}
              changeDeletions={changeDeletions}
              tasksRunning={shellTasks.tasks.filter(isShellRunning).length}
              tasksUnseen={unseenFinishedTasks}
              onTabChange={paneHost.onTabChange}
            >
              {filesPane}
              {changesPane}
              {graphPane}
              {tasksPane}
            </RightPanel>,
            paneHost.host,
          )
        : null}
      {drawerRendered ? (
        // Pinned to the right edge, so the sidebar slides in as the width grows.
        <div
          ref={drawerRef}
          data-sidebar-drawer={drawerClosing ? "closing" : "open"}
          inert={drawerClosing || undefined}
          className={`flex shrink-0 justify-end overflow-hidden ${
            drawerClosing ? "pointer-events-none" : ""
          }`}
        >
          {sidebarContent}
        </div>
      ) : null}
      {peekRendered
        ? createPortal(
            <>
              <div
                ref={peekBackdropRef}
                aria-hidden
                className="sidebar-peek-backdrop pointer-events-none fixed inset-0"
                style={{ zIndex: LAYER.peek }}
              />
              <div
                ref={peekRef}
                data-sidebar-peek={peekClosing ? "closing" : "open"}
                inert={peekClosing || undefined}
                className={`sidebar-peek fixed bottom-1.5 left-1.5 top-10 flex overflow-hidden rounded-[10px] border text-content ${
                  peekClosing ? "pointer-events-none" : ""
                }`}
                style={{ zIndex: LAYER.peek }}
              >
                {sidebarContent}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}
