import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import type { Dispatch, SetStateAction } from "react";
import {
  reportRemoteMachineStatus,
} from "../data/remoteConnectionBridge";
import {
  isRemoteProvider,
  requireHostDescriptor,
  type HostDescriptor,
  type HostModelCatalog,
  type HostSession,
  type RemoteMachine,
  type RemoteProvider,
} from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import {
  cachedDescriptor,
  cachedModelCatalog,
  rememberDescriptor,
  rememberModelCatalog,
  rememberSessionSnapshot,
} from "../data/remoteSessionCache";
import {
  describeRemoteHost,
  listRemoteModels,
  loadRemoteSnapshot,
} from "../data/remoteSessionClient";

type RemoteConnectionOptions = {
  machine: RemoteMachine;
  project: RemoteProject;
  visible: boolean;
  sessionId: string | undefined;
  shellId: string;
  onSnapshot?: (shellId: string, snapshot?: HostSession) => void;
  snapshotRef: { current: HostSession | undefined };
  deletingSession: { current: string | undefined };
  bindingVersion: { current: number };
  setSnapshot: Dispatch<SetStateAction<HostSession | undefined>>;
  refreshVersion: number;
};

/** Host reachability, descriptor, session polling and the model catalog for
 * one connected machine. Polling is the only clock this view has. */
export function useRemoteConnection({
  machine,
  project,
  visible,
  sessionId,
  shellId,
  onSnapshot,
  snapshotRef,
  deletingSession,
  bindingVersion,
  setSnapshot,
  refreshVersion,
}: RemoteConnectionOptions) {
  const { t } = useLocale();
  const [descriptor, setDescriptor] = useState<HostDescriptor | undefined>(() =>
    cachedDescriptor(machine.id),
  );
  const [online, setOnline] = useState(false);
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<HostModelCatalog | undefined>(() =>
    cachedModelCatalog(machine.id, project.projectId),
  );
  const [catalogError, setCatalogError] = useState("");
  const [catalogRefresh, setCatalogRefresh] = useState(0);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let failed = 0;
    const version = bindingVersion.current;
    const stale = () =>
      disposed ||
      version !== bindingVersion.current ||
      (!!sessionId && deletingSession.current === sessionId);
    // Every request carries the expected host identity; describe again only
    // after a failure, when the host may have been replaced.
    let described = false;
    const poll = async () => {
      let active = false;
      try {
        if (!described) {
          const host = requireHostDescriptor(
            await describeRemoteHost(machine.id),
          );
          if (host.environmentId !== machine.environmentId)
            throw new Error(t("conn.err_identity"));
          if (stale()) return;
          rememberDescriptor(machine.id, host);
          setDescriptor(host);
          described = true;
        }
        const known =
          snapshotRef.current?.session.id === sessionId
            ? snapshotRef.current
            : undefined;
        const next = sessionId
          ? await loadRemoteSnapshot(machine.id, sessionId, known)
          : undefined;
        if (stale()) return;
        if (next && next.projectId !== project.projectId)
          throw new Error(t("conn.err_other_project"));
        setOnline(true);
        reportRemoteMachineStatus(machine.id, true);
        // A catalog request that failed while offline is retried on recovery.
        if (failed) setCatalogRefresh((value) => value + 1);
        failed = 0;
        if (next && sessionId)
          rememberSessionSnapshot(machine.id, sessionId, next);
        setSnapshot(next);
        if (next) onSnapshot?.(shellId, next);
        active = !!next?.session.busy;
      } catch {
        if (stale()) return;
        setOnline(false);
        reportRemoteMachineStatus(machine.id, false);
        described = false;
        failed++;
      }
      if (!disposed)
        timer = setTimeout(
          () => void poll(),
          failed
            ? Math.min(10_000, 750 * 2 ** Math.min(failed, 4))
            : active
              ? 750
              : visible
                ? 3_000
                : 10_000,
        );
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [
    machine.id,
    machine.environmentId,
    project.projectId,
    sessionId,
    refreshVersion,
    visible,
    onSnapshot,
  ]);

  useEffect(() => {
    if (!descriptor) return;
    let disposed = false;
    void listRemoteModels(machine.id, project.projectId)
      .then((value) => {
        if (disposed) return;
        rememberModelCatalog(machine.id, project.projectId, value);
        setCatalog(value);
        setCatalogError("");
      })
      .catch((reason) => {
        if (!disposed) setCatalogError(String(reason));
      });
    return () => {
      disposed = true;
    };
  }, [
    machine.id,
    descriptor?.environmentId,
    project.projectId,
    catalogRefresh,
  ]);

  const providers = useMemo(
    () => (descriptor?.providers ?? []).filter(isRemoteProvider),
    [descriptor],
  );
  const refreshCatalog = useCallback(
    () => setCatalogRefresh((value) => value + 1),
    [],
  );

  return {
    descriptor,
    providers: providers as RemoteProvider[],
    online,
    error,
    setError,
    clearError: () => setError(""),
    catalog,
    catalogError,
    refreshCatalog,
  };
}
