import { memo, useRef } from "react";
import { useLocale } from "../../shared/lib/locale";
import { looksLikeProject } from "../../features/projects/model/recents";
import { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { useTabCloseMotion } from "../../features/workspace/hooks/useTabCloseMotion";
import { useExternalTitleTabDrop } from "../../features/workspace/model/paneDrop";
import { ExplorerMenu } from "../../features/files/ui/ExplorerMenu";
import { MonoTitle, TitleBarTrailing } from "./TitleBarTrailing";
import { TitleBarLead } from "./TitleBarLead";
import { TitleTabStrip } from "./TitleTabStrip";
import type { TitleBarProps } from "./titleBarProps";
import { useTabStripOverflow } from "./useTabStripOverflow";
import { useTitlePaneDrop } from "./useTitlePaneDrop";
import { useTitleTabMenu } from "./useTitleTabMenu";
import { useWindowTitle } from "./useWindowTitle";
export {
  tabCopy,
  tabStripOverflow,
  titleTabClosable,
  titleTabsCanCloseAll,
  titleTabContextCloseIds,
  type TitleTabContextAction,
} from "./titleTabPolicy";
export {
  DevModeLabel,
  DevModeIcon,
  DevModeSlot,
  TabVisitNav,
  MonoViewActions,
} from "./titleBarControls";

function TitleBarComponent({
  tabs,
  activeId,
  cwd,
  mono,
  content,
  onToggleMonoOverview,
  monoOverviewOpen = false,
  onOpenMonoSettings,
  hideWindowControls = false,
  projectRailOpen = true,
  sessionSidebarOpen = true,
  inset = false,
  rightPanelOpen = false,
  onToggleRightPanel,
  rightPanelDot = false,
  rightPanelUnavailable = false,
  canGoBack = false,
  canGoForward = false,
  onGoBack,
  onGoForward,
  onToggleSidebar,
  onToggleSessionSidebar,
  onSelect,
  onNewTerminal,
  onNewSession,
  onGoToFile,
  onOpenSettings,
  onOpenInbox,
  onOpenNotes,
  onClose,
  onCloseMany,
  onCloseAll,
  onArchiveTab,
  onDeleteTab,
  onReorder,
  onPlaceOnPane,
  onPinFile,
  recents = [],
  onSelectProject,
}: TitleBarProps) {
  const { t } = useLocale();
  const tabIds = tabs.map((tab) => tab.id);
  const { displayed, tabNodeRef, finishMotion } = useTabCloseMotion(tabs);
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const externalTabDrop = useTitlePaneDrop({
    tabs,
    activeId,
    tabStripRef,
    onPlaceOnPane,
  });
  const sortable = useAnimatedReorder(tabIds, onReorder, "x", externalTabDrop);
  const paneToTabDrop = useExternalTitleTabDrop();
  const { tabOverflow, activeTabRef, setTabStripRef, scrollTabsBy, onWheel } =
    useTabStripOverflow({
      tabs,
      activeId,
      draggingId: sortable.draggingId,
      tabStripRef,
    });
  const systemTitle = useWindowTitle({ tabs, activeId, cwd, t });
  const tabMenu = useTitleTabMenu({
    tabs,
    t,
    onClose,
    onCloseMany,
    onCloseAll,
    onArchiveTab,
    onDeleteTab,
  });

  const railClosed = !projectRailOpen;
  const projectless = !looksLikeProject(cwd);
  const showProjectButton =
    !inset && railClosed && Boolean(onSelectProject) && projectless;
  const canDrag = tabs.length > 1;

  // "deep" drags from anywhere in the subtree. The bare attribute only drags
  // on a direct hit, which left every label and spacer dead. Tauri still
  // exempts buttons, links and inputs on its own.
  return (
    <header
      data-top-chrome
      data-inset-title-bar={inset || undefined}
      className={`flex h-10 shrink-0 select-none items-stretch${
        inset ? "" : " border-b border-stroke"
      }`}
      data-tauri-drag-region="deep"
    >
      <TitleBarLead
        inset={inset}
        projectless={projectless}
        showProjectButton={showProjectButton}
        railClosed={railClosed}
        sessionSidebarOpen={sessionSidebarOpen}
        cwd={cwd}
        recents={recents}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        onGoBack={onGoBack}
        onGoForward={onGoForward}
        onToggleSidebar={onToggleSidebar}
        onToggleSessionSidebar={onToggleSessionSidebar}
        onSelectProject={onSelectProject}
        onNewTerminal={onNewTerminal}
      />
      <div
        className={`flex min-w-0 flex-1 items-stretch${
          showProjectButton && !inset ? " border-l border-stroke" : ""
        }`}
      >
        {content ? (
          content
        ) : mono && !inset ? (
          <MonoTitle look={mono.look} state={mono.state} />
        ) : (
          <TitleTabStrip
            displayed={displayed}
            tabCount={tabs.length}
            activeId={activeId}
            inset={inset}
            canDrag={canDrag}
            sortable={sortable}
            paneToTabDrop={paneToTabDrop}
            setTabStripRef={setTabStripRef}
            activeTabRef={activeTabRef}
            tabOverflow={tabOverflow}
            onScrollTabs={scrollTabsBy}
            onWheel={onWheel}
            onSelect={onSelect}
            onClose={onClose}
            onPinFile={onPinFile}
            onTabContextMenu={tabMenu.openMenu}
            onNewSession={onNewSession}
            tabNodeRef={tabNodeRef}
            finishMotion={finishMotion}
          />
        )}

        {!content && !tabs.length ? (
          // Only the flap when there is nothing else at all: no tabs, no
          // project, nothing. A named window never shows the middle title;
          // the chip row already names it (matches the 0.6.0 line).
          <div className="flex min-w-0 flex-1 items-center justify-center px-4">
            <span className="pointer-events-none truncate text-[11.5px] font-medium text-content/40 select-none">
              {systemTitle}
            </span>
          </div>
        ) : null}
        <TitleBarTrailing
          inset={inset}
          mono={mono}
          monoOverviewOpen={monoOverviewOpen}
          onToggleMonoOverview={onToggleMonoOverview}
          onOpenMonoSettings={onOpenMonoSettings}
          projectless={projectless}
          railClosed={railClosed}
          sessionSidebarOpen={sessionSidebarOpen}
          rightPanelOpen={rightPanelOpen}
          rightPanelDot={rightPanelDot}
          rightPanelUnavailable={rightPanelUnavailable}
          onToggleRightPanel={onToggleRightPanel}
          onOpenInbox={onOpenInbox}
          onOpenNotes={onOpenNotes}
          onOpenSettings={onOpenSettings}
          onGoToFile={onGoToFile}
          onNewSession={onNewSession}
          hideWindowControls={hideWindowControls}
        />
      </div>
      {tabMenu.position && tabMenu.contextTab ? (
        <ExplorerMenu
          x={tabMenu.position.x}
          y={tabMenu.position.y}
          width={244}
          items={tabMenu.items}
          ariaLabel={tabMenu.ariaLabel}
          onPick={tabMenu.onPick}
          onClose={tabMenu.closeMenu}
        />
      ) : null}
    </header>
  );
}

export const TitleBar = memo(TitleBarComponent);
