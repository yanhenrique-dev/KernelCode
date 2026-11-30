import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import {
  normalizeRuntimeMode,
  type Block,
  type HarnessId,
  type Session,
} from "../../sessions/model/session";
import type { AgentModel } from "../../sessions/model/models";
import type { ModelSource } from "../../sessions/ui/modelSource";
import {
  carryModelSettings,
  findRemoteModel,
  remoteModelControls,
  sameModelSettings,
} from "../model/remoteModels";
import {
  isRemoteProvider,
  type HostModelCatalog,
  type RemoteProvider,
} from "../model/protocol";
import type {
  RemoteCommandRunner,
  RemoteConfiguration,
  RemoteDispatchStatus,
} from "../model/remoteSessionProjection";

type RemoteConfigurationOptions = {
  shell: Session;
  hostSession: Session | undefined;
  online: boolean;
  catalog: HostModelCatalog | undefined;
  providers: readonly RemoteProvider[];
  sessionId: string | undefined;
  environmentId: string;
  hostProbed: boolean;
  runRef: { current: RemoteCommandRunner | undefined };
  statusRef: { current: RemoteDispatchStatus };
  setError: (message: string) => void;
  refreshCatalog: () => void;
};

const sameConfiguration = (a: RemoteConfiguration, b: RemoteConfiguration) =>
  a.model === b.model &&
  a.mode === b.mode &&
  sameModelSettings(a.settings, b.settings);

/** The model/effort/permission the next turn will use. A new conversation
 * edits its draft; a started conversation records changes and applies them
 * once the host is idle. */
export function useRemoteConfiguration({
  shell,
  hostSession,
  online,
  catalog,
  providers,
  sessionId,
  environmentId,
  hostProbed,
  runRef,
  statusRef,
  setError,
  refreshCatalog,
}: RemoteConfigurationOptions) {
  const { t } = useLocale();
  const [draft, setDraft] = useState<RemoteConfiguration>(() => ({
    harness: isRemoteProvider(shell.harness) ? shell.harness : "opencode",
    model: shell.model,
    settings: shell.modelSettings ?? {},
    mode: normalizeRuntimeMode(shell.runtimeMode),
  }));
  // Changes to a started session, applied when it is idle.
  const [changes, setChanges] = useState<RemoteConfiguration>();
  // The last change the host accepted, until a sync reflects it.
  const applied = useRef<RemoteConfiguration>(undefined);
  // The last change the host refused. Retrying it on the next render would
  // resend the same command forever; it waits for the user to edit the setting.
  const failed = useRef<RemoteConfiguration>(undefined);
  const applying = useRef(false);

  // A new session starts with the tab's model when the host offers it, and
  // otherwise with the host's first model. Settings follow the host's entry:
  // the same id can differ between machines, such as one model offering a
  // 1M context only on an account that has it.
  useEffect(() => {
    if (!online || sessionId || !catalog || !providers.length) return;
    const harness = providers.includes(draft.harness)
      ? draft.harness
      : providers[0];
    const models = catalog.models[harness] ?? [];
    const model =
      findRemoteModel(models, draft.model) ??
      (harness === draft.harness ? undefined : models[0]) ??
      models[0];
    if (!model) return;
    setDraft((current) => {
      const settings = carryModelSettings(
        model.settings ?? [],
        current.settings,
      );
      return current.harness === harness &&
        current.model === model.id &&
        sameModelSettings(settings, current.settings)
        ? current
        : { ...current, harness, model: model.id, settings };
    });
  }, [online, catalog, providers, sessionId, draft.harness, draft.model]);

  const saved: RemoteConfiguration | undefined = hostSession && {
    harness: hostSession.harness as RemoteProvider,
    model: hostSession.model,
    settings: hostSession.modelSettings ?? {},
    mode: normalizeRuntimeMode(hostSession.runtimeMode),
  };
  const configuration = saved ? (changes ?? saved) : draft;

  const updateConfiguration = (
    update: (current: RemoteConfiguration) => RemoteConfiguration,
  ) => {
    if (saved) setChanges(update(changes ?? saved));
    else setDraft(update);
  };

  // Model, effort and permission changes apply directly, as locally. A
  // running turn keeps its settings; the change is sent once it finishes.
  useEffect(() => {
    if (!changes || !saved || !hostSession) return;
    if (sameConfiguration(changes, saved)) {
      applied.current = undefined;
      failed.current = undefined;
      setChanges(undefined);
      return;
    }
    if (applied.current && sameConfiguration(changes, applied.current)) return;
    if (failed.current && sameConfiguration(changes, failed.current)) return;
    const status = statusRef.current;
    if (status.busy || !online || status.pending || applying.current) return;
    applying.current = true;
    const sent = changes;
    const run = runRef.current;
    if (!run) {
      applying.current = false;
      return;
    }
    void run({
      type: "configure",
      commandId: crypto.randomUUID(),
      sessionId: hostSession.id,
      model: changes.model,
      modelSettings: changes.settings,
      runtimeMode: changes.mode,
    })
      .then((receipt) => {
        if (receipt) {
          applied.current = sent;
          failed.current = undefined;
        }
      })
      .catch((reason: unknown) => {
        failed.current = sent;
        setError(String(reason).replace(/^Error: /, ""));
      })
      .finally(() => {
        applying.current = false;
      });
  });

  const selectedTurnModel = (): NonNullable<Block["turnModel"]> => ({
    harness: configuration.harness,
    id: configuration.model,
    name:
      findRemoteModel(
        catalog?.models[configuration.harness] ?? [],
        configuration.model,
      )?.name ?? configuration.model.replace(/^[^:]+:/, ""),
  });

  const modelSource = useMemo<ModelSource>(() => {
    const models = (harness: HarnessId) =>
      catalog?.models[harness as RemoteProvider] ?? [];
    const savedModel = hostSession?.model;
    const savedSettings = hostSession?.modelSettings ?? {};
    return {
      id: `remote:${environmentId}`,
      modelsFor: models,
      resolve: (harness, id = "") => {
        const provider = harness as RemoteProvider;
        // Keep the saved model's effort visible even when the host catalog is
        // loading, failed, or no longer lists it.
        const controls = remoteModelControls(
          catalog,
          provider,
          id,
          id === savedModel ? savedSettings : {},
          savedModel,
        );
        const listed = controls.model;
        return {
          ...(listed ?? {
            id,
            harness,
            name: id ? id.replace(/^[a-z]+:/, "") : t("conn.loading_models"),
            nativeId: id.replace(/^[a-z]+:/, ""),
          }),
          settings: controls.settings,
        } satisfies AgentModel;
      },
      find: (id) =>
        providers
          .flatMap((harness) => models(harness))
          .find((m) => m.id === id),
      available: (harness) =>
        providers.includes(harness as RemoteProvider) &&
        (!hostSession || hostSession.harness === harness),
      probed: () => hostProbed,
      // The host re-probes when a provider CLI changes or its catalog ages,
      // so each picker opening asks again.
      refresh: () => refreshCatalog(),
    };
  }, [
    catalog,
    providers,
    environmentId,
    hostProbed,
    hostSession?.model,
    hostSession?.modelSettings,
    t,
    refreshCatalog,
  ]);

  const resetForHistory = () => {
    applied.current = undefined;
    setChanges(undefined);
  };

  return {
    draft,
    changes,
    configuration,
    updateConfiguration,
    selectedTurnModel,
    modelSource,
    resetForHistory,
  };
}
