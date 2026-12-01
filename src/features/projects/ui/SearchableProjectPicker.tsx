import { useRef, useState } from "react";
import {
  looksLikeProject,
  projectRailItems,
  sameProjectPath,
  type RecentProject,
} from "../model/recents";
import { ProjectPickerPopover } from "./ProjectPickerPopover";
import { ProjectPickerTrigger } from "./ProjectPickerTrigger";
import type { PickerMonos } from "./ProjectPickerTypes";

export type { PickerMono, PickerMonos } from "./ProjectPickerTypes";
export { ProjectPickerPopover } from "./ProjectPickerPopover";

type Props = {
  cwd: string;
  recents: RecentProject[];
  /** Project whose rail supplies the choices when it differs from `cwd`. */
  railCwd?: string;
  busy?: boolean;
  mode?: "switch" | "move";
  className?: string;
  buttonClassName?: string;
  appearance?: "ghost" | "filled";
  compact?: boolean;
  onSelectProject: (path: string) => void;
  onOpenProject?: () => void;
  /** Opens the project's context menu; the search input receives focus back. */
  onProjectContextMenu?: (
    path: string,
    x: number,
    y: number,
    trigger: HTMLElement | null,
  ) => void;
  /** Keeps the dropdown open while the project's context menu or its dialogs show. */
  projectMenuActive?: boolean;
  /** Lists Monos first, for the compact rail where they have no row of their own. */
  monos?: PickerMonos;
};

export function SearchableProjectPicker({
  cwd,
  recents,
  railCwd,
  busy = false,
  mode = "switch",
  className,
  buttonClassName,
  appearance = "ghost",
  compact = false,
  onSelectProject,
  onOpenProject,
  onProjectContextMenu,
  projectMenuActive = false,
  monos,
}: Props) {
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const orderedProjects = pickerProjects(recents, cwd, railCwd);
  const closePicker = () => setOpen(false);
  const openPicker = () => setOpen(true);

  return (
    <div
      ref={pickerRef}
      className={`relative flex h-full min-w-0 items-center${
        className ? ` ${className}` : ""
      }`}
    >
      <ProjectPickerTrigger
        cwd={cwd}
        busy={busy}
        mode={mode}
        compact={compact}
        appearance={appearance}
        buttonClassName={buttonClassName}
        monos={monos}
        open={open}
        onOpen={openPicker}
        onClose={closePicker}
      />
      {open ? (
        <ProjectPickerPopover
          anchor={pickerRef}
          projects={orderedProjects}
          currentProject={cwd}
          onDismiss={closePicker}
          onSelectProject={onSelectProject}
          onOpenProject={onOpenProject}
          onProjectContextMenu={onProjectContextMenu}
          projectMenuActive={projectMenuActive}
          monos={monos}
        />
      ) : null}
    </div>
  );
}

/** The rail's projects with the current one first, even when it is unlisted. */
export function pickerProjects(
  recents: RecentProject[],
  cwd: string,
  railCwd?: string,
): RecentProject[] {
  const railProjects = projectRailItems(recents, railCwd ?? cwd);
  const projects =
    looksLikeProject(cwd) &&
    !railProjects.some((item) => sameProjectPath(item.path, cwd))
      ? [{ path: cwd, openedAt: 0 }, ...railProjects]
      : railProjects;
  return [
    ...projects.filter((item) => sameProjectPath(item.path, cwd)),
    ...projects.filter((item) => !sameProjectPath(item.path, cwd)),
  ];
}
