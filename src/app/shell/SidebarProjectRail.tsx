import {
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from "react";

import { InboxNotificationMenu } from "../../features/inbox/ui/InboxNotificationMenu";
import {
  listMonos,
  MONO_STATUS_KEYS,
  monoLook,
  monosSnapshot,
  subscribeMonos,
  type MonoStatus,
} from "../../features/monos/model/mono";
import { MonoRailMascot } from "../../features/monos/ui/MonoRailMascot";
import {
  collectRailProjects,
  type RecentProject,
} from "../../features/projects/model/recents";
import {
  SearchableProjectPicker,
  type PickerMonos,
} from "../../features/projects/ui/SearchableProjectPicker";
import { useRailMonosPinned } from "../../features/settings/model/displayPrefs";
import type { SidebarTabId } from "../../features/settings/model/appearance";
import { MOD } from "../../platform/tauri/platform";
import { useLocale } from "../../shared/lib/locale";
import {
  Chatting,
  FileScript,
  GitBranch,
  Inbox,
  PanelLeft,
  Plus,
  Search,
  Settings,
  StickyNote,
  Zap,
} from "../../shared/ui/icons";
import {
  unreadBadge,
  unreadLabel,
  type MonoRailProps,
} from "./MonoRailSection";
import { useRailTooltip } from "./RailTooltip";
import { TAB_LABELS } from "./sidebarTabs";
import { IconButton } from "../../shared/ui/IconButton";
import { useProjectMenu } from "./useProjectMenu";

export type RemoveProjectHandler = (
  path: string,
  options: { purgeData: boolean },
) => void;

type SidebarTab = SidebarTabId;

const COMPACT_TAB_ICONS: Record<SidebarTab, typeof PanelLeft> = {
  sessions: Chatting,
  inbox: Inbox,
  files: FileScript,
  changes: GitBranch,
};

function SearchableProjectPickerWithMenu({
  onRemoveProject,
  onOpenNotificationSettings,
  ...pickerProps
}: Omit<
  ComponentProps<typeof SearchableProjectPicker>,
  "onProjectContextMenu" | "projectMenuActive"
> & {
  onRemoveProject?: RemoveProjectHandler;
  onOpenNotificationSettings?: (projectPath?: string) => void;
}) {
  const projectMenu = useProjectMenu({
    onRemoveProject,
    onOpenNotificationSettings,
  });
  return (
    <>
      <SearchableProjectPicker
        {...pickerProps}
        onProjectContextMenu={projectMenu.open}
        projectMenuActive={projectMenu.isActive}
      />
      {projectMenu.element}
    </>
  );
}

export function SidebarProjectPicker({
  cwd,
  recents,
  busy,
  onSelectProject,
  onOpenProject,
  onRemoveProject,
  onNew,
  onSearch,
  onOpenInbox,
  onOpenNotificationSettings,
  onOpenNotes,
  onOpenAutomations,
  searchActive = false,
  inboxActive = false,
  notesActive = false,
  automationsActive = false,
  inboxUnseen = false,
}: {
  cwd: string;
  recents: RecentProject[];
  busy: boolean;
  onSelectProject: (path: string) => void;
  onOpenProject?: () => void;
  onRemoveProject?: RemoveProjectHandler;
  onNew?: () => string | void;
  onSearch?: () => void;
  onOpenInbox?: () => void;
  onOpenNotificationSettings?: (projectPath?: string) => void;
  onOpenNotes?: () => void;
  onOpenAutomations?: () => void;
  searchActive?: boolean;
  inboxActive?: boolean;
  notesActive?: boolean;
  automationsActive?: boolean;
  inboxUnseen?: boolean;
}) {
  const { t } = useLocale();
  const [inboxMenu, setInboxMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const inboxTrigger = useRef<HTMLElement | null>(null);
  return (
    <div
      className="flex h-9 items-center gap-0.5 border-b border-stroke px-2"
      data-tauri-drag-region="deep"
    >
      <SearchableProjectPickerWithMenu
        cwd={cwd}
        recents={recents}
        busy={busy}
        className="flex-1"
        onSelectProject={onSelectProject}
        onOpenProject={onOpenProject}
        onRemoveProject={onRemoveProject}
        onOpenNotificationSettings={onOpenNotificationSettings}
      />
      <div className="ml-auto flex items-center">
        {onNew ? (
          <IconButton label={t("shell.title.new_session")} onClick={onNew}>
            <Plus className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onSearch ? (
          <IconButton
            label={`${t("shell.project.search")} (${MOD}K)`}
            active={searchActive}
            onClick={onSearch}
          >
            <Search className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onOpenInbox ? (
          <IconButton
            label={inboxUnseen ? t("shell.project.inbox_new") : t("shell.menu.inbox")}
            active={inboxActive}
            onClick={onOpenInbox}
            onOpenContextMenu={(x, y) => {
              inboxTrigger.current =
                document.activeElement instanceof HTMLElement
                  ? document.activeElement
                  : null;
              setInboxMenu({ x, y });
            }}
          >
            <span className="relative">
              <Inbox className="size-3.5" strokeWidth={1.75} />
              {inboxUnseen ? (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-accent"
                />
              ) : null}
            </span>
          </IconButton>
        ) : null}
        {onOpenNotes ? (
          <IconButton label={t("shell.sidebar.notes")} active={notesActive} onClick={onOpenNotes}>
            <StickyNote className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
        {onOpenAutomations ? (
          <IconButton
            label={t("shell.sidebar.automations")}
            active={automationsActive}
            onClick={onOpenAutomations}
          >
            <Zap className="size-3.5" strokeWidth={1.75} />
          </IconButton>
        ) : null}
      </div>
      {inboxMenu ? (
        <InboxNotificationMenu
          {...inboxMenu}
          projectPaths={[...collectRailProjects(recents, cwd).keys()]}
          onOpenSettings={onOpenNotificationSettings}
          onClose={() => {
            setInboxMenu(null);
            inboxTrigger.current?.focus();
          }}
        />
      ) : null}
    </div>
  );
}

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
  const [inboxMenu, setInboxMenu] = useState<{ x: number; y: number } | null>(
    null,
  );
  const inboxTrigger = useRef<HTMLElement | null>(null);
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
            <div
              role="group"
              aria-label={t("monos.rail.label")}
              data-compact-rail-monos
              className="flex flex-col items-center gap-1.5"
            >
              {monoItems.map((mono) => (
                <CompactRailMono
                  key={mono.id}
                  name={mono.name}
                  mascot={mono.mascot}
                  color={mono.color}
                  status={mono.status}
                  active={mono.id === monos.activeId}
                  unseen={
                    mono.id === monos.activeId
                      ? 0
                      : (monos.unseenCounts?.get(mono.id) ?? 0)
                  }
                  onClick={() => monos.onOpen(mono.id)}
                />
              ))}
            </div>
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
        <div
          role="tablist"
          aria-label={t("shell.sidebar.workspace")}
          aria-orientation="vertical"
          className="flex flex-col items-center gap-1.5"
        >
          {tabs.map((itemId) => (
            <CompactRailAction
              key={itemId}
              tab
              label={
                itemId === "changes"
                  ? changesLabel
                  : itemId === "sessions" && hasUnseenFinished
                    ? t("shell.sidebar.sessions_new_replies")
                    : t(TAB_LABELS[itemId])
              }
              tipLabel={t(TAB_LABELS[itemId])}
              diff={
                itemId === "changes"
                  ? { additions: changeAdditions, deletions: changeDeletions }
                  : undefined
              }
              icon={COMPACT_TAB_ICONS[itemId]}
              active={workspaceActive && tabShown && activeTab === itemId}
              dot={
                (itemId === "changes" && hasChanges) ||
                (itemId === "sessions" && hasUnseenFinished)
              }
              onClick={() => openWorkspaceTab(itemId)}
            />
          ))}
        </div>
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
          onOpenContextMenu={(x, y) => {
            inboxTrigger.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            setInboxMenu({ x, y });
          }}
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
      {inboxMenu ? (
        <InboxNotificationMenu
          {...inboxMenu}
          projectPaths={[...collectRailProjects(recents, cwd).keys()]}
          onOpenSettings={onOpenNotificationSettings}
          onClose={() => {
            setInboxMenu(null);
            inboxTrigger.current?.focus();
          }}
        />
      ) : null}
      {railTooltip.tooltip}
    </nav>
  );
}

function CompactRailMono({
  name,
  mascot,
  color,
  status,
  active,
  unseen,
  onClick,
}: {
  name: string;
  mascot: string;
  color: string;
  status: MonoStatus;
  active: boolean;
  /** Replies the user has not read. */
  unseen: number;
  onClick: () => void;
}) {
  const { t } = useLocale();
  const label = `${name}, ${t(MONO_STATUS_KEYS[status])}`;
  return (
    <button
      type="button"
      data-rail-tip={name}
      data-rail-tip-detail={
        unseen
          ? `${t(MONO_STATUS_KEYS[status])} · ${unreadLabel(unseen, t)}`
          : t(MONO_STATUS_KEYS[status])
      }
      aria-label={unseen ? `${label}, ${unreadLabel(unseen, t)}` : label}
      aria-current={active ? "true" : undefined}
      data-compact-rail-mono
      onClick={onClick}
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection"
          : "opacity-65 hover:bg-content/10 hover:opacity-100"
      }`}
    >
      <MonoRailMascot name={mascot} color={color} status={status} />
      {unseen ? (
        <span
          aria-hidden
          data-mono-unread={unseen}
          className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-background-base px-0.5 text-[9px] font-medium tabular-nums leading-none text-content/80 ring-1 ring-content/15"
        >
          {unreadBadge(unseen)}
        </span>
      ) : null}
    </button>
  );
}

function CompactRailAction({
  label,
  shortcut,
  tooltip = true,
  tipLabel = label,
  diff,
  icon: Icon,
  tab = false,
  active = false,
  dot = false,
  onClick,
  onOpenContextMenu,
}: {
  label: string;
  shortcut?: string;
  tooltip?: boolean;
  /** The tooltip's name, when the accessible label carries more. */
  tipLabel?: string;
  /** Colored +n -n beside the tooltip's name. */
  diff?: { additions: number; deletions: number };
  icon: typeof PanelLeft;
  tab?: boolean;
  active?: boolean;
  dot?: boolean;
  onClick?: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
}) {
  return (
    <button
      type="button"
      role={tab ? "tab" : undefined}
      data-rail-tip={tooltip ? tipLabel : undefined}
      data-rail-tip-detail={tooltip ? shortcut : undefined}
      data-rail-tip-additions={
        tooltip && diff?.additions ? diff.additions : undefined
      }
      data-rail-tip-deletions={
        tooltip && diff?.deletions ? diff.deletions : undefined
      }
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-selected={tab ? active : undefined}
      aria-pressed={tab ? undefined : active}
      disabled={!onClick}
      onClick={onClick}
      onContextMenu={
        onOpenContextMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              onOpenContextMenu(event.clientX, event.clientY);
            }
          : undefined
      }
      onKeyDown={
        onOpenContextMenu
          ? (event) => {
              if (
                event.key !== "ContextMenu" &&
                !(event.shiftKey && event.key === "F10")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              const rect = event.currentTarget.getBoundingClientRect();
              onOpenContextMenu(rect.right, rect.top);
            }
          : undefined
      }
      className={`relative grid size-8 shrink-0 place-items-center rounded-md active:scale-[0.97] ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-35`}
    >
      <Icon
        className={`size-4 ${dot ? "compact-rail-icon-with-dot" : ""}`}
        strokeWidth={1.75}
      />
      {dot ? (
        <span
          aria-hidden
          className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent"
        />
      ) : null}
    </button>
  );
}
