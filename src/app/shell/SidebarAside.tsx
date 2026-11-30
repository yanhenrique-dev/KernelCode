import { useLocale } from "../../shared/lib/locale";
import { SidebarHeader } from "./SidebarHeader";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarChangesPane, SidebarFilesPane } from "./SidebarPanes";
import { SidebarSessionsPane } from "./SidebarSessionsPane";
import { SidebarSearchRow, useSidebarTopContent } from "./SidebarTopContent";
import { SIDEBAR_MAX_WIDTH } from "./SidebarProps";
import { SidebarOverlaysHost } from "./SidebarOverlaysHost";
import { useSidebarRuntime } from "./SidebarRoot";

/** The sidebar card: header and tabs, search, the session list, classic project
 * panes, footer, menus and its resize handle. */
export function SidebarAside() {
  const { t } = useLocale();
  const runtime = useSidebarRuntime();
  const {
    cwd,
    inset,
    railVisible,
    titleBarAbove,
    compactRailVisible,
    compactProjectRail,
    canGoBack,
    canGoForward,
    onGoBack,
    onGoForward,
    onToggleProjectRail,
    slideRefs,
    setSidebarRef,
    tab,
    filesSearchOpen,
    searchFocusToken,
    gitRoot,
    explorer,
    gitStatuses,
    onOpenFile,
    onOpenTerminal,
    onFileMoved,
    onFileDeleted,
    onOpenFilesSearch,
    onFilesSearchOpenChange,
    paneHost,
    paneTab,
    panesOpen,
    textHarness,
    selectedDiffPath,
    selectedDiffKind,
    selectedCommitSha,
    onOpenDiff,
    onOpenAllChanges,
    onOpenCommit,
    activeSessionId,
    remoteProject,
    sessionsLock,
    sessionsScrollRef,
    showSidebarFooter,
    liveAgents,
    onSelectAgent,
    updateNotice,
    onOpenWhatsNew,
    onDismissUpdate,
    onOpenSettings,
    inProject,
    spaceProjects,
    onSelectProject,
    busyProjectPaths,
    headerProjectMenu,
    resize,
    minWidth,
  } = runtime;
  const {
    workspaceHeader,
    sessionsFilterButton,
    sessionsLabel,
    sidebarTabs,
    picker,
  } = useSidebarTopContent();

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

  return (
    <aside
      ref={setSidebarRef}
      // The inset card's own edge separates it from the sidebar.
      className={`relative flex h-full min-h-0 shrink-0 flex-col${
        inset
          ? " inset-sidebar overflow-x-clip"
          : " body-glass border-r border-stroke"
      }`}
    >
      {/* The inset layout keeps the open-rail header either way: its menu
          switches projects. */}
      <SidebarHeader
        railVisible={railVisible}
        inset={inset}
        titleBarAbove={titleBarAbove}
        compactRailVisible={compactRailVisible}
        compactProjectRail={compactProjectRail}
        workspaceHeader={workspaceHeader}
        tabs={sidebarTabs}
        picker={picker}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={onGoBack}
        onGoForward={onGoForward}
        onToggleProjectRail={onToggleProjectRail}
      />
      <>
        {paneHost ? null : filesPane}
        <SidebarSearchRow sessionsFilterButton={sessionsFilterButton} />
        <div
          ref={(el) => {
            sessionsLock(el);
            sessionsScrollRef.current = el;
            slideRefs.current[1] = el;
          }}
          className={`sidebar-session-scroll flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-none ${
            tab === "sessions" ? "" : "hidden"
          }`}
          // Marks a scrolled list straight on the element, so the header's
          // fade comes and goes without re-rendering the rows.
          onScroll={
            inset
              ? (event) =>
                  event.currentTarget.toggleAttribute(
                    "data-scrolled",
                    event.currentTarget.scrollTop > 0,
                  )
              : undefined
          }
        >
          <SidebarSessionsPane
            sessionsLabel={sessionsLabel}
            sessionsFilterButton={sessionsFilterButton}
          />
        </div>
        {paneHost ? null : changesPane}
        <SidebarFooter
          show={showSidebarFooter}
          liveAgents={liveAgents}
          activeSessionId={activeSessionId}
          onSelectAgent={onSelectAgent}
          compactRailVisible={compactRailVisible}
          updateNotice={updateNotice}
          onOpenWhatsNew={onOpenWhatsNew}
          onDismissUpdate={onDismissUpdate}
          inset={inset}
          inProject={inProject}
          compactProjectRail={compactProjectRail}
          onOpenSettings={onOpenSettings}
          spaces={
            inset && onSelectProject
              ? {
                  projects: spaceProjects,
                  cwd,
                  busyProjectPaths,
                  onSelectProject,
                  onProjectContextMenu: headerProjectMenu.open,
                }
              : null
          }
        />
      </>
      <SidebarOverlaysHost />
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("shell.sidebar.resize")}
        aria-valuenow={resize.width}
        aria-valuemin={minWidth}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const step = event.shiftKey ? 64 : 16;
          resize.setPaneWidth(
            resize.width + (event.key === "ArrowRight" ? step : -step),
          );
        }}
        className={`absolute inset-y-0 -right-px z-10 w-1.5 cursor-col-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent${
          inset
            ? ""
            : resize.dragging
              ? " bg-content/15"
              : " hover:bg-content/10"
        }`}
        onPointerDown={resize.onPointerDown}
        onDoubleClick={resize.onDoubleClick}
      />
    </aside>
  );
}
