export {
  isHiddenTool,
  isIncompleteTool,
  isQuestionTool,
  editVerb,
  isFailedStatus,
  needsApproval,
  toolActivityLabel,
  toolActivityPhase,
  toolCallLabel,
  toolCallState,
  type ToolActivityPhase,
  type ToolCallState,
} from "./transcriptToolActivity";
export {
  resolveToolCallDisplay,
  type ToolCallDisplay,
} from "./transcriptToolDisplay";
export {
  isActivityBlock,
  isNoticeBlock,
  isProseBlock,
  isThinkingBlock,
  isToolBlock,
  lastActivityBlock,
  proseSummary,
} from "./transcriptBlocks";
export {
  groupMonoChatTurns,
  groupMonoTurns,
  groupTurns,
  isMonoCompletionPrompt,
  joinedTurnStart,
  monoTurnLatestStart,
  monoTurnRuns,
  opensNewStretch,
} from "./transcriptTurnGroups";
export {
  activityStillRunning,
  groupMonoTurnItems,
  groupTurnItems,
  initialThinkingIndex,
  lastActivityIndex,
  turnCopyText,
  type TurnItem,
} from "./transcriptActivityItems";
export {
  hasRunningSubagent,
  isSubagentBlock,
  subagentBrief,
  subagentFailureSummary,
  subagentModelName,
  subagentName,
  subagentReport,
} from "./transcriptSubagents";
export {
  buildActivityPhases,
  toolCategory,
  workKind,
  type ActivityPhase,
  type ActivityPhaseKind,
  type ActivityWorkKind,
} from "./transcriptWorkPhases";
export {
  activityPhaseTitle,
  workSummaryLine,
} from "./transcriptWorkSummary";
export {
  firstFoldableIndex,
  foldableWork,
  foldedBlocks,
  type WorkFold,
} from "./transcriptWorkFold";

/** True when a nested scroller should consume this wheel, not the parent. */
export function nestedScrollAbsorbsWheel(
  el: { scrollTop: number; scrollHeight: number; clientHeight: number },
  deltaY: number,
): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const atTop = el.scrollTop <= 0;
  const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
  return (deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom);
}
