/**
 * App-layer entry point for the workspace model seams whose direct fan-out is
 * at the audit budget. The workspace hook chain imports these through one
 * module so splitting the chain does not add direct model importers.
 */
export {
  REMOTE_HISTORY_UPDATED,
  rememberRemotePendingWorktree,
  rememberRemoteSession,
  remoteTabCwd,
} from "../../features/connections/model/connections";
export {
  applySessionCheckpoint,
  finishSessionTurn,
  forgetSessionCheckpoint,
  flushSessionCheckpoint,
  notifyReviewChanged,
  sessionCheckpointCleanupSafe,
} from "../../features/sessions/model/checkpoint";
