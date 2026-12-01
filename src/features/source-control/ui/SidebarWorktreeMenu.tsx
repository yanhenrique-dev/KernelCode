import type { RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { LAYER } from "../../../shared/lib/layers";
import { Popover } from "../../../shared/ui/Popover";
import {
  ChevronRight,
  Folder,
  FolderTree,
  Settings,
  SlidersHorizontal,
} from "../../../shared/ui/icons";
import type { WorktreeFocus } from "../model/worktreeFocus";
import type {
  WorktreeSwitcherProject,
  WorktreeSwitcherTree,
} from "./sidebarWorktreeSwitcherTypes";

/** Clicks inside the project menu or its flyouts are not outside. */
const PROJECT_MENU = "[data-project-menu]";

/** The project menu: the worktree picker row, the project picker and settings
 * rows, and the flyouts those rows open beside the menu. */
export function SidebarWorktreeMenu({
  project,
  menuOpen,
  pickerOpen,
  projectPickerOpen,
  worktreesEnabled,
  query,
  focus,
  focused,
  main,
  worktreeTitle,
  anchor,
  worktreeRow,
  projectRow,
  projectSettingsRow,
  onClosePicker,
  onDismiss,
  onOpenPicker,
  onOpenProjectPicker,
  onCollapseForSettings,
  onOpenSettings,
  onOpenProjectSettings,
}: {
  project: WorktreeSwitcherProject;
  menuOpen: boolean;
  pickerOpen: boolean;
  projectPickerOpen: boolean;
  worktreesEnabled: boolean;
  query: string;
  focus?: WorktreeFocus;
  focused?: WorktreeSwitcherTree;
  main?: WorktreeSwitcherTree;
  worktreeTitle: string;
  anchor: RefObject<HTMLButtonElement | null>;
  worktreeRow: RefObject<HTMLButtonElement | null>;
  projectRow: RefObject<HTMLButtonElement | null>;
  projectSettingsRow: RefObject<HTMLButtonElement | null>;
  onClosePicker: () => void;
  onDismiss: () => void;
  onOpenPicker: () => void;
  onOpenProjectPicker: (closeSettings?: boolean) => void;
  onCollapseForSettings: () => void;
  onOpenSettings: () => void;
  onOpenProjectSettings: () => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <Popover
        open={menuOpen}
        anchor={anchor}
        side="bottom"
        align="start"
        width={240}
        constrainHeight={false}
        autoFocus
        ignore={PROJECT_MENU}
        onDismiss={project.keepOpen ? undefined : onDismiss}
        role="menu"
        aria-label={t("ws.menu_aria", { name: project.name })}
        data-project-menu
        className="flex flex-col p-1"
      >
        {worktreesEnabled ? (
          <button
            ref={worktreeRow}
            type="button"
            role="menuitem"
            aria-haspopup="dialog"
            aria-expanded={pickerOpen}
            title={worktreeTitle}
            onMouseEnter={() => {
              if (!pickerOpen) onOpenPicker();
            }}
            onClick={() => {
              if (!pickerOpen) onOpenPicker();
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight") return;
              event.preventDefault();
              if (!pickerOpen) onOpenPicker();
            }}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] hover:bg-content/8 ${
              pickerOpen ? "bg-content/8" : ""
            }`}
          >
            <FolderTree
              className="size-4 shrink-0 text-content/55"
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">
              {t("ws.switch_worktree")}
            </span>
            <span className="min-w-0 max-w-24 shrink truncate text-[11px] text-content/40">
              {focus
                ? (focused?.branch ?? focus.branch ?? t("ws.detached_short"))
                : (main?.branch ?? "")}
            </span>
            <ChevronRight
              className="size-3.5 shrink-0 text-content/40"
              strokeWidth={1.75}
            />
          </button>
        ) : null}
        {/* The project's own rows sit together under the worktree. */}
        {worktreesEnabled &&
        (project.renderProjectPicker ||
          project.onOpenProjectSettings ||
          project.onOpenSettings) ? (
          <div className="mx-2 my-1 h-px bg-stroke" />
        ) : null}
        {project.renderProjectPicker ? (
          <button
            ref={projectRow}
            type="button"
            role="menuitem"
            aria-haspopup="dialog"
            aria-expanded={projectPickerOpen}
            onMouseEnter={() => {
              if (query) return;
              onOpenProjectPicker();
            }}
            onClick={() => {
              onOpenProjectPicker();
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight") return;
              event.preventDefault();
              onOpenProjectPicker(false);
            }}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] hover:bg-content/8 ${
              projectPickerOpen ? "bg-content/8" : ""
            }`}
          >
            <Folder
              className="size-4 shrink-0 text-content/55"
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">
              {t("picker.project.switch_action")}
            </span>
            <ChevronRight
              className="size-3.5 shrink-0 text-content/40"
              strokeWidth={1.75}
            />
          </button>
        ) : null}
        {project.onOpenProjectSettings ? (
          <button
            ref={projectSettingsRow}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={!!project.projectSettingsOpen}
            onMouseEnter={onOpenProjectSettings}
            onClick={onOpenProjectSettings}
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight") return;
              event.preventDefault();
              onOpenProjectSettings();
            }}
            className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] hover:bg-content/8 ${
              project.projectSettingsOpen ? "bg-content/8" : ""
            }`}
          >
            <SlidersHorizontal
              className="size-4 shrink-0 text-content/55"
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">
              {t("ws.project_settings")}
            </span>
            <ChevronRight
              className="size-3.5 shrink-0 text-content/40"
              strokeWidth={1.75}
            />
          </button>
        ) : null}
        {project.onOpenSettings ? (
          <button
            type="button"
            role="menuitem"
            onMouseEnter={onCollapseForSettings}
            onClick={onOpenSettings}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] hover:bg-content/8"
          >
            <Settings
              className="size-4 shrink-0 text-content/55"
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">
              {t("shell.title.settings")}
            </span>
            {project.settingsShortcut ? (
              <span className="shrink-0 text-[11px] text-content/40">
                {project.settingsShortcut}
              </span>
            ) : null}
          </button>
        ) : null}
      </Popover>
      {project.renderProjectPicker && menuOpen && projectPickerOpen
        ? project.renderProjectPicker({
            anchor: projectRow,
            layer: LAYER.submenu,
            attributes: { "data-project-menu": true },
            onClose: onClosePicker,
          })
        : null}
    </>
  );
}
