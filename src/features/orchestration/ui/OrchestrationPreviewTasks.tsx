import { useLocale } from "../../../shared/lib/locale";
import { HARNESS_TITLE } from "../../sessions/model/session";
import { findModel, modelEffortLabel } from "../../sessions/model/models";
import type {
  OrchestrationChoice,
  OrchestrationProposal,
  ProposedTask,
} from "../model/orchestrationPlan";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { ChevronDown, ChevronRight } from "../../../shared/ui/icons";
import { AssignmentModel } from "./OrchestrationAssignmentModel";
import { InstructionsField } from "./OrchestrationPreviewControls";

const field =
  "w-full rounded-md border border-content/12 bg-background-base/40 px-2 py-1.5 text-[12px] leading-5 text-content outline-none placeholder:text-content/35 focus:border-content/30";
const fieldLabel = "mb-1 block text-[11px] leading-tight text-content/45";

/** Read-only assignment line shown when the proposal is no longer editable. */
function AssignmentModelLabel({
  task,
  choices,
}: {
  task: ProposedTask;
  choices: OrchestrationChoice[];
}) {
  const choice = choices.find(
    (entry) => entry.harness === task.harness && entry.model === task.model,
  );
  const model = findModel(task.model);
  const effort =
    model?.harness === task.harness
      ? modelEffortLabel(model, task.modelSettings)
      : undefined;
  return (
    <span
      className="flex min-w-0 items-center gap-1.5 text-[11px] text-content/50"
      title={HARNESS_TITLE[task.harness]}
    >
      <HarnessIcon harness={task.harness} className="size-3 shrink-0" />
      <span className="truncate">
        {choice?.name ?? task.model}
        {effort ? ` · ${effort}` : ""}
      </span>
    </span>
  );
}

export function OrchestrationPreviewTasks({
  proposal,
  editable,
  expanded,
  showAll,
  onChange,
  onToggleExpanded,
  onToggleShowAll,
}: {
  proposal: OrchestrationProposal;
  editable: boolean;
  expanded: string[];
  showAll: boolean;
  onChange(id: string, patch: Partial<ProposedTask>): void;
  onToggleExpanded(id: string, open: boolean): void;
  onToggleShowAll(): void;
}) {
  const { t } = useLocale();
  if (!proposal.tasks.length) return null;
  const visible = showAll ? proposal.tasks : proposal.tasks.slice(0, 3);
  return (
    <>
      <ul className="border-t border-stroke py-1">
        {visible.map((task) => {
          const index = proposal.tasks.indexOf(task);
          const open = expanded.includes(task.id);
          return (
            <li key={task.id}>
              <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 hover:bg-content/5">
                <button
                  type="button"
                  aria-label={t("orch.details_for", { title: task.title })}
                  aria-expanded={open}
                  onClick={() => onToggleExpanded(task.id, open)}
                  className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-content/65 hover:text-content"
                >
                  {open ? (
                    <ChevronDown className="size-3.5 shrink-0" aria-hidden />
                  ) : (
                    <ChevronRight className="size-3.5 shrink-0" aria-hidden />
                  )}
                  <span className="truncate text-[12px]" title={task.title}>
                    {task.title}
                  </span>
                </button>
                <div className="max-w-[60%] min-w-0">
                  {editable ? (
                    <AssignmentModel
                      task={task}
                      choices={proposal.settings.choices}
                      onChange={(choice, modelSettings) =>
                        onChange(task.id, {
                          harness: choice.harness,
                          model: choice.model,
                          modelSettings,
                        })
                      }
                    />
                  ) : (
                    <AssignmentModelLabel
                      task={task}
                      choices={proposal.settings.choices}
                    />
                  )}
                </div>
              </div>
              {open && (
                <div className="space-y-2.5 px-3 pb-3 pl-8 text-[11px] leading-4 text-content/45">
                  {editable ? (
                    <>
                      <label className="block">
                        <span className={fieldLabel}>{t("orch.task")}</span>
                        <input
                          aria-label={t("orch.task_title", { n: index + 1 })}
                          className={field}
                          value={task.title}
                          onChange={(event) =>
                            onChange(task.id, { title: event.target.value })
                          }
                        />
                      </label>
                      <label className="block">
                        <span className={fieldLabel}>
                          {t("orch.instructions")}
                        </span>
                        <InstructionsField
                          label={t("orch.instructions_for", { n: index + 1 })}
                          value={task.prompt}
                          className={field}
                          onChange={(prompt) => onChange(task.id, { prompt })}
                        />
                      </label>
                    </>
                  ) : (
                    <p className="whitespace-pre-wrap text-[12px] leading-5 text-content/60">
                      {task.prompt}
                    </p>
                  )}
                  {!!task.dependsOn.length && (
                    <p>
                      {t("orch.after")} ·{" "}
                      {task.dependsOn
                        .map(
                          (id) =>
                            proposal.tasks.find((entry) => entry.id === id)
                              ?.title ?? id,
                        )
                        .join(", ")}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {proposal.tasks.length > 3 && (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={onToggleShowAll}
          className="flex h-8 w-full items-center gap-1.5 border-t border-stroke px-3 text-left text-[11px] text-content/45 hover:bg-content/5 hover:text-content/70"
        >
          {showAll ? (
            <ChevronDown className="size-3.5" aria-hidden />
          ) : (
            <ChevronRight className="size-3.5" aria-hidden />
          )}
          {showAll
            ? t("orch.show_fewer_tasks")
            : t(
                proposal.tasks.length === 4
                  ? "orch.show_more_tasks_one"
                  : "orch.show_more_tasks_other",
                { count: proposal.tasks.length - 3 },
              )}
        </button>
      )}
    </>
  );
}
