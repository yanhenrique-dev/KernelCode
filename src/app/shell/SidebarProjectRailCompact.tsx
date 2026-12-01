import { useMemo, useSyncExternalStore } from "react";

import {
  listMonos,
  monoLook,
  monosSnapshot,
  subscribeMonos,
} from "../../features/monos/model/mono";
import type { RecentProject } from "../../features/projects/model/recents";
import type { PickerMonos } from "../../features/projects/ui/SearchableProjectPicker";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { useRailMonosPinned } from "../../features/settings/model/displayPrefs";
import { MOD } from "../../platform/tauri/platform";
import { useLocale } from "../../shared/lib/locale";
import {
  Inbox,
  PanelLeft,
  Search,
  Settings,
  StickyNote,
  Zap,
} from "../../shared/ui/icons";
import type { MonoRailProps } from "./MonoRailSection";
import { useRailTooltip } from "./RailTooltip";
import { CompactRailAction } from "./SidebarProjectRailActions";
import {
  CompactRailMonos,
  CompactRailTabs,
} from "./SidebarProjectRailCompactSections";
import { useRailInboxMenu } from "./SidebarProjectRailInboxMenu";
import {
  SearchableProjectPickerWithMenu,
  type RemoveProjectHandler,
} from "./SidebarProjectRailPicker";

type SidebarTab = SidebarTabId;

export function CompactProjectRail({
  cwd,
  recents,
  busy,
  tabs,
  activeTab,
  tabShown,
  changesLabel,
  changeAdditions,
  changeDeletions,
  hasChanges,
  hasUnseenFinished,
  inboxUnseen,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onTabChange,
  onSearch,
  searchActive,
  onOpenInbox,
  inboxActive,
  onOpenNotificationSettings,
  onOpenNotes,
  notesActive,
  onOpenAutomations,
  automationsActive,
  onOpenSettings,
  onTogglePanel,
  onLeaveActive,
  titleBarAbove,
  monos,
  monoViewActive = false,
}: {
  cwd: string;
  recents: RecentProject[];
  busy: boolean;
  tabs: SidebarTab[];
  activeTab: SidebarTab;
  tabShown: boolean;
  changesLabel: string;
  changeAdditions: number;
  changeDeletions: number;
  hasChanges: boolean;
  /** A session here finished a reply the user has not opened. */
  hasUnseenFinished: boolean;
  inboxUnseen: boolean;
  onSelectProject?: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: RemoveProjectHandler;
  onTabChange: (tab: SidebarTab) => void;
  onSearch?: () => void;
  searchActive: boolean;
  onOpenInbox?: () => void;
  inboxActive: boolean;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onOpenNotes?: () => void;
  notesActive: boolean;
  onOpenAutomations?: () => void;
  automationsActive: boolean;
  onOpenSettings?: () => void;
  onTogglePanel?: () => void;
  onLeaveActive?: () => void;
  titleBarAbove: boolean;
  /** Monos have no row here, so the project button lists them too. */
  monos?: MonoRailProps;
  /** A Mono fills the main area: no workspace tab is the current one. */
  monoViewActive?: boolean;
}) {
  const monosSnap = useSyncExternalStore(subscribeMonos, monosSnapshot);
  const monosPinned = useRailMonosPinned();
  const monoItems = useMemo(() => {
    if (!monos) return [];
    return listMonos().map((mono) => ({
      id: mono.id,
      ...monoLook(mono),
      status: monos.states.get(mono.id)?.status ?? "idle",
    }));
    // The roster is read through its snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monos, monosSnap]);
  const pickerMonos = useMemo((): PickerMonos | undefined => {
    if (!monos) return undefined;
    return {
      // Pinned Monos have their own buttons; the picker keeps "New mono".
      items: monosPinned ? [] : monoItems,
      activeId: monos.activeId,
      onOpen: monos.onOpen,
      onCreate: monos.onCreate,
    };
  }, [monos, monoItems, monosPinned]);
  const inboxMenu = useRailInboxMenu({
    cwd,
    recents,
    onOpenNotificationSettings,
  });
  const action = (active: boolean, open?: () => void) =>
    active && onLeaveActive ? onLeaveActive : open;
  const workspaceActive =
    !searchActive &&
    !inboxActive &&
    !notesActive &&
    !automationsActive &&
    !monoViewActive;
  const openWorkspaceTab = (nextTab: SidebarTab) => {
    if (!workspaceActive) onLeaveActive?.();
    onTabChange(nextTab);
  };
  const railTooltip = useRailTooltip();
  const { t } = useLocale();

  return (
    <nav
      aria-label={t("shell.sidebar.project_shortcuts")}
      data-compact-project-rail
      {...railTooltip.handlers}
      className="sidebar-glass relative flex h-full w-12 shrink-0 flex-col items-center"
    >
      {titleBarAbove ? null : (
        <div
          className="h-10 w-full shrink-0 border-b border-stroke"
          data-tauri-drag-region="deep"
        />
      )}
      <span
        aria-hidden
        data-compact-rail-divider
        className={`pointer-events-none absolute bottom-0 right-0 w-px bg-stroke ${
          titleBarAbove ? "top-0" : "top-10"
        }`}
      />
      <div
        data-compact-rail-actions
        className="flex w-full shrink-0 flex-col items-center gap-1.5 py-1.5"
      >
        <CompactRailAction
          label={t("shell.sidebar.expand_projects")}
          tooltip={false}
          icon={PanelLeft}
          onClick={onTogglePanel}
        />
        {monos && monosPinned && monoItems.length ? (
          <>
            <CompactRailMonos
              items={monoItems}
              activeId={monos.activeId}
              unseenCounts={monos.unseenCounts}
              onOpen={monos.onOpen}
            />
            <span
              aria-hidden
              data-compact-rail-monos-divider
              className="h-px w-6 shrink-0 bg-stroke"
            />
          </>
        ) : null}
        {onSelectProject ? (
          <SearchableProjectPickerWithMenu
            cwd={cwd}
            recents={recents}
            busy={busy}
            compact
            className="w-full justify-center"
            onSelectProject={onSelectProject}
            onOpenProject={onOpenProject}
            onRemoveProject={onRemoveProject}
            onOpenNotificationSettings={onOpenNotificationSettings}
            monos={pickerMonos}
          />
        ) : null}
        <CompactRailTabs
          tabs={tabs}
          activeTab={activeTab}
          tabShown={tabShown}
          workspaceActive={workspaceActive}
          changesLabel={changesLabel}
          changeAdditions={changeAdditions}
          changeDeletions={changeDeletions}
          hasChanges={hasChanges}
          hasUnseenFinished={hasUnseenFinished}
          onTabChange={openWorkspaceTab}
        />
        <CompactRailAction
          label={t("shell.search.search")}
          shortcut={`${MOD}K`}
          icon={Search}
          active={searchActive}
          onClick={action(searchActive, onSearch)}
        />
        <CompactRailAction
          label={
            inboxUnseen
              ? t("shell.project.inbox_new")
              : t("shell.project.inbox")
          }
          icon={Inbox}
          active={inboxActive}
          dot={inboxUnseen}
          onClick={action(inboxActive, onOpenInbox)}
          onOpenContextMenu={inboxMenu.open}
        />
        {onOpenNotes ? (
          <CompactRailAction
            label={t("shell.sidebar.notes")}
            icon={StickyNote}
            active={notesActive}
            onClick={action(notesActive, onOpenNotes)}
          />
        ) : null}
        <CompactRailAction
          label={t("shell.sidebar.automations")}
          icon={Zap}
          active={automationsActive}
          onClick={action(automationsActive, onOpenAutomations)}
        />
      </div>
      <div className="min-h-2 flex-1" />
      <div className="flex w-full flex-col items-center gap-1 py-1.5">
        <CompactRailAction
          label={t("shell.title.settings")}
          shortcut={`${MOD},`}
          tooltip={false}
          icon={Settings}
          onClick={onOpenSettings}
        />
      </div>
      {inboxMenu.element}
      {railTooltip.tooltip}
    </nav>
  );
}
