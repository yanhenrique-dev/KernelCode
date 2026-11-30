import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Attachment } from "../model/session";
import { leadingModeCommand } from "./modeCommands";
import {
  withoutGoalCommand,
  GOAL_COMMAND_NAME,
} from "../model/goalCommand";
import { OPERATOR_COMMAND } from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { PLAN_COMMAND } from "../model/plan";
import { DRAFT_COMMAND } from "../model/draftCommand";
import { replaceComposerText } from "./composerTextEdit";
import { resizeComposer } from "../model/composerResize";

export function useComposerModes({
  leadingMode,
  skillNames,
  planAdjustToken,
  ref,
  onDraftChange,
  setDraft,
  syncHasValue,
  attachmentsRef,
  setPlusOpen,
}: {
  leadingMode: ReturnType<typeof leadingModeCommand>;
  skillNames: Set<string>;
  planAdjustToken?: number;
  ref: RefObject<HTMLTextAreaElement | null>;
  onDraftChange?: (draft: string) => void;
  setDraft: (draft: string) => void;
  syncHasValue: (text: string, files: Attachment[]) => void;
  attachmentsRef: RefObject<Attachment[]>;
  setPlusOpen: (open: boolean) => void;
}) {
  const [planSelected, setPlanSelected] = useState(false);
  const [operatorSelected, setOperatorSelected] = useState(false);
  const [orchestrationSelected, setOrchestrationSelected] = useState(false);
  const [draftSelected, setDraftSelected] = useState(false);
  const [goalSelected, setGoalSelected] = useState(false);
  /**
   * Goal is a mode, like Plan: the pill carries it and the `/goal` command joins
   * the text only when the message is sent, so the composer stays clean.
   */
  const activateGoal = useCallback(() => {
    setGoalSelected(true);
    ref.current?.focus();
  }, [ref]);

  // A leading mode command in the text shows the same pill as picking the mode.
  const operatorActive =
    operatorSelected || leadingMode?.name === OPERATOR_COMMAND.name;
  const orchestrationActive =
    orchestrationSelected || leadingMode?.name === ORCHESTRATOR_COMMAND.name;
  const draftActive = draftSelected || leadingMode?.name === DRAFT_COMMAND.name;
  const planActive = planSelected || leadingMode?.name === PLAN_COMMAND.name;
  // `/goal` shows the same pill whether the mode is selected or the command was
  // typed into the draft.
  const goalActive = goalSelected || leadingMode?.name === GOAL_COMMAND_NAME;

  // A plan card asked for a revision. The token starts at the value the
  // composer mounted with, so remounting a session does not re-arm the mode.
  const planAdjustSeen = useRef(planAdjustToken ?? 0);
  useEffect(() => {
    const token = planAdjustToken ?? 0;
    if (token === planAdjustSeen.current) return;
    planAdjustSeen.current = token;
    setPlanSelected(true);
    setGoalSelected(false);
    setOperatorSelected(false);
    setOrchestrationSelected(false);
    setDraftSelected(false);
    ref.current?.focus({ preventScroll: true });
  }, [planAdjustToken, ref]);

  /** Turning a mode off also drops its leading command from the text. */
  const clearLeadingMode = (name: string) => {
    const el = ref.current;
    if (!el || leadingModeCommand(el.value, skillNames)?.name !== name) return;
    const next =
      name === GOAL_COMMAND_NAME
        ? withoutGoalCommand(el.value)
        : el.value.replace(/^\/[a-z]+\s?/, "");
    replaceComposerText(el, next, { caret: 0 });
    resizeComposer(el);
    setDraft(next);
    onDraftChange?.(next);
    syncHasValue(next, attachmentsRef.current);
  };

  const togglePlanMode = () => {
    setPlanSelected(!planActive);
    if (planActive) clearLeadingMode(PLAN_COMMAND.name);
    setGoalSelected(false);
    setOperatorSelected(false);
    setOrchestrationSelected(false);
    setDraftSelected(false);
    setPlusOpen(false);
    ref.current?.focus();
  };

  const toggleGoalMode = () => {
    if (goalActive) {
      setGoalSelected(false);
      clearLeadingMode(GOAL_COMMAND_NAME);
    } else {
      activateGoal();
      setPlanSelected(false);
      setOperatorSelected(false);
      setOrchestrationSelected(false);
      setDraftSelected(false);
    }
    setPlusOpen(false);
    ref.current?.focus();
  };

  const toggleOperatorMode = () => {
    setOperatorSelected(!operatorActive);
    if (operatorActive) clearLeadingMode(OPERATOR_COMMAND.name);
    setGoalSelected(false);
    setPlanSelected(false);
    setOrchestrationSelected(false);
    setDraftSelected(false);
    setPlusOpen(false);
    ref.current?.focus();
  };

  const toggleOrchestratorMode = () => {
    setOrchestrationSelected(!orchestrationActive);
    if (orchestrationActive) clearLeadingMode(ORCHESTRATOR_COMMAND.name);
    setGoalSelected(false);
    setPlanSelected(false);
    setOperatorSelected(false);
    setDraftSelected(false);
    setPlusOpen(false);
    ref.current?.focus();
  };

  const toggleDraftMode = () => {
    setDraftSelected(!draftActive);
    if (draftActive) clearLeadingMode(DRAFT_COMMAND.name);
    setGoalSelected(false);
    setPlanSelected(false);
    setOperatorSelected(false);
    setOrchestrationSelected(false);
    setPlusOpen(false);
    ref.current?.focus();
  };

  /** A mode pill's close button also drops its leading command from the text. */
  const clearOperatorMode = () => {
    setOperatorSelected(false);
    clearLeadingMode(OPERATOR_COMMAND.name);
    ref.current?.focus();
  };

  const clearOrchestratorMode = () => {
    setOrchestrationSelected(false);
    clearLeadingMode(ORCHESTRATOR_COMMAND.name);
    ref.current?.focus();
  };

  const clearPlanMode = () => {
    setPlanSelected(false);
    clearLeadingMode(PLAN_COMMAND.name);
    ref.current?.focus();
  };

  const clearDraftMode = () => {
    setDraftSelected(false);
    clearLeadingMode(DRAFT_COMMAND.name);
    ref.current?.focus();
  };

  return {
    planSelected,
    operatorSelected,
    orchestrationSelected,
    draftSelected,
    goalSelected,
    setPlanSelected,
    setGoalSelected,
    setOperatorSelected,
    setOrchestrationSelected,
    setDraftSelected,
    operatorActive,
    orchestrationActive,
    draftActive,
    planActive,
    goalActive,
    activateGoal,
    clearLeadingMode,
    clearOperatorMode,
    clearOrchestratorMode,
    clearPlanMode,
    clearDraftMode,
    togglePlanMode,
    toggleGoalMode,
    toggleOperatorMode,
    toggleOrchestratorMode,
    toggleDraftMode,
  };
}
