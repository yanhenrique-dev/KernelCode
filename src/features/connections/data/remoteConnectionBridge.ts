/**
 * The remote transport surface used by the connection hooks. Keeping one
 * `data/` entry point stops each split hook from importing the model
 * directly, which would grow the model's fan-out beyond its budget.
 */
export {
  REMOTE_HISTORY_CHANGE,
  OPEN_CONNECTIONS_EVENT,
  clearPendingRemoteCommand,
  loadRemoteSession,
  pendingRemoteCommand,
  pendingRemoteFollowup,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
  remotePendingWorktree,
  remoteRequest,
  remoteSessionFor,
  reportRemoteMachineStatus,
  savePendingRemoteCommand,
} from "../model/connections";
