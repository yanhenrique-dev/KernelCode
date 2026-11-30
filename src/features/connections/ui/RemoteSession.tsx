import { useRef } from "react";
import { ModelSourceContext } from "../../sessions/ui/modelSource";
import { useRemoteMachines } from "../model/connections";
import { remoteProjectFor, type RemoteProject } from "../model/remoteProjects";
import type { RemoteMachine } from "../model/protocol";
import type {
  RemoteCommandRunner,
  RemoteDispatchStatus,
  RemoteSessionProps,
} from "../model/remoteSessionProjection";
import { useRemoteSessionBinding } from "../hooks/useRemoteSessionBinding";
import { useRemoteConnection } from "../hooks/useRemoteConnection";
import { useRemoteConfiguration } from "../hooks/useRemoteConfiguration";
import { useRemoteTurnDispatch } from "../hooks/useRemoteTurnDispatch";
import { useRemoteSessionActions } from "../hooks/useRemoteSessionActions";
import { RemoteSessionFallback } from "./RemoteSessionFallback";
import { RemoteSessionNotice } from "./RemoteSessionNotice";

export type {
  RemoteSessionOverrides,
  RemoteSessionProps,
} from "../model/remoteSessionProjection";

/** A tab in a project on another machine. The host owns the session; this
 * renders the normal session pane with actions routed to the host. */
export function RemoteSession(props: RemoteSessionProps) {
  const project = remoteProjectFor(props.shell.cwd);
  const { machines, loaded, error } = useRemoteMachines(!!project);
  const machine = project
    ? machines.find((entry) => entry.environmentId === project.environmentId)
    : undefined;
  if (!project || !machine)
    return (
      <RemoteSessionFallback project={!!project} loaded={loaded} error={error} />
    );
  return (
    <ConnectedRemoteSession
      key={`${machine.id}:${props.shell.id}`}
      {...props}
      machine={machine}
      project={project}
    />
  );
}

function ConnectedRemoteSession({
  shell,
  visible,
  onSnapshot,
  onOpenFile,
  onOpenDiff,
  onOpenPlan,
  machine,
  project,
  render,
}: RemoteSessionProps & {
  machine: RemoteMachine;
  project: RemoteProject;
}) {
  // A binding change resets state owned by several hooks; this latest-render
  // callback keeps the reset in one place without coupling their signatures.
  const resets = useRef<(id: string | undefined, changed: boolean) => void>(
    () => {},
  );
  const dispatch = useRef<RemoteCommandRunner | undefined>(undefined);
  // The configure effect runs in the configuration hook, but the command
  // runner and busy/pending state belong to the turn hook. Refs carry the
  // turn hook's latest values into that effect after every render.
  const status = useRef<RemoteDispatchStatus>({ pending: undefined, busy: false });
  const binding = useRemoteSessionBinding({
    machine,
    project,
    shell,
    onSnapshot,
    onHistoryChange: (next, changed) => resets.current(next, changed),
  });
  const connection = useRemoteConnection({
    machine,
    project,
    visible,
    sessionId: binding.sessionId,
    shellId: shell.id,
    onSnapshot,
    snapshotRef: binding.snapshotRef,
    deletingSession: binding.deletingSession,
    bindingVersion: binding.bindingVersion,
    setSnapshot: binding.setSnapshot,
    refreshVersion: binding.refresh,
  });
  const configuration = useRemoteConfiguration({
    shell,
    hostSession: binding.hostSession,
    online: connection.online,
    catalog: connection.catalog,
    providers: connection.providers,
    sessionId: binding.sessionId,
    environmentId: machine.environmentId,
    hostProbed: !!connection.descriptor,
    runRef: dispatch,
    statusRef: status,
    setError: connection.setError,
    refreshCatalog: connection.refreshCatalog,
  });
  const turns = useRemoteTurnDispatch({
    shell,
    machine,
    project,
    sessionId: binding.sessionId,
    hostSession: binding.hostSession,
    snapshot: binding.snapshot,
    setSnapshot: binding.setSnapshot,
    openSession: binding.openSession,
    bindingVersion: binding.bindingVersion,
    alive: binding.alive,
    configuration: configuration.configuration,
    draft: configuration.draft,
    hasPendingConfiguration: !!configuration.changes,
    online: connection.online,
    setError: connection.setError,
    refreshSnapshot: binding.refreshSnapshot,
    selectedTurnModel: configuration.selectedTurnModel,
  });
  dispatch.current = turns.run;
  status.current = { pending: turns.pending, busy: turns.busy };
  const actions = useRemoteSessionActions({
    shell,
    machine,
    project,
    hostSession: binding.hostSession,
    sessionId: binding.sessionId,
    executionCwd: turns.executionCwd,
    activity: turns.activity,
    busy: turns.busy,
    online: connection.online,
    descriptor: connection.descriptor,
    providers: connection.providers,
    catalog: connection.catalog,
    catalogError: connection.catalogError,
    error: connection.error,
    configuration: configuration.configuration,
    sending: turns.sending,
    pending: turns.pending,
    starting: turns.starting,
    unseenSend: turns.unseenSend,
    draftWorkspaceMode: turns.draftWorkspaceMode,
    draftWorktreeBase: turns.draftWorktreeBase,
    setError: connection.setError,
    refreshCatalog: connection.refreshCatalog,
    retryPending: turns.retryPending,
    retryFailedTurn: turns.retryFailedTurn,
    submit: turns.submit,
    saveDraft: turns.saveDraft,
    compact: turns.compact,
    stop: turns.stop,
    approve: turns.approve,
    answer: turns.answer,
    run: turns.run,
    discardSession: binding.discardSession,
    setSelectedCwd: turns.setSelectedCwd,
    setDraftWorkspaceMode: turns.setDraftWorkspaceMode,
    setDraftWorktreeBase: turns.setDraftWorktreeBase,
    modelSource: configuration.modelSource,
    updateConfiguration: configuration.updateConfiguration,
    onOpenFile,
    onOpenDiff,
    onOpenPlan,
    alive: binding.alive,
  });
  resets.current = (next, changed) => {
    turns.resetForHistory(next, changed);
    if (changed) {
      configuration.resetForHistory();
      connection.clearError();
      actions.resetForHistory();
    }
  };
  return (
    <ModelSourceContext value={configuration.modelSource}>
      <div className="relative flex h-full min-h-0 flex-col">
        {actions.notice ? (
          <RemoteSessionNotice
            notice={actions.notice}
            online={connection.online}
          />
        ) : null}
        <div className="min-h-0 flex-1">{render(actions.overrides)}</div>
      </div>
    </ModelSourceContext>
  );
}
