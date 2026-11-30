import { type MouseEvent } from "react";
import {
  BellOff,
  Internet,
  MoreHorizontal,
  Pin,
  PinOff,
} from "../../shared/ui/icons";
import { useLocale } from "../../shared/lib/locale";
import { basename } from "../../platform/tauri/fs";
import { projectKey, projectName } from "../../shared/lib/paths";
import { useProjectDiffStats } from "../../features/source-control/hooks/useProjectDiffStats";
import { ProjectLogoIcon } from "../../features/projects/ui/ProjectLogoIcon";
import { ProjectMascot } from "../../features/projects/ui/ProjectMascot";
import {
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../features/workspace/model/tabGroups";
import type { RecentProject } from "../../features/projects/model/recents";
import type { useAnimatedReorder } from "../../shared/hooks/useAnimatedReorder";
import { Shimmer } from "../../shared/ui/Shimmer";
import {
  ProjectDiffStat,
  projectCardAriaLabel,
  projectCardTitle,
  useProjectRemote,
} from "./projectCardMeta";

export type SortableHandle = ReturnType<typeof useAnimatedReorder>;

/** Names and colours shared by a project's rail row and its group rows. */
export type ProjectLook = {
  groupLabels: Record<string, string>;
  groupColors: Record<string, number>;
  groupCustomColors: Record<string, string>;
  groupLogos: Record<string, string>;
  groupMascots: Record<string, string>;
};

export const railProjectNameClassName =
  "min-w-0 flex-1 truncate text-sm font-medium leading-tight";

type ProjectCardProps = {
  item: RecentProject;
  muteStatus?: string;
  selected: boolean;
  busy: boolean;
  statsEnabled: boolean;
  pinned: boolean;
  sortable: SortableHandle;
  onSelect: (path: string) => void;
  onTogglePin: (path: string) => void;
  onContextMenu: (path: string, event: MouseEvent<HTMLElement>) => void;
  onOpenMenu: (path: string, x: number, y: number) => void;
  look: ProjectLook;
};

/** One project row: logo or mascot, name, machine, stats, and quick actions. */
export function ProjectCard({
  item,
  muteStatus,
  selected,
  busy,
  statsEnabled,
  pinned,
  sortable,
  onSelect,
  onTogglePin,
  onContextMenu,
  onOpenMenu,
  look,
}: ProjectCardProps) {
  const { t } = useLocale();
  const fallbackName = basename(item.path);
  const key = projectKey(item.path);
  const seed = projectName(item.path);
  const name = resolveTabGroupLabel(key, look.groupLabels, fallbackName);
  const logoPath = resolveTabGroupLogo(key, look.groupLogos);
  const color = resolveTabGroupColor(
    key,
    look.groupColors,
    look.groupCustomColors,
    seed,
  );
  const diffEnabled = statsEnabled && Boolean(item.path) && item.path !== "~";
  const stats = useProjectDiffStats(item.path, diffEnabled);
  const files = stats?.files ?? 0;
  const additions = stats?.additions ?? 0;
  const deletions = stats?.deletions ?? 0;
  const hasChanges = files > 0 || additions > 0 || deletions > 0;
  const { remote, machine, online, connection } = useProjectRemote(
    item.path,
    t,
  );
  const cardTitle = projectCardTitle(
    t,
    remote
      ? t("shell.project.remote_path", {
          cwd: remote.cwd,
          machine: machine?.name ?? t("conn.another_machine"),
          connection,
        })
      : item.path,
    name,
    stats,
    busy,
  );
  const cardAriaLabel = projectCardAriaLabel(
    t,
    machine
      ? t("shell.project.project_on_machine", {
          project: name,
          machine: machine.name,
        })
      : name,
    stats,
    busy,
  );
  const labelClassName = machine
    ? "min-w-0 max-w-[75%] shrink-0 truncate text-sm font-medium leading-tight"
    : railProjectNameClassName;

  return (
    <div
      ref={(el) => sortable.setItemRef(item.path, el)}
      data-selected={selected || undefined}
      className={`reorder-item project-reorder-item group relative flex touch-none items-stretch rounded-md px-2 h-8 ${
        selected ? "bg-selection-strong text-content" : "opacity-65"
      } cursor-default`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if ((event.target as HTMLElement | null)?.closest("[data-no-drag]")) {
          return;
        }
        sortable.onItemPointerDown(item.path, event);
      }}
      onClick={(event) => {
        if ((event.target as HTMLElement | null)?.closest("[data-no-drag]")) {
          return;
        }
        if (sortable.consumeClick()) return;
        onSelect(item.path);
      }}
      onContextMenu={(event) => onContextMenu(item.path, event)}
      onKeyDown={(event) => {
        if (
          event.key !== "ContextMenu" &&
          !(event.shiftKey && event.key === "F10")
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpenMenu(item.path, rect.left, rect.bottom);
      }}
    >
      <button
        type="button"
        title={muteStatus ? `${cardTitle}\n${muteStatus}` : cardTitle}
        aria-label={
          muteStatus ? `${cardAriaLabel}, ${muteStatus}` : cardAriaLabel
        }
        aria-current={selected ? "true" : undefined}
        className="flex min-w-0 flex-1 cursor-default items-center gap-2 text-left transition-[padding] duration-150 motion-reduce:transition-none group-hover:pr-6 group-has-[button:focus-visible]:pr-6"
      >
        <div className="project-card-logo grid size-4 shrink-0 place-items-center transition-opacity group-hover:opacity-0">
          {logoPath && !busy ? (
            <ProjectLogoIcon
              path={logoPath}
              className="size-4 rounded-sm"
              imageClassName="size-4"
            />
          ) : (
            <ProjectMascot
              project={seed}
              color={color}
              name={resolveTabGroupMascot(key, look.groupMascots)}
              className="size-4"
              active={busy}
            />
          )}
        </div>
        {busy ? (
          <Shimmer as="span" duration={1.4} className={labelClassName}>
            {name}
          </Shimmer>
        ) : (
          <span className={labelClassName}>{name}</span>
        )}
        {machine ? (
          <span className="min-w-0 flex-1 truncate text-[11px] leading-tight text-content/45">
            {machine.name}
          </span>
        ) : null}
        {hasChanges ? (
          <span className="project-card-stats shrink-0 group-hover:hidden group-has-[button:focus-visible]:hidden">
            <ProjectDiffStat additions={additions} deletions={deletions} />
          </span>
        ) : null}
        {remote ? (
          <span
            role="img"
            aria-label={connection}
            className="relative grid size-4 shrink-0 place-items-center text-content/45"
          >
            <Internet
              className="size-3"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span
              aria-hidden="true"
              className={`absolute right-0 bottom-0 size-1.5 rounded-full ring-1 ring-background-base ${
                online ? "bg-emerald-400" : "bg-content/35"
              }`}
            />
          </span>
        ) : null}
        {muteStatus ? (
          <span
            role="img"
            aria-label={muteStatus}
            title={muteStatus}
            className="grid size-4 shrink-0 place-items-center text-amber-400"
          >
            <BellOff
              className="size-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </span>
        ) : null}
      </button>
      <button
        type="button"
        data-no-drag
        title={t("shell.project.project_options")}
        aria-label={t("shell.project.project_options")}
        aria-haspopup="menu"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          const rect = event.currentTarget.getBoundingClientRect();
          onOpenMenu(
            item.path,
            event.detail === 0 ? rect.left : event.clientX,
            event.detail === 0 ? rect.bottom : event.clientY,
          );
        }}
        className="absolute right-1 top-1/2 hidden size-6 -translate-y-1/2 place-items-center rounded-md text-content/55 hover:bg-content/8 hover:text-content group-hover:grid group-has-[button:focus-visible]:grid"
      >
        <MoreHorizontal className="size-4" strokeWidth={1.75} />
      </button>
      <button
        type="button"
        data-no-drag
        title={pinned ? t("shell.project.unpin") : t("shell.project.pin")}
        aria-label={pinned ? t("shell.project.unpin") : t("shell.project.pin")}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onTogglePin(item.path);
        }}
        className="absolute left-2 top-1/2 grid size-4 -translate-y-1/2 place-items-center rounded-sm text-content/55 opacity-0 pointer-events-none transition-opacity hover:text-content group-hover:pointer-events-auto group-hover:opacity-100 group-has-[button:focus-visible]:pointer-events-auto group-has-[button:focus-visible]:opacity-100"
      >
        {pinned ? (
          <PinOff className="size-3.5" strokeWidth={1.75} />
        ) : (
          <Pin className="size-3.5" strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
}
