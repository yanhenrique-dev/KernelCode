import { useTabGroupLogos } from "../hooks/useTabGroupLogos";
import { useProjectAppearance } from "../hooks/useProjectAppearance";
import { basename, projectKey, projectName } from "../../../shared/lib/paths";
import { sameProjectPath, type RecentProject } from "../model/recents";
import {
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupLogo,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import type { PickerMonos } from "./ProjectPickerTypes";

/** A project row with its rail name, icon and highlight already resolved. */
export type PickerProjectView = {
  project: RecentProject;
  current: boolean;
  seed: string;
  label: string;
  logo: string | null;
  color: string;
  mascot: string | null;
};

type Args = {
  projects: readonly RecentProject[];
  currentProject?: string;
  monos?: PickerMonos;
  query: string;
};

/** Search and appearance for the picker rows; no DOM and no selection state. */
export function useProjectPickerResults({
  projects,
  currentProject,
  monos,
  query,
}: Args) {
  const { groupLabels, groupColors, groupCustomColors, groupMascots } =
    useProjectAppearance();
  const groupLogos = useTabGroupLogos();
  const activeMono = monos?.items.find((mono) => mono.id === monos.activeId);
  // With a Mono open, no project is current: each one is a way back.
  const isCurrent = (path: string) =>
    !activeMono &&
    currentProject != null &&
    sameProjectPath(path, currentProject);
  // Locale-independent folding: a picker search must not depend on the
  // system locale (Turkish dotted I, for one) to find a typed name.
  const normalizedQuery = query.trim().toLowerCase();
  const filteredMonos = (monos?.items ?? []).filter((mono) =>
    mono.name.toLowerCase().includes(normalizedQuery),
  );
  const matchingProjects = normalizedQuery
    ? projects.filter((item) => {
        const itemKey = projectKey(item.path);
        const itemLabel = resolveTabGroupLabel(
          itemKey,
          groupLabels,
          basename(item.path) || projectName(item.path),
        );
        return `${itemLabel}\n${item.path}`
          .toLowerCase()
          .includes(normalizedQuery);
      })
    : projects;
  const projectRows: PickerProjectView[] = matchingProjects.map((item) => {
    const itemKey = projectKey(item.path);
    const itemSeed = projectName(item.path);
    return {
      project: item,
      current: isCurrent(item.path),
      seed: itemSeed,
      label: resolveTabGroupLabel(
        itemKey,
        groupLabels,
        basename(item.path) || itemSeed,
      ),
      logo: resolveTabGroupLogo(itemKey, groupLogos),
      color: resolveTabGroupColor(
        itemKey,
        groupColors,
        groupCustomColors,
        itemSeed,
      ),
      mascot: resolveTabGroupMascot(itemKey, groupMascots),
    };
  });

  return {
    activeMono,
    isCurrent,
    filteredMonos,
    projectRows,
  };
}
