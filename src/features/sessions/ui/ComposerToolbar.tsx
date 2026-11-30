import type { ComponentProps, ReactNode } from "react";
import { Plus, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { AccessPicker } from "./AccessPicker";
import { ComposerPlusMenu } from "./ComposerPlusMenu";
import { GoalPill } from "./GoalPill";
import { ModelControlPills, ModelPicker } from "./ModelPicker";
import { ModeCommandPill } from "./modeCommands";
import { OPERATOR_COMMAND } from "../model/operatorCommand";
import { ORCHESTRATOR_COMMAND } from "../model/orchestratorCommand";
import { PLAN_COMMAND } from "../model/plan";
import { DRAFT_COMMAND } from "../model/draftCommand";
import type { HarnessId } from "../model/session";

type PlusMenuProps = Omit<
  ComponentProps<typeof ComposerPlusMenu>,
  "anchor" | "open" | "onDismiss"
>;

type Props = {
  compact: boolean;
  workspaceBarOutside: boolean;
  plus: PlusMenuProps & {
    anchor: { current: HTMLDivElement | null };
    open: boolean;
    onToggle: () => void;
    onDismiss: () => void;
  };
  modes: {
    operator: boolean;
    orchestration: boolean;
    plan: boolean;
    goal: boolean;
    draft: boolean;
    onClearOperator: () => void;
    onClearOrchestrator: () => void;
    onClearPlan: () => void;
    onClearDraft: () => void;
    onGoalCommand: (arg: string) => void;
  };
  model: {
    harness: HarnessId;
    model: string;
    values: Record<string, string>;
    allowedHarnesses?: readonly HarnessId[];
    project: string;
    hideSettings: boolean;
    hotkeys?: boolean;
    controlsBeside: boolean;
    runtimeMode: ComponentProps<typeof AccessPicker>["value"];
    busy: boolean;
    onChange: (harness: HarnessId, model: string) => void;
    onSettingsChange: (settings: Record<string, string>) => void;
    onRuntimeModeChange: ComponentProps<typeof AccessPicker>["onChange"];
    onClose: () => void;
  };
  resendEdited: boolean;
  onExitEditMode: () => void;
  action: ReactNode;
};

function ToolButton({
  active,
  disabled,
  label,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  label: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-6.5 shrink-0 place-items-center rounded-md ${
        active
          ? "bg-toolbar-control-emphasis text-content"
          : "bg-toolbar-control text-content/50 hover:bg-toolbar-control-hover hover:text-content"
      } disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-content/50`}
    >
      {children}
    </button>
  );
}

/** The row under the field: add menu, active modes, model controls and send. */
export function ComposerToolbar({
  compact,
  workspaceBarOutside,
  plus,
  modes,
  model,
  resendEdited,
  onExitEditMode,
  action,
}: Props) {
  const { t } = useLocale();
  const { anchor, open, onToggle, onDismiss, ...plusMenu } = plus;

  return (
    <div
      className={`flex items-center gap-1 px-2 ${
        workspaceBarOutside ? "pb-2.5" : "pb-2"
      }`}
    >
      <div ref={anchor} className={compact ? "hidden" : "relative shrink-0"}>
        <ToolButton
          label={t("composer.add")}
          active={open}
          onClick={onToggle}
        >
          <Plus aria-hidden className="size-3.5" strokeWidth={1.5} />
        </ToolButton>
        <ComposerPlusMenu
          anchor={anchor}
          open={open}
          onDismiss={onDismiss}
          {...plusMenu}
        />
      </div>
      {!compact && modes.operator ? (
        <ModeCommandPill
          name={OPERATOR_COMMAND.name}
          onClear={modes.onClearOperator}
        />
      ) : null}
      {!compact && modes.orchestration ? (
        <ModeCommandPill
          name={ORCHESTRATOR_COMMAND.name}
          onClear={modes.onClearOrchestrator}
        />
      ) : null}
      {!compact && modes.plan ? (
        <ModeCommandPill
          name={PLAN_COMMAND.name}
          onClear={modes.onClearPlan}
        />
      ) : null}
      {modes.goal ? <GoalPill onCommand={modes.onGoalCommand} /> : null}
      {!compact && modes.draft ? (
        <ModeCommandPill
          name={DRAFT_COMMAND.name}
          onClear={modes.onClearDraft}
        />
      ) : null}
      <div
        className="composer-toolbar flex min-w-0 flex-1 items-center"
        onWheel={(e) => {
          if (
            e.target instanceof Element &&
            e.target.closest(
              "[data-model-picker], [data-model-control], [data-access-picker], [data-model-settings]",
            )
          ) {
            return;
          }
          const el = e.currentTarget;
          if (el.scrollWidth <= el.clientWidth) return;
          if (e.deltaX === 0 && e.deltaY !== 0) el.scrollLeft += e.deltaY;
        }}
      >
        <div className="flex shrink-0 items-center gap-1">
          <ModelPicker
            harness={model.harness}
            model={model.model}
            values={model.values}
            allowedHarnesses={model.allowedHarnesses}
            project={model.project}
            hideSettings={model.hideSettings}
            hotkeys={model.hotkeys}
            onChange={model.onChange}
            onSettingsChange={model.onSettingsChange}
            onClose={model.onClose}
          />
          {model.controlsBeside ? (
            <ModelControlPills
              harness={model.harness}
              model={model.model}
              values={model.values}
              onSettingsChange={model.onSettingsChange}
              onClose={model.onClose}
            />
          ) : null}
          {!compact ? (
            <AccessPicker
              value={model.runtimeMode}
              busy={model.busy}
              onChange={model.onRuntimeModeChange}
              onClose={model.onClose}
            />
          ) : null}
        </div>
      </div>

      {resendEdited ? (
        <button
          type="button"
          title={t("composer.stop_edit")}
          aria-label={t("composer.stop_edit")}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onExitEditMode}
          className="edit-last-turn-button flex h-6.5 shrink-0 items-center gap-1 rounded-md border border-current/20 px-2 text-[11px] font-medium transition-[background-color,color,border-color] hover:border-current/35 hover:bg-content/15 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
        >
          <X aria-hidden className="size-3" strokeWidth={1.8} />
          <span>{t("composer.cancel_edit")}</span>
        </button>
      ) : null}
      <div className="flex shrink-0 items-center gap-1">{action}</div>
    </div>
  );
}
