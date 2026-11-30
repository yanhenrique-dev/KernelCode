import { useRef, useState, type MouseEvent } from "react";
import { FolderPlus, Internet, Plus } from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { pathKey } from "../../shared/lib/paths";
import {
  sameProjectPath,
  type RecentProject,
} from "../../features/projects/model/recents";
import { Popover } from "../../shared/ui/Popover";
import { projectPathBusy } from "./projectPathBusy";
import {
  ProjectCard,
  type ProjectLook,
  type SortableHandle,
} from "./ProjectRailProjectItem";
import { openRemoteProject } from "./projectCardMeta";

/** The pinned or ungrouped project list under its section header. */
export function ProjectSection({
  label,
  items,
  muteStatuses,
  emptyLabel,
  onAdd,
  cwd,
  busy,
  statsEnabled,
  sortable,
  pinned,
  searchActive,
  onSelect,
  onTogglePin,
  onContextMenu,
  onOpenMenu,
  look,
}: {
  label: string;
  items: RecentProject[];
  muteStatuses: ReadonlyMap<string, string | null>;
  emptyLabel?: string;
  onAdd?: () => void;
  cwd: string;
  busy: Set<string>;
  statsEnabled: boolean;
  sortable: SortableHandle;
  pinned: boolean;
  searchActive: boolean;
  onSelect: (path: string) => void;
  onTogglePin: (path: string) => void;
  onContextMenu: (path: string, event: MouseEvent<HTMLElement>) => void;
  onOpenMenu: (path: string, x: number, y: number) => void;
  look: ProjectLook;
}) {
  return (
    <div className="shrink-0 mb-2">
      <ProjectSectionHeader label={label} onAdd={onAdd} />
      {items.length === 0 && emptyLabel ? (
        <p className="px-4 pb-1 text-[11px] leading-tight text-content/40">
          {emptyLabel}
        </p>
      ) : null}
      <div className="flex flex-col gap-px px-2">
        {items.map((item) => (
          <ProjectCard
            key={item.path}
            item={item}
            muteStatus={muteStatuses.get(pathKey(item.path)) ?? undefined}
            selected={!searchActive && sameProjectPath(item.path, cwd)}
            busy={isBusyPath(item.path, busy)}
            statsEnabled={statsEnabled}
            pinned={pinned}
            sortable={sortable}
            onSelect={onSelect}
            onTogglePin={onTogglePin}
            onContextMenu={onContextMenu}
            onOpenMenu={onOpenMenu}
            look={look}
          />
        ))}
      </div>
    </div>
  );
}

export function ProjectSectionHeader({
  label,
  onAdd,
  onAddGroup,
}: {
  label: string;
  onAdd?: () => void;
  onAddGroup?: (x: number, y: number) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex items-center gap-1 px-3 pb-1.5 pt-1">
      {/* As tall as the header buttons, so every section header matches. */}
      <span className="min-w-0 flex-1 truncate px-1 text-xs leading-5 text-content/50">
        {label}
      </span>
      {onAddGroup ? (
        <button
          type="button"
          title={t("shell.project.new_project_group")}
          aria-label={t("shell.project.new_project_group")}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            onAddGroup(rect.left, rect.bottom);
          }}
          className="grid size-5 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/8 hover:text-content"
        >
          <FolderPlus className="size-3.5" strokeWidth={1.75} />
        </button>
      ) : null}
      {onAdd ? <AddProjectButton onOpenFolder={onAdd} /> : null}
    </div>
  );
}

export function isBusyPath(path: string, busy: Set<string>): boolean {
  return projectPathBusy(busy, path);
}

/** Adds a folder on this computer, or one on a connected machine. */
function AddProjectButton({ onOpenFolder }: { onOpenFolder: () => void }) {
  const { t } = useLocale();
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-content/80 hover:bg-content/8 hover:text-content";
  return (
    <>
      <button
        ref={anchor}
        type="button"
        title={t("shell.project.open_project")}
        aria-label={t("shell.project.open_project")}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid size-5 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/8 hover:text-content aria-expanded:bg-content/8 aria-expanded:text-content"
      >
        <Plus className="size-3.5" strokeWidth={1.75} />
      </button>
      <Popover
        open={open}
        anchor={anchor}
        align="start"
        width={230}
        onDismiss={() => setOpen(false)}
        role="menu"
        aria-label={t("shell.project.open_project")}
        className="p-1"
      >
        <button
          type="button"
          role="menuitem"
          className={item}
          onClick={() => {
            setOpen(false);
            onOpenFolder();
          }}
        >
          <FolderPlus className="size-3.5 shrink-0" strokeWidth={1.75} />
          {t("shell.project.open_folder")}
        </button>
        <button
          type="button"
          role="menuitem"
          className={item}
          onClick={() => {
            setOpen(false);
            openRemoteProject();
          }}
        >
          <Internet className="size-3.5 shrink-0" strokeWidth={1.75} />
          {t("shell.project.open_folder_machine")}
        </button>
      </Popover>
    </>
  );
}
