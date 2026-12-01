import { SidebarWorktreeMenu } from "./SidebarWorktreeMenu";
import { SidebarWorktreePicker } from "./SidebarWorktreePicker";
import {
  SidebarWorktreeProjectTrigger,
  SidebarWorktreeTrigger,
} from "./SidebarWorktreeTrigger";
import { useSidebarWorktreeSwitcher } from "./useSidebarWorktreeSwitcher";
import type { WorktreeSwitcherProject } from "./sidebarWorktreeSwitcherTypes";
import { createWorktree } from "../model/worktrees";
import type { WorktreeFocus } from "../model/worktreeFocus";

export type {
  ProjectMenuFlyout,
  WorktreeSwitcherProject,
} from "./sidebarWorktreeSwitcherTypes";

/** The sidebar title. Picking a worktree narrows the sidebar, and the
 * sessions opened from it, to that working copy and names it here. */
export function SidebarWorktreeSwitcher({
  cwd,
  tabStats,
  onSelect,
  pending = false,
  switchError,
  project,
  worktrees: worktreesEnabled = true,
}: {
  cwd: string;
  project?: WorktreeSwitcherProject;
  /** Off for projects without local Git, such as remote ones: the project
   * menu then has no worktree submenu. */
  worktrees?: boolean;
  onSelect?: (focus?: WorktreeFocus) => void;
  pending?: boolean;
  switchError?: string;
  /** Open tabs per worktree path key; hidden worktrees can still hold some. */
  tabStats?: ReadonlyMap<string, { tabs: number; busy: boolean }>;
}) {
  const switcher = useSidebarWorktreeSwitcher({
    cwd,
    project,
    worktrees: worktreesEnabled,
    createWorktree,
    onSelect,
    pending,
    switchError,
  });
  const busy = pending || switcher.creating;
  return (
    <>
      {project ? (
        <SidebarWorktreeProjectTrigger
          project={project}
          menuOpen={switcher.menuOpen}
          busy={busy}
          creating={switcher.creating}
          focus={switcher.focus}
          focused={switcher.focused}
          worktreeTitle={switcher.worktreeTitle}
          anchor={switcher.anchor}
          onOpenMenu={switcher.openMenu}
          onClosePicker={switcher.closePicker}
        />
      ) : (
        <SidebarWorktreeTrigger
          open={switcher.open}
          busy={busy}
          creating={switcher.creating}
          label={switcher.title}
          tooltip={switcher.worktreeTitle}
          anchor={switcher.anchor}
          onToggle={switcher.togglePicker}
          onOpen={switcher.openPicker}
        />
      )}
      {project ? (
        <SidebarWorktreeMenu
          project={project}
          menuOpen={switcher.menuOpen}
          pickerOpen={switcher.open}
          projectPickerOpen={switcher.projectPickerOpen}
          worktreesEnabled={worktreesEnabled}
          query={switcher.query}
          focus={switcher.focus}
          focused={switcher.focused}
          main={switcher.main}
          worktreeTitle={switcher.worktreeTitle}
          anchor={switcher.anchor}
          worktreeRow={switcher.worktreeRow}
          projectRow={switcher.projectRow}
          projectSettingsRow={switcher.projectSettingsRow}
          onClosePicker={switcher.closePicker}
          onDismiss={switcher.dismissPicker}
          onOpenPicker={switcher.openPicker}
          onOpenProjectPicker={switcher.openProjectPicker}
          onCollapseForSettings={switcher.collapseForSettings}
          onOpenSettings={switcher.openSettings}
          onOpenProjectSettings={switcher.openProjectSettings}
        />
      ) : null}
      <SidebarWorktreePicker
        open={switcher.open && (!project || switcher.menuOpen)}
        nested={project != null}
        anchor={switcher.anchor}
        worktreeAnchor={switcher.worktreeRow}
        searchRef={switcher.search}
        activeOptionRef={switcher.activeOption}
        query={switcher.query}
        creating={switcher.creating}
        hasData={!!switcher.data}
        rows={switcher.rows}
        activeIndex={switcher.activeIndex}
        canCreate={switcher.canCreate}
        createName={switcher.createName}
        focus={switcher.focus}
        tabStats={tabStats}
        creationError={switcher.creationError}
        switchError={switchError}
        error={switcher.error}
        onQueryChange={switcher.changeQuery}
        onActiveChange={switcher.changeActive}
        onPick={switcher.pick}
        onCreate={switcher.create}
        onDismiss={switcher.dismissPicker}
      />
    </>
  );
}
