import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { HARNESS_TITLE, type Block } from "../../sessions/model/session";
import { useLocale } from "../../../shared/lib/locale";
import type { ProposedTask } from "../model/orchestrationPlan";
import { orchestrator } from "../model/orchestration";
import { OrchestrationActions } from "./OrchestrationActions";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { CircleDashed, MessageMultiple, Play } from "../../../shared/ui/icons";
import { OrchestrationPreviewTasks } from "./OrchestrationPreviewTasks";
import { WorkerHelp } from "./OrchestrationPreviewControls";

export function OrchestrationPreview({
  block,
  busy,
}: {
  block: Block;
  busy?: boolean;
}) {
  const { t } = useLocale();
  const actions = useContext(OrchestrationActions);
  const runs = useSyncExternalStore(
    orchestrator.subscribe,
    orchestrator.snapshot,
    orchestrator.snapshot,
  );
  // Mounted by TranscriptTurn, which filters blocks down to those that carry
  // an orchestration proposal. Guard anyway: a stale block from an older
  // transcript must not crash the whole message list.
  const proposal = block.orchestration;
  const run = proposal
    ? runs.find(
        (entry) =>
          entry.leadId === proposal.leadId && entry.proposalId === block.id,
      )
    : undefined;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [expanded, setExpanded] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const proposalLeadId = proposal?.leadId;
  useEffect(() => {
    if (actions && proposalLeadId)
      void orchestrator
        .hydrate(proposalLeadId)
        .catch((reason: unknown) => setError(String(reason)));
  }, [actions, proposalLeadId]);
  if (!proposal) return null;
  const editable =
    proposal.status === "ready" && !run && !pending && !busy && !!actions;
  const planning = proposal.status === "planning";
  const starting = pending || proposal.status === "starting";
  const perform = async (fn: () => Promise<void>) => {
    setPending(true);
    setError(undefined);
    try {
      await fn();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPending(false);
    }
  };
  const change = (id: string, patch: Partial<ProposedTask>) => {
    setError(undefined);
    actions?.update(proposal.leadId, block.id, {
      ...proposal,
      tasks: proposal.tasks.map((task) =>
        task.id === id ? { ...task, ...patch } : task,
      ),
    });
  };
  const toggleExpanded = (id: string, open: boolean) => {
    setExpanded((prev) =>
      open ? prev.filter((entry) => entry !== id) : [...prev, id],
    );
  };
  const secondary =
    "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] text-content/50 hover:bg-content/8 hover:text-content disabled:opacity-35";
  return (
    <div
      className="mb-2 overflow-hidden rounded-xl border border-content/10 bg-content/3 font-sans"
      role="group"
      aria-label={t("orch.proposal")}
      data-orchestration-review
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5 px-3 py-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-content/8 text-content/55">
          {planning || proposal.status === "starting" ? (
            <CircleDashed className="size-4 animate-spin" aria-hidden />
          ) : (
            <MessageMultiple className="size-4" strokeWidth={1.75} aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium leading-tight text-content/90">
            {planning ? t("orch.planning") : proposal.title}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] leading-tight text-content/45">
            <HarnessIcon
              harness={proposal.author.harness}
              className="size-3 shrink-0"
            />
            <span
              className="truncate"
              title={HARNESS_TITLE[proposal.author.harness]}
            >
              {t("orch.lead_label")} · {proposal.author.name}
            </span>
            {!!proposal.tasks.length && (
              <span className="shrink-0">
                ·{" "}
                {t(
                  proposal.tasks.length === 1
                    ? "orch.count_tasks_one"
                    : "orch.count_tasks_other",
                  { count: proposal.tasks.length },
                )}
              </span>
            )}
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {!run && proposal.status === "invalid" && (
            <button
              type="button"
              className={secondary}
              disabled={busy || !actions}
              onClick={() => actions?.retry(proposal.leadId, block.id)}
            >
              {t("common.try_again")}
            </button>
          )}
          {!run && ["ready", "starting"].includes(proposal.status) && (
            <button
              type="button"
              className="flex h-7 items-center gap-1.5 rounded-md bg-content px-2.5 text-[11px] font-medium text-background-base hover:bg-content/80 disabled:opacity-40"
              disabled={!editable}
              onClick={() => {
                if (!actions) return;
                void perform(() => actions.confirm(proposal.leadId, block.id));
              }}
            >
              <Play className="size-3" strokeWidth={1.75} aria-hidden />
              {starting
                ? t("mono.habit.starting_ellipsis")
                : t("orch.confirm_start")}
            </button>
          )}
          {run && (
            <button
              type="button"
              className={secondary}
              onClick={() =>
                actions?.openAgents?.(
                  run.tasks.map((task) => ({
                    sessionId: task.sessionId,
                    leadId: run.leadId,
                    title: task.title,
                    harness: task.harness,
                  })),
                )
              }
            >
              {t("orch.view_agents")}
            </button>
          )}
        </div>
      </div>
      {planning && (
        <p className="px-3 pb-2.5 text-[12px] leading-5 text-content/50">
          {proposal.settings.choices.length
            ? t("orch.planning_hint")
            : t("orch.planning_checking")}
        </p>
      )}
      <OrchestrationPreviewTasks
        proposal={proposal}
        editable={editable}
        expanded={expanded}
        showAll={showAll}
        onChange={change}
        onToggleExpanded={toggleExpanded}
        onToggleShowAll={() => setShowAll(!showAll)}
      />
      {(error || proposal.error) && (
        <p role="alert" className="px-3 py-2 text-[12px] text-red-400">
          {error ?? proposal.error}
        </p>
      )}
      {!planning && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stroke px-3 py-2 text-[11px] text-content/45">
          <div className="flex items-center gap-1.5">
            {editable ? (
              <>
                <span>{t("orch.workers")}</span>
                <div
                  role="radiogroup"
                  aria-label={t("orch.workers")}
                  className="flex items-center gap-0.5 rounded-md bg-content/5 p-0.5"
                >
                  {[1, 2, 3, 4].map((number) => (
                    <button
                      key={number}
                      type="button"
                      role="radio"
                      aria-checked={proposal.settings.maxWorkers === number}
                      onClick={() =>
                        actions?.update(proposal.leadId, block.id, {
                          ...proposal,
                          settings: {
                            ...proposal.settings,
                            maxWorkers: number,
                          },
                        })
                      }
                      className={`grid size-5 place-items-center rounded-[5px] text-[11px] leading-none tabular-nums ${
                        proposal.settings.maxWorkers === number
                          ? "bg-selection-hover font-medium text-content"
                          : "text-content/45 hover:bg-content/8 hover:text-content"
                      }`}
                    >
                      {number}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <span>
                {t("orch.n_parallel", { count: proposal.settings.maxWorkers })}
              </span>
            )}
            <WorkerHelp />
          </div>
          <span>
            {run?.status ??
              (proposal.status === "approved"
                ? t("inbox.review.approved")
                : proposal.status === "ready"
                  ? t("orch.awaiting_confirmation")
                  : "")}{" "}
            · {t("orch.shared_folder")}
          </span>
        </div>
      )}
    </div>
  );
}
