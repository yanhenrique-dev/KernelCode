import { useEffect, useMemo, useState } from "react";

import { ChevronRight } from "../../../../shared/ui/icons";
import { Shimmer } from "../../../../shared/ui/Shimmer";
import { useLocale } from "../../../../shared/lib/locale";
import { formatAgentType } from "../../../../integrations/harness/core/preview";
import { ProjectMascot } from "../../../projects/ui/ProjectMascot";
import type { Block } from "../../model/session";
import {
  subagentBrief,
  subagentModelName,
  subagentName,
  subagentReport,
  toolCallState,
  type ToolCallState,
} from "../../model/transcriptActivity";
import { AgentMarkdown } from "../AgentMarkdown";
import { useToolDetail } from "../useToolDetail";
import { ActivityPhases, PHASE_EXIT_MS } from "./ActivityPhases";
import {
  agentStepBlock,
  isSubagentBackgroundNotice,
  subagentStatusLine,
} from "./activityFacts";

export function SubagentStack({
  blocks,
  cwd,
  live = false,
  embedded = false,
  onOpenFile,
  onOpenDiff,
}: {
  blocks: Block[];
  cwd?: string;
  live?: boolean;
  embedded?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  return (
    <div className={`flex min-w-0 flex-col ${embedded ? "" : "px-4"}`}>
      {blocks.map((block) => (
        <SubagentRow
          key={block.id}
          block={block}
          cwd={cwd}
          live={live}
          onOpenFile={onOpenFile}
          onOpenDiff={onOpenDiff}
        />
      ))}
    </div>
  );
}

/**
 * One delegated run's row, stateful about being opened. A run that died opens
 * itself, so the provider's reason is not buried behind a face that looks like
 * every other finished one. A click takes the row over from there and it stays
 * where the reader puts it. The same row serves inside a settled turn's trail,
 * where the run sits as one step of the work it was spawned from.
 */
export function SubagentRow({
  block,
  cwd,
  live = false,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? toolCallState(block) === "rejected";
  return (
    <SubagentPanel
      block={block}
      cwd={cwd}
      live={live}
      open={open}
      onToggle={() => setOverride(!open)}
      onOpenFile={onOpenFile}
      onOpenDiff={onOpenDiff}
    />
  );
}

/**
 * One delegated run: its name, what it is doing, and — once opened — the trail
 * it left, with the same tool rows, thinking and prose the main transcript
 * shows. While it runs the trail is a short window pinned to the newest step,
 * so a subagent doing hundreds of things cannot push the turn off the screen.
 */
function SubagentPanel({
  block,
  cwd,
  live = false,
  open,
  onToggle,
  onOpenFile,
  onOpenDiff,
}: {
  block: Block;
  cwd?: string;
  live?: boolean;
  open: boolean;
  onToggle: () => void;
  onOpenFile?: (path: string) => void;
  onOpenDiff?: (path: string) => void;
}) {
  const { t } = useLocale();
  const name = subagentName(block, t);
  const brief = subagentBrief(block, t);
  const model = subagentModelName(block);
  const agentType = block.agentRun?.agentType?.trim();
  const state = toolCallState(block);
  const runStatus = block.agentRun?.status;
  // The run's own status leads: the spawn call settles the moment the agent
  // accepts the work, so the call's state alone stops the row too early.
  const active = runStatus ? runStatus === "running" : live && state === "pending";
  const steps = useMemo(
    () => block.agentRun?.steps ?? [],
    [block.agentRun?.steps],
  );
  // The run's trail as transcript blocks, so the panel groups it the way the
  // main transcript groups the agent's own work: what it said, then the calls
  // that line introduced, folding behind it once it moves on.
  const stepBlocks = useMemo(
    () => steps.map((step) => agentStepBlock(step, block.id)),
    [steps, block.id],
  );
  const status = subagentStatusLine(block, steps, t);
  const output = useToolDetail(block, open);
  const report = subagentReport(block, output.detail);
  const backgroundNotice =
    report && isSubagentBackgroundNotice(report) ? report : null;
  const failed = state === "rejected" || runStatus === "failed";
  const cancelled = runStatus === "cancelled";
  // Keep the trail mounted while the grid collapses, so closing the row
  // animates instead of unmounting the steps in one frame.
  const [bodyMounted, setBodyMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setBodyMounted(true);
      return;
    }
    const timer = setTimeout(() => setBodyMounted(false), PHASE_EXIT_MS);
    return () => clearTimeout(timer);
  }, [open]);

  // The name takes the room it needs and gives the rest back: a provider that
  // names a run with its whole brief must not push the row off the pane.
  const label = (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      {active ? (
        <Shimmer
          className="min-w-0 flex-1 truncate font-sans text-sm"
          duration={1.6}
        >
          {name}
        </Shimmer>
      ) : (
        <span
          className={`min-w-0 flex-1 truncate font-sans text-sm transition-colors duration-200 ${
            failed
              ? "text-red-400"
              : cancelled
                ? "text-amber-400/85"
                : "text-content/75 group-hover:text-content"
          }`}
        >
          {name}
        </span>
      )}
      {agentType || model || status || backgroundNotice ? (
        <span className="flex min-w-0 max-w-[55%] shrink-0 items-baseline gap-2 font-sans text-[12px] text-content/40">
          {agentType ? (
            <span className="truncate">{formatAgentType(agentType)}</span>
          ) : null}
          {model ? (
            <span
              className="truncate"
              title={`${t("model.row.model")}: ${model}`}
            >
              {model}
            </span>
          ) : null}
          {status ? (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 ${
                active ? "text-accent/80" : ""
              }`}
            >
              {status}
              {active ? (
                <span aria-hidden className="agent-run-dot" />
              ) : null}
            </span>
          ) : null}
          {backgroundNotice ? (
            <span
              title={backgroundNotice}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-accent/25 bg-accent/10 px-1.5 text-[10px] text-accent/80"
            >
              <span aria-hidden className="size-1 rounded-full bg-accent/70" />
              {t("transcript.subagent.background")}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );

  // A run that has not reported a step yet has nothing to open into. The row
  // still holds its place, so the chevron arriving does not move anything.
  if (steps.length === 0 && !report && !output.omitted) {
    return (
      <div
        aria-label={t("transcript.subagent.label", { name })}
        title={brief}
        className="-mx-1.5 flex min-w-0 items-center gap-2 px-1.5 py-1"
      >
        <SubagentMascot
          name={name}
          state={state}
          active={active}
          runStatus={runStatus}
        />
        {label}
        <span className="size-3.5 shrink-0" />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        aria-expanded={open}
        aria-label={
          open
            ? t("transcript.work.hide", { name })
            : t("transcript.work.show", { name })
        }
        title={brief}
        onClick={onToggle}
        // An open row keeps the wash it lit up under the cursor, so the panel
        // below reads as hanging off it rather than off the transcript.
        className={`group -mx-1.5 flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors duration-200 hover:bg-content/8 ${
          open ? "bg-content/8" : ""
        }`}
      >
        <SubagentMascot
          name={name}
          state={state}
          active={active}
          runStatus={runStatus}
        />
        {label}
        <ChevronRight aria-hidden
          className={`size-3.5 shrink-0 text-content/35 transition-transform duration-200 group-hover:text-content/60 ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={1.75}
        />
      </button>
      <div className="zen-phase-body" data-open={open}>
        {bodyMounted ? (
          /*
           * No scroll window of its own. Each phase inside already keeps the
           * group the run is working in to a short pinned window; wrapping a
           * second window around them nests one 17.5rem scroller inside
           * another, and the inner one can never reach its own last row.
           */
          <div className="flex min-w-0 flex-col">
            {/*
             * The padding sits inside the clipped item: on the item itself it
             * would floor the collapsing grid track at 4px, so the exit could
             * never reach 0 and the unmount would pop.
             */}
            <div className="flex min-w-0 flex-col pb-1">
              <ActivityPhases
                blocks={stepBlocks}
                cwd={cwd}
                done={!active}
                padded={false}
                onOpenFile={onOpenFile}
                onOpenDiff={onOpenDiff}
              />
              {report && !backgroundNotice ? (
                <div className="zen-phase-step py-1">
                  {failed ? (
                    <pre className="min-w-0 whitespace-pre-wrap break-words font-mono text-[12px] leading-5 text-red-400/80">
                      {report}
                    </pre>
                  ) : (
                    <AgentMarkdown
                      text={report}
                      cwd={cwd}
                      onOpenFile={onOpenFile}
                    />
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The pixel mascot standing in for a subagent, hopping while it works. The
 * sprite is hashed off the agent's name, so the same reviewer keeps the same
 * face across a session and two agents in a row are told apart at a glance.
 */
function SubagentMascot({
  name,
  state,
  active = false,
  runStatus,
}: {
  name: string;
  state: ToolCallState;
  active?: boolean;
  runStatus?: "running" | "completed" | "failed" | "cancelled";
}) {
  const tone =
    state === "rejected" || runStatus === "failed"
      ? "text-red-400"
      : runStatus === "cancelled"
        ? "text-amber-400/85"
        : active
          ? "text-accent"
          : runStatus === "completed"
            ? "text-emerald-400/75"
            : state === "pending"
              ? "text-content/70"
              : "text-content/45";
  // The slot keeps the row's 14px icon width; the sprite sits a size smaller
  // inside it so it weighs the same as the line icons around it.
  return (
    <span className="flex size-3.5 shrink-0 items-center justify-center">
      <ProjectMascot
        project={name}
        active={active}
        className={`size-4 shrink-0 ${tone}`}
      />
    </span>
  );
}
