/**
 * Public entry point for the handoff model.
 *
 * The behavior lives beside the state it owns: the composer card, the switch
 * plan, the divider lifecycle, the deterministic recap, and the prompt
 * wrappers. This module only keeps the historical import surface stable.
 */
export {
  HANDOFF_TITLE,
  buildHandoffComposerCard,
  handoffTurnCard,
} from "./handoffCard";
export type { ComposerSwitchPlan, HandoffComposerCard } from "./handoffTypes";
export {
  pendingComposerSwitch,
  planComposerSwitch,
  sessionChildHarnesses,
  sessionThroughTurn,
} from "./handoffSwitch";
export {
  appendPreparingHandoff,
  appendReadyHandoff,
  completeHandoff,
  consumeHandoff,
  isPreparingHandoff,
  lastHandoffBlock,
  pendingHandoff,
  userMessagesAfterHandoff,
} from "./handoffBlocks";
export {
  buildDeterministicHandoff,
  chooseHandoffBrief,
  hasSessionEdits,
  shouldAskOutgoingAgent,
  stripGoalSections,
} from "./handoffBrief";
export {
  buildOutgoingHandoffPrompt,
  wrapHandoffPrompt,
} from "./handoffPrompt";
