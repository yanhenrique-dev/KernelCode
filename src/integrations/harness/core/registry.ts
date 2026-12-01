// Public surface stays on this facade; each implementation lives in the
// focused module that owns its state. Re-exports keep every caller unchanged.
export {
  getHarness,
  isLiveHarness,
  listHarnesses,
  registerHarness,
  requireHarness,
  resetHarnessRegistryForTests,
} from "./harnessAdapter";
export type {
  HarnessAdapter,
  RunCommandInput,
  TextPromptInput,
  TitleInput,
} from "./harnessAdapter";
export {
  HARNESS_IDLE_PARK_MS,
  IDLE_PARK_RETRY_MS,
  configureHarnessIdlePark,
  enforceHarnessIdleLimit,
  resetHarnessIdlePark,
} from "./idlePark";
export type { HarnessIdleParkPolicy } from "./idlePark";
export { refreshHarnessCatalogs } from "./catalogProbe";
export {
  canRunHarnessTextPrompt,
  runHarnessTextPrompt,
  stopHarnessTextPrompts,
  warmupHarnessText,
} from "./textPrompt";
export type { HarnessSessionReconcile } from "./registryTypes";
export {
  applyHarnessRuntimeMode,
  canCompactHarnessContext,
  canQueueHarnessTurn,
  canRewindHarnessLastTurn,
  canSteerHarness,
  cancelHarnessTurn,
  compactHarnessContext,
  keepHarnessQuestionOpen,
  queueHarnessTurn,
  respondHarnessApproval,
  respondHarnessQuestion,
  rewindHarnessLastTurn,
  runHarnessCommand,
  sendHarnessTurn,
  steerHarnessTurn,
} from "./registryTurns";
export {
  archiveHarnessProviderSession,
  bindHarnessSession,
  canDeleteHarnessProviderSession,
  deleteHarnessProviderSession,
  discardHarnessSession,
  forgetHarnessSession,
  renameHarnessProviderSession,
  stopHarnessSession,
} from "./registrySessions";
export {
  checkHarnessPluginUpdates,
  generateHarnessBranchName,
  generateHarnessCommitMessage,
  generateHarnessPrContent,
  generateHarnessTitle,
  listHarnessConfig,
  listHarnessPlugins,
  listHarnessSavedPermissions,
  reconcileHarnessSessions,
  removeHarnessSavedPermission,
  updateHarnessPlugins,
} from "./registryProvider";
