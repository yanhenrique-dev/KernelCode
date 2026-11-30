import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getModelSnapshot,
  getPickerVisibilitySnapshot,
  hasLiveCatalog,
  loadRecentModelChoices,
  recentPickerModels,
  subscribeModels,
  subscribePickerVisibility,
  visibleModelProviders,
  type AgentModel,
} from "../model/models";
import {
  isProviderHidden,
  projectProvidersRevision,
  subscribeProjectProviders,
} from "../model/projectProviders";
import {
  getHarnessAvailabilitySnapshot,
  subscribeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import { catalogStatus } from "../model/catalog";
import { useModelSource, type ModelSource } from "./modelSource";
import { useModelFavorites } from "./useModelFavorites";
import type { HarnessId } from "../model/session";

/** Models for the right-click quick menu, loaded fresh from storage. */
export function recentModelsForPicker(
  current: AgentModel,
  source: ModelSource,
  visible: readonly HarnessId[],
): AgentModel[] {
  return recentPickerModels(
    current,
    loadRecentModelChoices(),
    (id) => source.find(id),
    visible,
  );
}

/**
 * Live catalog, provider availability, and favorites/recents for the picker.
 * `refresh` reads the latest source from a ref: a remote source is rebuilt
 * whenever its catalog arrives, and depending on it directly would loop.
 */
export function useModelPickerCatalog(options: {
  harness: HarnessId;
  model: string;
  project?: string;
  allowedHarnesses?: readonly HarnessId[];
}) {
  const { harness, model, project, allowedHarnesses } = options;
  const source = useModelSource();
  // `subscribeModels`/`getModelSnapshot` are aliases of the catalog store, so
  // one subscription refreshes both the list and the status-derived notice.
  const catalogVersion = useSyncExternalStore(
    subscribeModels,
    getModelSnapshot,
    getModelSnapshot,
  );
  const catalogFailed =
    !source.id &&
    !hasLiveCatalog(harness) &&
    catalogStatus(harness).state === "failed";
  const availabilityVersion = useSyncExternalStore(
    subscribeHarnessAvailability,
    getHarnessAvailabilitySnapshot,
    getHarnessAvailabilitySnapshot,
  );
  const visibilityVersion = useSyncExternalStore(
    subscribePickerVisibility,
    getPickerVisibilitySnapshot,
    getPickerVisibilitySnapshot,
  );
  const projectVersion = useSyncExternalStore(
    subscribeProjectProviders,
    projectProvidersRevision,
    projectProvidersRevision,
  );
  const { favorites, toggleFavorite, reloadFavorites } = useModelFavorites();
  const [recentsVersion, setRecentsVersion] = useState(0);

  const current = source.resolve(harness, model);
  const currentRef = useRef<AgentModel | null>(null);
  currentRef.current = current;

  const pickerHarnesses = useMemo(() => {
    void availabilityVersion;
    void visibilityVersion;
    void projectVersion;
    return visibleModelProviders({
      allowed: allowedHarnesses,
      available: (id) => source.available(id),
      probed: source.probed(),
      hidden: (id) => isProviderHidden(project, id),
    });
  }, [
    source,
    allowedHarnesses,
    availabilityVersion,
    visibilityVersion,
    projectVersion,
    project,
  ]);

  const visibleModels = useMemo(() => {
    void catalogVersion;
    const pool: AgentModel[] = [];
    const seen = new Set<string>();
    for (const harness of pickerHarnesses) {
      for (const item of source.modelsFor(harness)) {
        // A model slug is only unique inside its upstream provider: OpenCode
        // lists `hy4-flash-free` (and others) under both `opencode` and
        // `opencode-go`. Key the de-dupe by provider too, so the second
        // account's entry cannot be swallowed by the first one's.
        const key = `${item.harness}\0${item.provider?.id ?? ""}\0${item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pool.push(item);
      }
    }
    return pool;
  }, [source, catalogVersion, pickerHarnesses]);

  const visibleFavorites = useMemo(() => {
    void catalogVersion;
    return favorites
      .map((id) => source.find(id))
      .filter(
        (item): item is AgentModel =>
          item != null && pickerHarnesses.includes(item.harness),
      );
  }, [source, catalogVersion, favorites, pickerHarnesses]);

  const visibleRecents = useMemo(() => {
    void recentsVersion;
    return recentModelsForPicker(current, source, pickerHarnesses);
  }, [source, current, pickerHarnesses, recentsVersion]);

  const sourceRef = useRef(source);
  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  const refresh = useCallback((target: HarnessId, force = true) => {
    sourceRef.current.refresh([target], force);
  }, []);

  const bumpRecents = useCallback(
    () => setRecentsVersion((version) => version + 1),
    [],
  );

  return {
    source,
    current,
    currentRef,
    catalogVersion,
    catalogFailed,
    pickerHarnesses,
    visibleModels,
    visibleFavorites,
    visibleRecents,
    favorites,
    toggleFavorite,
    reloadFavorites,
    refresh,
    bumpRecents,
  };
}
