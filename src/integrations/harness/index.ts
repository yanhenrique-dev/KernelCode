export { startHarnessBridge, killAllChildren } from "./core/child";
export { isHarnessAuthError, latestTurnNeedsHarnessLogin } from "./core/auth";
export {
  applyHarnessEvent,
  applyHarnessEvents,
  appendUser,
  appendSteerUser,
  promoteLastAssistantToPlan,
  stopStreaming,
} from "./core/apply";
export {
  sendOpenCodeTurn,
  compactOpenCodeContext,
  rewindOpenCodeLastTurn,
  cancelOpenCodeTurn,
  respondOpenCodeApproval,
  respondOpenCodeQuestion,
  stopOpenCodeSession,
  forgetOpenCodeSession,
  resumeOpenCodeStreams,
  bindOpenCodeSession,
  readOpenCodeSessionContext,
} from "./providers/opencode/opencode";
export { generateOpenCodeSessionTitle } from "./providers/opencode/opencodeTitle";
export {
  generateOpenCodeCommitMessage,
  generateOpenCodePrContent,
} from "./providers/opencode/opencodeGit";
export {
  generateCommitMessage,
  generatePrContent,
  pickTextHarness,
  warmupText,
} from "./core/textHarness";
export { warmupOpenCodeText } from "./providers/opencode/opencodeText";
export { loadOpenCodeCatalog } from "./providers/opencode/opencodeCatalog";
export { registerBuiltinHarnesses } from "./core/register";
export {
  getHarnessAvailabilitySnapshot,
  hasProbedHarnessAvailability,
  harnessUnavailableHint,
  isHarnessAvailable,
  probeHarnessAvailability,
  subscribeHarnessAvailability,
} from "./core/availability";
export {
  getHarness,
  requireHarness,
  isLiveHarness,
  sendHarnessTurn,
  runHarnessCommand,
  compactHarnessContext,
  canCompactHarnessContext,
  steerHarnessTurn,
  canQueueHarnessTurn,
  queueHarnessTurn,
  applyHarnessRuntimeMode,
  canSteerHarness,
  canRewindHarnessLastTurn,
  rewindHarnessLastTurn,
  cancelHarnessTurn,
  respondHarnessApproval,
  respondHarnessQuestion,
  keepHarnessQuestionOpen,
  stopHarnessSession,
  configureHarnessIdlePark,
  enforceHarnessIdleLimit,
  forgetHarnessSession,
  discardHarnessSession,
  canDeleteHarnessProviderSession,
  deleteHarnessProviderSession,
  renameHarnessProviderSession,
  archiveHarnessProviderSession,
  bindHarnessSession,
  refreshHarnessCatalogs,
  generateHarnessTitle,
  generateHarnessCommitMessage,
  generateHarnessPrContent,
  generateHarnessBranchName,
  canRunHarnessTextPrompt,
  runHarnessTextPrompt,
  stopHarnessTextPrompts,
} from "./core/registry";
export {
  type ApprovalDecision,
  type CompactContextInput,
  type HarnessEvent,
  type SteerTurnInput,
  TurnNotReadyError,
} from "./core/types";
export {
  providerDeleteFailure,
  ProviderDeleteUnavailableError,
  type ProviderDeleteFailure,
} from "./core/providerDelete";
export type {
  UserQuestion,
  UserQuestionPrompt,
  UserQuestionReply,
} from "../../features/sessions/model/userQuestion";
export type {
  HarnessAdapter,
  RunCommandInput,
  TextPromptInput,
} from "./core/registry";
