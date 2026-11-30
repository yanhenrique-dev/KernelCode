import type { ReactNode } from "react";

import { ListFilter, Search } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { MOD } from "../../platform/tauri/platform";
import {
  CurrentProjectIcon,
  useProjectLabel,
} from "../../features/projects/ui/CurrentProjectIcon";
import type { ProjectMenuFlyout } from "../../features/source-control/ui/SidebarWorktreeSwitcher";
import {
  pickerProjects,
  ProjectPickerPopover,
} from "../../features/projects/ui/SearchableProjectPicker";
import { projectPathBusy } from "./projectPathBusy";
import { SessionsHeaderButton, SidebarSectionLabel } from "./SidebarNavigation";
import { SidebarWorkspaceHeader } from "./SidebarWorkspaceHeader";
import { useSidebarRuntime } from "./SidebarRoot";

/** Builds the header row, tabs, project picker and filter affordances that sit
 * above the session list. */
export function useSidebarTopContent() {
  const { t } = useLocale();
  const runtime = useSidebarRuntime();
  const {
    inset,
    cwd,
    recents,
    busyProjectPaths,
    onSelectProject,
    onOpenProject,
    onRemoveProject,
    onNew,
    onSearch,
    onOpenInbox,
    onOpenNotificationSettings,
    notesEnabled,
    onOpenNotes,
    onOpenAutomations,
    searchActive,
    inboxActive,
    notesActive,
    automationsActive,
    inboxUnseen,
    headerProjectMenu,
    onOpenSettings,
    worktreeTabStats,
    onSelectWorkspace,
    workspaceSwitchPending,
    workspaceSwitchError,
    onGoToFile,
    slideRefs,
    visibleTabs,
    sortable,
    tab,
    changesLabel,
    hasChangeStats,
    changeAdditions,
    changeDeletions,
    onTabChange,
    filtersActive,
    filterMenu,
    onFilterButtonClick,
    remoteProject,
  } = runtime;

  const projectLabel = useProjectLabel(cwd);
  // The inset layout names the project here, with its settings and the
  // project and worktree pickers in a menu below it.
  const headerProject = inset
    ? {
        name: projectLabel,
        icon: (
          <CurrentProjectIcon
            cwd={cwd}
            busy={projectPathBusy(busyProjectPaths, cwd)}
            mascotClassName="size-4"
          />
        ),
        onOpenSettings,
        settingsShortcut: `${MOD},`,
        keepOpen: headerProjectMenu.isActive,
        // The right-click project menu, as a flyout level with its row.
        onOpenProjectSettings: (row: HTMLElement) => {
          const rect = row.getBoundingClientRect();
          headerProjectMenu.open(cwd, rect.right, rect.top - 8, row);
        },
        onContextMenu: (x: number, y: number, trigger: HTMLElement) =>
          headerProjectMenu.open(cwd, x, y, trigger),
        onCloseProjectSettings: headerProjectMenu.close,
        projectSettingsOpen: headerProjectMenu.isOpen,
        renderProjectPicker: onSelectProject
          ? ({ anchor, layer, attributes, onClose }: ProjectMenuFlyout) => (
              <ProjectPickerPopover
                anchor={anchor}
                flyout={{ layer, attributes }}
                projects={pickerProjects(recents, cwd)}
                currentProject={cwd}
                onDismiss={onClose}
                onSelectProject={onSelectProject}
                onOpenProject={onOpenProject}
                onProjectContextMenu={headerProjectMenu.open}
                projectMenuActive={headerProjectMenu.isActive}
              />
            )
          : undefined,
      }
    : undefined;

  const workspaceHeader = (
    <SidebarWorkspaceHeader
      inset={inset}
      cwd={cwd}
      headerProject={headerProject}
      remoteProject={remoteProject}
      worktreeTabStats={worktreeTabStats}
      onSelectWorkspace={onSelectWorkspace}
      workspaceSwitchPending={workspaceSwitchPending}
      workspaceSwitchError={workspaceSwitchError}
      projectLabel={projectLabel}
      onGoToFile={onGoToFile}
      projectMenu={headerProjectMenu.element}
      setSlideRef={(element) => {
        slideRefs.current[0] = element;
      }}
    />
  );

  const sessionsFilterButton = (
    <SessionsHeaderButton
      label={t("shell.filters.filter_sessions")}
      active={filtersActive}
      open={!!filterMenu}
      hasPopup
      onClick={onFilterButtonClick}
    >
      <ListFilter className="size-3" strokeWidth={1.75} />
    </SessionsHeaderButton>
  );
  // Stands in for the date labels when no loose session is listed, so the
  // filter stays reachable.
  const sessionsLabel = inset ? (
    <SidebarSectionLabel label={t("shell.sidebar.sessions")}>
      {sessionsFilterButton}
    </SidebarSectionLabel>
  ) : null;

  const sidebarTabs = {
    tabs: visibleTabs,
    activeTab: tab,
    sortable,
    changesLabel,
    hasChangeStats,
    changeAdditions,
    changeDeletions,
    onPick: onTabChange,
  };

  const picker = onSelectProject
    ? {
        cwd,
        recents,
        busy: projectPathBusy(busyProjectPaths, cwd),
        onSelectProject,
        onOpenProject,
        onRemoveProject,
        onNew,
        onSearch,
        onOpenInbox,
        onOpenNotificationSettings,
        onOpenNotes: notesEnabled ? onOpenNotes : undefined,
        onOpenAutomations,
        searchActive,
        inboxActive,
        notesActive,
        automationsActive,
        inboxUnseen,
      }
    : null;

  return {
    workspaceHeader,
    sessionsFilterButton,
    sessionsLabel,
    sidebarTabs,
    picker,
  };
}

/** The classic sidebar's session search field and filter button. */
export function SidebarSearchRow({
  sessionsFilterButton,
}: {
  sessionsFilterButton: ReactNode;
}) {
  const { t } = useLocale();
  const runtime = useSidebarRuntime();
  const { cwd, inset, tab, searchInputRef, searchQuery, setSearchQuery } =
    runtime;
  if (!(tab === "sessions" && cwd && cwd !== "~" && !inset)) return null;
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stroke px-2 transition-colors focus-within:border-accent/60">
      <div className="relative flex h-[30px] min-w-0 flex-1 items-center">
        <Search className="pointer-events-none absolute left-2 size-3 shrink-0 opacity-50" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          placeholder={t("shell.sidebar.search_conversations")}
          aria-label={t("shell.search.conversations")}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          onChange={(event) => setSearchQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            if (searchQuery) {
              setSearchQuery("");
            }
          }}
          className="h-full w-full min-w-0 bg-transparent py-0 pl-7 pr-2.5 text-[12px] text-content outline-none placeholder:text-content/45"
        />
      </div>
      {sessionsFilterButton}
    </div>
  );
}
