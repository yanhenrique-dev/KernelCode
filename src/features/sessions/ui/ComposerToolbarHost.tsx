import type { Dispatch, RefObject, SetStateAction } from "react";
import type { HarnessId, RuntimeMode } from "../model/session";
import { ComposerAction } from "./ComposerAction";
import { ComposerToolbar } from "./ComposerToolbar";

type OverlayState = {
  plusRef: RefObject<HTMLDivElement | null>;
  plusOpen: boolean;
  setPlusOpen: Dispatch<SetStateAction<boolean>>;
};

type ModeState = {
  planActive: boolean;
  goalActive: boolean;
  operatorActive: boolean;
  orchestrationActive: boolean;
  draftActive: boolean;
  togglePlanMode: () => void;
  toggleGoalMode: () => void;
  toggleOperatorMode: () => void;
  toggleOrchestratorMode: () => void;
  toggleDraftMode: () => void;
  clearOperatorMode: () => void;
  clearOrchestratorMode: () => void;
  clearPlanMode: () => void;
  clearDraftMode: () => void;
};

export type ComposerToolbarHostProps = {
  compact: boolean;
  workspaceBarOutside: boolean;
  overlay: OverlayState;
  modes: ModeState;
  attachmentsSupported: boolean;
  remote: boolean;
  remoteFeatures?: { attachments: boolean; plan: boolean; draft: boolean };
  harness: HarnessId;
  hasGoalSkill: boolean;
  hideTopBar: boolean;
  showDraft: boolean;
  onUpload: () => void;
  model: {
    harness: HarnessId;
    model: string;
    values: Record<string, string>;
    allowedHarnesses?: readonly HarnessId[];
    project: string;
    hideSettings: boolean;
    hotkeys?: boolean;
    controlsBeside: boolean;
    runtimeMode: RuntimeMode;
    busy: boolean;
    onChange: (harness: HarnessId, model: string) => void;
    onSettingsChange?: (settings: Record<string, string>) => void;
    onRuntimeModeChange: (mode: RuntimeMode) => void;
    onFocus: () => void;
  };
  editing: { active: boolean; onExit: () => void };
  action: {
    busy: boolean;
    disabled: boolean;
    hasValue: boolean;
    allowBusySubmit: boolean;
    label: string;
    onSend: () => void;
    onStop?: () => void;
  };
  onGoalCommand: (arg: string) => void;
};

/** The toolbar and send button, bound to the composer's mode and model state. */
export function ComposerToolbarHost({
  compact,
  workspaceBarOutside,
  overlay,
  modes,
  attachmentsSupported,
  remote,
  remoteFeatures,
  harness,
  hasGoalSkill,
  hideTopBar,
  showDraft,
  onUpload,
  model,
  editing,
  action,
  onGoalCommand,
}: ComposerToolbarHostProps) {
  const { onFocus, ...modelProps } = model;

  return (
    <ComposerToolbar
      compact={compact}
      workspaceBarOutside={workspaceBarOutside}
      plus={{
        anchor: overlay.plusRef,
        open: overlay.plusOpen,
        onToggle: () => overlay.setPlusOpen((open) => !open),
        onDismiss: () => overlay.setPlusOpen(false),
        attachmentsSupported,
        remote,
        remoteFeatures,
        harness,
        planActive: modes.planActive,
        goalActive: modes.goalActive,
        operatorActive: modes.operatorActive,
        orchestrationActive: modes.orchestrationActive,
        draftActive: modes.draftActive,
        hasGoalSkill,
        hideTopBar,
        showDraft,
        onUpload,
        onTogglePlan: modes.togglePlanMode,
        onToggleGoal: modes.toggleGoalMode,
        onToggleOperator: modes.toggleOperatorMode,
        onToggleOrchestrator: modes.toggleOrchestratorMode,
        onToggleDraft: modes.toggleDraftMode,
      }}
      modes={{
        operator: modes.operatorActive,
        orchestration: modes.orchestrationActive,
        plan: modes.planActive,
        goal: modes.goalActive,
        draft: modes.draftActive,
        onClearOperator: modes.clearOperatorMode,
        onClearOrchestrator: modes.clearOrchestratorMode,
        onClearPlan: modes.clearPlanMode,
        onClearDraft: modes.clearDraftMode,
        onGoalCommand,
      }}
      model={{
        ...modelProps,
        onSettingsChange: (settings) => model.onSettingsChange?.(settings),
        onClose: onFocus,
      }}
      resendEdited={editing.active}
      onExitEditMode={editing.onExit}
      action={
        <ComposerAction
          busy={action.busy}
          disabled={action.disabled}
          hasValue={action.hasValue}
          allowBusySubmit={action.allowBusySubmit}
          label={action.label}
          onSend={action.onSend}
          onStop={() => action.onStop?.()}
        />
      }
    />
  );
}
