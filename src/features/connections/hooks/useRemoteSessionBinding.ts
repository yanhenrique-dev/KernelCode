import { useEffect, useRef, useState } from "react";
import type { Session } from "../../sessions/model/session";
import {
  REMOTE_HISTORY_CHANGE,
  remoteSessionFor,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
} from "../data/remoteConnectionBridge";
import type { HostSession, RemoteMachine } from "../model/protocol";
import type { RemoteProject } from "../model/remoteProjects";
import {
  cachedSessionSnapshot,
  forgetSessionSnapshot,
} from "../data/remoteSessionCache";
import { deleteRemoteSession } from "../data/remoteSessionClient";

export type RemoteDiscardResult =
  | { status: "discarded" }
  | { status: "stale" }
  | { status: "failed"; error: string };

type RemoteSessionBindingOptions = {
  machine: RemoteMachine;
  project: RemoteProject;
  shell: Session;
  onSnapshot?: (shellId: string, snapshot?: HostSession) => void;
  onHistoryChange?: (sessionId: string | undefined, changed: boolean) => void;
};

/** The local tab's identity: which host conversation it shows, the snapshot
 * for that conversation, and the transitions that open or discard one. */
export function useRemoteSessionBinding({
  machine,
  project,
  shell,
  onSnapshot,
  onHistoryChange,
}: RemoteSessionBindingOptions) {
  const [sessionId, setSessionId] = useState(() => remoteSessionFor(shell.id));
  const boundSession = useRef(sessionId);
  const bindingVersion = useRef(0);
  const deletingSession = useRef<string | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<HostSession | undefined>(() =>
    sessionId
      ? cachedSessionSnapshot(machine.id, sessionId)
      : undefined,
  );
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const [refresh, setRefresh] = useState(0);
  const alive = useRef(true);
  const history = useRef(onHistoryChange);
  history.current = onHistoryChange;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const changed = () => {
      const next = remoteSessionFor(shell.id);
      const changedSession = next !== boundSession.current;
      if (changedSession) {
        bindingVersion.current++;
        boundSession.current = next;
        // A tab that starts showing another conversation drops the previous
        // conversation's in-flight and rejected UI state.
        setSnapshot(
          next ? cachedSessionSnapshot(machine.id, next) : undefined,
        );
      }
      setSessionId(next);
      history.current?.(next, changedSession);
    };
    window.addEventListener(REMOTE_HISTORY_CHANGE, changed);
    changed();
    return () => window.removeEventListener(REMOTE_HISTORY_CHANGE, changed);
  }, [shell.id, machine.id]);

  const hostSession =
    snapshot && snapshot.session.id === sessionId
      ? snapshot.session
      : undefined;

  useEffect(() => {
    if (hostSession) rememberRemotePendingWorktree(shell.id);
  }, [hostSession?.id, shell.id]);

  const openSession = (id: string) => {
    boundSession.current = id;
    rememberRemoteSession(shell.id, id);
    setSessionId(id);
  };

  const discardSession = async (id: string): Promise<RemoteDiscardResult> => {
    const version = bindingVersion.current;
    deletingSession.current = id;
    try {
      await deleteRemoteSession(machine.id, project.projectId, id);
      forgetSessionSnapshot(machine.id, id);
      if (!alive.current || version !== bindingVersion.current)
        return { status: "stale" };
      setSnapshot(undefined);
      rememberRemoteSession(shell.id);
      onSnapshot?.(shell.id, undefined);
      return { status: "discarded" };
    } catch (reason) {
      if (!alive.current || version !== bindingVersion.current)
        return { status: "stale" };
      deletingSession.current = undefined;
      setRefresh((value) => value + 1);
      return {
        status: "failed",
        error: String(reason).replace(/^Error: /, ""),
      };
    }
  };

  return {
    sessionId,
    hostSession,
    snapshot,
    snapshotRef,
    setSnapshot,
    refresh,
    refreshSnapshot: () => setRefresh((value) => value + 1),
    bindingVersion,
    deletingSession,
    alive,
    openSession,
    discardSession,
  };
}
