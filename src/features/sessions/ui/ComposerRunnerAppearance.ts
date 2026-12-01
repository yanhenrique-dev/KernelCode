import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";

export type ComposerRunnerAppearance = {
  project: string;
  name: string | null;
  color: string;
};

export function composerRunnerAppearance(
  cwd: string,
): ComposerRunnerAppearance {
  const project = projectName(cwd);
  const key = projectKey(cwd);
  return {
    project,
    name: resolveTabGroupMascot(key, loadTabGroupMascots()),
    color: resolveTabGroupColor(
      key,
      loadTabGroupColors(),
      loadTabGroupCustomColors(),
      project,
    ),
  };
}
