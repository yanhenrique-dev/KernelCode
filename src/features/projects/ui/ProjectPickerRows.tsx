import type { MouseEvent as ReactMouseEvent } from "react";
import { Check, Plus } from "../../../shared/ui/icons";
import { prettyParent } from "../../../shared/lib/paths";
import { useLocale } from "../../../shared/lib/locale";
import { ProjectLogoIcon } from "./ProjectLogoIcon";
import { ProjectMascot } from "./ProjectMascot";
import type { PickerMono, PickerMonos } from "./ProjectPickerTypes";
import type { PickerProjectView } from "./useProjectPickerResults";

const ROW_CLASS =
  "relative z-10 flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left";

function rowClass(active: boolean): string {
  return `${ROW_CLASS} ${
    active ? "text-content" : "text-content/75 hover:text-content"
  }`;
}

type MonoRowProps = {
  mono: PickerMono;
  index: number;
  active: boolean;
  current: boolean;
  onPick: () => void;
};

/** One Mono above the projects; the current one carries the check. */
export function PickerMonoRow({
  mono,
  index,
  active,
  current,
  onPick,
}: MonoRowProps) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      title={mono.name}
      data-picker-mono={mono.id}
      data-menu-row={index}
      data-menu-highlight={active ? "" : undefined}
      onClick={onPick}
      className={rowClass(active)}
    >
      <span className="grid size-4 shrink-0 place-items-center">
        {current ? (
          <Check aria-hidden className="size-3.5" strokeWidth={2} />
        ) : (
          <ProjectMascot
            project={mono.mascot}
            name={mono.mascot}
            color={mono.color}
            className="size-4"
          />
        )}
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
        {mono.name}
      </span>
      <span className="shrink-0 text-[11px] text-content/40">
        {t("picker.mono.badge")}
      </span>
    </button>
  );
}

type ProjectRowProps = {
  row: PickerProjectView;
  index: number;
  active: boolean;
  onPick: () => void;
  onContextMenu?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
};

/** One project row with its name and the slim parent path. */
export function PickerProjectRow({
  row,
  index,
  active,
  onPick,
  onContextMenu,
}: ProjectRowProps) {
  return (
    <button
      type="button"
      title={row.project.path}
      data-menu-row={index}
      data-menu-highlight={active ? "" : undefined}
      onClick={onPick}
      onContextMenu={onContextMenu}
      className={rowClass(active)}
    >
      <span className="grid size-4 shrink-0 place-items-center">
        {row.current ? (
          <Check aria-hidden className="size-3.5" strokeWidth={2} />
        ) : row.logo ? (
          <ProjectLogoIcon
            path={row.logo}
            className="size-4 rounded-sm"
            imageClassName="size-4"
          />
        ) : (
          <ProjectMascot
            project={row.seed}
            color={row.color}
            name={row.mascot}
            className="size-4"
          />
        )}
      </span>
      <span className="min-w-0 max-w-[calc(100%_-_36px)] shrink-0 truncate text-[13px] font-medium">
        {row.label}
      </span>
      <span className="min-w-0 max-w-28 flex-1 truncate font-mono text-[11px] text-content/40">
        {prettyParent(row.project.path)}
      </span>
    </button>
  );
}

export function PickerEmptyState({ message }: { message: string }) {
  return (
    <p className="px-2.5 py-5 text-center text-[12px] text-content/45">
      {message}
    </p>
  );
}

type FooterProps = {
  monos?: PickerMonos;
  onOpenProject?: () => void;
  onDismiss: () => void;
};

/** "New mono"/"New project" actions under the list. */
export function PickerFooterActions({
  monos,
  onOpenProject,
  onDismiss,
}: FooterProps) {
  const { t } = useLocale();
  return (
    <div className="shrink-0 border-t border-stroke p-1.5">
      {monos?.onCreate ? (
        <button
          type="button"
          onClick={() => {
            onDismiss();
            monos.onCreate?.();
          }}
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-content/75 hover:bg-content/8 hover:text-content"
        >
          <Plus aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{t("monos.rail.new")}</span>
        </button>
      ) : null}
      {onOpenProject ? (
        <button
          type="button"
          onClick={() => {
            onDismiss();
            onOpenProject();
          }}
          className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-content/75 hover:bg-content/8 hover:text-content"
        >
          <Plus aria-hidden className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{t("settings.project_picker.new_project")}</span>
        </button>
      ) : null}
    </div>
  );
}
