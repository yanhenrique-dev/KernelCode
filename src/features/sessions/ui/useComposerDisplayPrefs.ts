import { useSyncExternalStore } from "react";
import { projectKey } from "../../../shared/lib/paths";
import { useTabGroupLogos } from "../../projects/hooks/useTabGroupLogos";
import { useComposerAutocorrect } from "../../settings/model/displayPrefs";
import {
  INSET_LAYOUT_DEFAULT,
  loadInsetLayout,
  subscribeInsetLayout,
} from "../../settings/model/appearance";
import {
  MODEL_CONTROLS_DEFAULT,
  loadComposerRunner,
  loadModelControls,
  subscribeComposerRunner,
  subscribeModelControls,
} from "../../settings/model/settings";
import { resolveTabGroupLogo } from "../../workspace/model/tabGroups";

/** Appearance and model-control preferences the composer reads each render. */
export function useComposerDisplayPrefs(cwd: string) {
  const insetLayout = useSyncExternalStore(
    subscribeInsetLayout,
    loadInsetLayout,
    () => INSET_LAYOUT_DEFAULT,
  );
  const modelControls = useSyncExternalStore(
    subscribeModelControls,
    loadModelControls,
    () => MODEL_CONTROLS_DEFAULT,
  );
  const runnerEnabled = useSyncExternalStore(
    subscribeComposerRunner,
    loadComposerRunner,
  );
  const autocorrect = useComposerAutocorrect();
  const groupLogos = useTabGroupLogos();
  const projectLogoPath = resolveTabGroupLogo(projectKey(cwd), groupLogos);

  return {
    insetLayout,
    controlsBeside: modelControls === "beside",
    runnerEnabled,
    autocorrect,
    projectLogoPath,
  };
}
