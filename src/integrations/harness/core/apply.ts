/**
 * Public facade for the harness transcript reducer. The implementation lives
 * in the sibling `apply*` modules; import from here to keep the existing
 * surface stable.
 */
export { applyHarnessEvent, applyHarnessEvents } from "./applyEvents";
export { stopStreaming } from "./applyTurn";
export {
  appendSteerUser,
  appendUser,
  promoteLastAssistantToPlan,
} from "./applyTurns";
