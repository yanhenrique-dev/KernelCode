import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { pathKey, projectName } from "../../../shared/lib/paths";
import { Globe } from "../../../shared/ui/icons";
import {
  getHarnessAvailabilitySnapshot,
  probeHarnessAvailability,
  subscribeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import { enforceHarnessIdleLimit } from "../../../integrations/harness/core/registry";
import {
  getCatalogVersion,
  subscribeCatalog,
} from "../../sessions/model/catalog";
import {
  defaultModelId,
  firstEnabledHarness,
  getModelSnapshot,
  loadDefaultModels,
  loadHiddenPickerProviders,
  loadLastModelChoice,
  saveDefaultModel,
  saveLastModelChoice,
  savePickerProviderVisible,
  subscribeModels,
} from "../../sessions/model/models";
import {
  looksLikeProject,
  type RecentProject,
} from "../../projects/model/recents";
import type { HarnessId } from "../../sessions/model/session";
import {
  loadProjectProviderSettings,
  projectProvidersRevision,
  setProjectDefaultModel,
  setProjectDefaultProvider,
  setProjectProviderHidden,
  subscribeProjectProviders,
} from "../../sessions/model/projectProviders";
import {
  loadIdleAgentLimit,
  saveIdleAgentLimit,
  IDLE_AGENT_LIMITS,
  type IdleAgentLimit,
} from "../model/settings";
import { ProjectScopeIcon } from "./ProviderScopeIcon";
import { GLOBAL_PROVIDER_SCOPE } from "./providerPresentation";

/**
 * Owns the provider page's scope, selection and persistence. The sections only
 * render the values and call the handlers returned here.
 */
export function useProvidersPageState({
  cwd,
  recents,
}: {
  cwd?: string;
  recents?: RecentProject[];
}) {
  const { t } = useLocale();
  useSyncExternalStore(subscribeModels, getModelSnapshot, getModelSnapshot);
  useSyncExternalStore(
    subscribeCatalog,
    getCatalogVersion,
    getCatalogVersion,
  );
  useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  const [choice, setChoice] = useState(loadLastModelChoice);
  const [defaultModels, setDefaultModels] = useState(loadDefaultModels);
  const [idleAgentLimit, setIdleAgentLimit] =
    useState<IdleAgentLimit>(loadIdleAgentLimit);
  const [scope, setScope] = useState<string>(GLOBAL_PROVIDER_SCOPE);
  const [hiddenGlobally, setHiddenGlobally] = useState(
    loadHiddenPickerProviders,
  );

  const scopeOptions = useMemo(() => {
    const options: { value: string; label: string; icon?: ReactNode }[] = [
      {
        value: GLOBAL_PROVIDER_SCOPE,
        label: t("settings.providers.scope.global"),
        icon: (
          <Globe
            aria-hidden
            className="size-3.5 shrink-0 text-content/60"
            strokeWidth={1.75}
          />
        ),
      },
    ];
    const seen = new Set<string>();
    for (const path of [cwd, ...(recents ?? []).map((entry) => entry.path)]) {
      if (!path || !looksLikeProject(path)) continue;
      const key = pathKey(path);
      if (seen.has(key)) continue;
      seen.add(key);
      options.push({
        value: path,
        label: projectName(path),
        icon: <ProjectScopeIcon path={path} />,
      });
    }
    return options;
  }, [cwd, recents, t]);

  const project = scope === GLOBAL_PROVIDER_SCOPE ? null : scope;
  const projectSettings = project ? loadProjectProviderSettings(project) : {};
  // A project without overrides inherits the global default provider, the same
  // way `defaultSessionChoice` resolves it for new conversations.
  const effectiveDefaultHarness = project
    ? firstEnabledHarness(
        project,
        projectSettings.defaultHarness ?? choice?.harness ?? "opencode",
      )
    : firstEnabledHarness(undefined, choice?.harness ?? "opencode");

  useEffect(() => {
    void probeHarnessAvailability();
  }, []);

  useEffect(() => {
    if (!scopeOptions.some((option) => option.value === scope)) {
      setScope(GLOBAL_PROVIDER_SCOPE);
    }
  }, [scope, scopeOptions]);

  const onIdleAgentLimit = (next: string) => {
    const limit = IDLE_AGENT_LIMITS.find((entry) => String(entry) === next);
    if (limit === undefined) return;
    saveIdleAgentLimit(limit);
    setIdleAgentLimit(limit);
    // A lower limit takes effect now, not at the next finished turn.
    enforceHarnessIdleLimit();
  };

  const onModelChange = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultModel(project, harness, model);
      return;
    }
    saveDefaultModel(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    if (choice?.harness === harness) {
      saveLastModelChoice(harness, model);
      setChoice({ harness, model });
    }
  };

  const onDefault = (harness: HarnessId, model: string) => {
    if (project) {
      setProjectDefaultProvider(project, harness, model);
      return;
    }
    saveLastModelChoice(harness, model);
    setDefaultModels((prev) => ({ ...prev, [harness]: model }));
    setChoice({ harness, model });
  };

  const onPickerVisible = (harness: HarnessId, visible: boolean) => {
    if (project) {
      setProjectProviderHidden(project, harness, !visible);
      return;
    }
    savePickerProviderVisible(harness, visible);
    setHiddenGlobally((prev) =>
      visible
        ? prev.filter((id) => id !== harness)
        : [...new Set([...prev, harness])],
    );
  };

  const selectedModelFor = (harness: HarnessId): string =>
    project
      ? (projectSettings.models?.[harness] ??
        (projectSettings.defaultHarness === harness
          ? projectSettings.defaultModel
          : undefined) ??
        defaultModels[harness] ??
        (choice?.harness === harness ? choice.model : defaultModelId(harness)))
      : (defaultModels[harness] ??
        (choice?.harness === harness ? choice.model : defaultModelId(harness)));

  const isDefaultHarness = (harness: HarnessId): boolean =>
    effectiveDefaultHarness === harness;

  return {
    scope,
    setScope,
    scopeOptions,
    project,
    projectSettings,
    effectiveDefaultHarness,
    hiddenGlobally,
    idleAgentLimit,
    onIdleAgentLimit,
    onModelChange,
    onDefault,
    onPickerVisible,
    selectedModelFor,
    isDefaultHarness,
  };
}

export type ProvidersPageState = ReturnType<typeof useProvidersPageState>;
