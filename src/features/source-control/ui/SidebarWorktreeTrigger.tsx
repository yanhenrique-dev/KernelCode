import type { RefObject } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { ChevronDown, ChevronsUpDown, Loader } from "../../../shared/ui/icons";
import type { WorktreeFocus } from "../model/worktreeFocus";
import type {
  WorktreeSwitcherProject,
  WorktreeSwitcherTree,
} from "./sidebarWorktreeSwitcherTypes";

function BusyIcon({ creating }: { creating: boolean }) {
  const { t } = useLocale();
  return (
    <Loader
      aria-label={creating ? t("ws.creating") : t("ws.switching")}
      className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none text-content/45"
    />
  );
}

/** The project title button: names the project, shows the focused branch and
 * opens the project menu. */
export function SidebarWorktreeProjectTrigger({
  project,
  menuOpen,
  busy,
  creating,
  focus,
  focused,
  worktreeTitle,
  anchor,
  onOpenMenu,
  onClosePicker,
}: {
  project: WorktreeSwitcherProject;
  menuOpen: boolean;
  busy: boolean;
  creating: boolean;
  focus?: WorktreeFocus;
  focused?: WorktreeSwitcherTree;
  worktreeTitle: string;
  anchor: RefObject<HTMLButtonElement | null>;
  onOpenMenu: () => void;
  onClosePicker: () => void;
}) {
  const { t } = useLocale();
  return (
    <button
      ref={anchor}
      type="button"
      data-tauri-drag-region="false"
      data-project-menu
      aria-label={t("ws.menu_aria", { name: project.name })}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      aria-busy={busy}
      title={`${project.name}\n${worktreeTitle}`}
      onClick={() => {
        if (menuOpen) onClosePicker();
        else onOpenMenu();
      }}
      onContextMenu={
        project.onContextMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              onClosePicker();
              project.onContextMenu?.(
                event.clientX,
                event.clientY,
                event.currentTarget,
              );
            }
          : undefined
      }
      onKeyDown={(event) => {
        if (
          project.onContextMenu &&
          (event.key === "ContextMenu" ||
            (event.shiftKey && event.key === "F10"))
        ) {
          event.preventDefault();
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          onClosePicker();
          project.onContextMenu(rect.left, rect.bottom, event.currentTarget);
          return;
        }
        if (menuOpen || event.key !== "ArrowDown") return;
        event.preventDefault();
        onOpenMenu();
      }}
      className="-ml-1.5 flex h-7 min-w-0 max-w-full items-center gap-2 rounded-md px-1.5 text-[13px] font-semibold leading-tight hover:bg-content/8 aria-expanded:bg-content/8"
    >
      {project.icon}
      <span className="min-w-0 truncate">{project.name}</span>
      {focus ? (
        <span className="min-w-0 shrink-[2] truncate font-normal text-content/45">
          {focused?.branch ?? focus.branch ?? t("ws.detached_short")}
        </span>
      ) : null}
      {busy ? (
        <BusyIcon creating={creating} />
      ) : (
        <ChevronDown
          className="size-3.5 shrink-0 text-content/45"
          strokeWidth={1.75}
        />
      )}
    </button>
  );
}

/** The standalone title button used when there is no project menu around it. */
export function SidebarWorktreeTrigger({
  open,
  busy,
  creating,
  label,
  tooltip,
  anchor,
  onToggle,
  onOpen,
}: {
  open: boolean;
  busy: boolean;
  creating: boolean;
  label: string;
  tooltip: string;
  anchor: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const { t } = useLocale();
  return (
    <button
      ref={anchor}
      type="button"
      data-tauri-drag-region="false"
      aria-label={t("ws.switch_aria")}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-busy={busy}
      disabled={creating}
      title={tooltip}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (open || event.key !== "ArrowDown") return;
        event.preventDefault();
        onOpen();
      }}
      className="-ml-1.5 flex h-6.5 min-w-0 max-w-full items-center gap-2 rounded-md px-1.5 text-sm font-medium leading-tight hover:bg-content/8 aria-expanded:bg-content/8"
    >
      <span className="min-w-0 truncate">{label}</span>
      {busy ? (
        <BusyIcon creating={creating} />
      ) : (
        <ChevronsUpDown className="size-3.5 shrink-0 text-content/45" />
      )}
    </button>
  );
}
