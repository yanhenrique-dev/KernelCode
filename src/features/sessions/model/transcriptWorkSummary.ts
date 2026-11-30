import { isSearchTool } from "../../../integrations/harness/core/preview";
import { hasReadableText } from "../../../shared/lib/text";
import { leafName } from "../../files/model/fileName";
import { t as enT, type Translate } from "../../../shared/lib/locale";
import { kernelcodeWorkSummary } from "./kernelcodeToolCall";
import type { Block } from "./session";
import {
  isStatusStep,
  isToolBlock,
  proseSummary,
} from "./transcriptBlocks";
import { subagentFailureSummary } from "./transcriptSubagents";
import { toolCallLabel, toolCallState } from "./transcriptToolActivity";
import {
  toolCategory,
  type ActivityPhase,
  type ActivityWorkKind,
} from "./transcriptWorkPhases";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

type PhaseTally = {
  /** The kinds of work in the group, in the order the agent first did them. */
  order: ActivityWorkKind[];
  reads: Set<string>;
  edits: Set<string>;
  searches: number;
  runs: number;
  /** Commands the agent left running when it yielded, and how many still are. */
  background: number;
  backgroundLive: number;
  agents: number;
  others: number;
  /** Interjections the turn absorbed. Status rows count nowhere. */
  notes: number;
};

function tallySteps(steps: Block[]): PhaseTally {
  const tally: PhaseTally = {
    order: [],
    reads: new Set(),
    edits: new Set(),
    searches: 0,
    runs: 0,
    background: 0,
    backgroundLive: 0,
    agents: 0,
    others: 0,
    notes: 0,
  };
  for (const block of steps) {
    if (block.interjection) {
      tally.notes += 1;
      continue;
    }
    if (!isToolBlock(block)) continue;
    const kind = block.tool?.kind;
    const title = block.text || block.tool?.title;
    const preview = block.tool?.preview;
    const label = toolCallLabel(block);
    const labelledTarget = label.match(
      /^(?:Read|List|Edit|Write)\s+(.+)$/i,
    )?.[1];
    const target =
      preview?.path ?? preview?.fileName ?? labelledTarget ?? block.id;
    const category = toolCategory(block);
    if (!tally.order.includes(category)) tally.order.push(category);
    switch (category) {
      case "edit":
        tally.edits.add(target);
        break;
      case "agent":
        tally.agents += 1;
        break;
      case "run":
        // A background row is the same command again, waited on. It says
        // what the wait is, not one more command run.
        if (block.tool?.background) {
          tally.background += 1;
          if (toolCallState(block) === "pending") tally.backgroundLive += 1;
        } else tally.runs += 1;
        break;
      case "research":
        if (/^Find\b/i.test(label) || isSearchTool(kind, title, preview)) {
          tally.searches += 1;
        } else tally.reads.add(target);
        break;
      case "other":
        tally.others += 1;
        break;
    }
  }
  return tally;
}

function fileLabel(paths: Set<string>, tr: Translate): string {
  const [first] = paths;
  if (paths.size === 1 && first) return leafName(first) || first;
  return tr("work.n_files", { n: paths.size });
}

/** What the calls of one kind add up to: "Edited 2 files", "Ran 3 commands". */
function workSummary(
  kind: ActivityWorkKind,
  tally: PhaseTally,
  live: boolean,
  tr: Translate,
): string {
  switch (kind) {
    case "edit":
      return live
        ? tr("work.edit_live", { files: fileLabel(tally.edits, tr) })
        : tr("work.edit_past", { files: fileLabel(tally.edits, tr) });
    case "research":
      if (tally.reads.size > 0 && tally.searches === 0) {
        return live
          ? tr("work.read_live", { lines: fileLabel(tally.reads, tr) })
          : tr("work.read_past", { lines: fileLabel(tally.reads, tr) });
      }
      if (tally.reads.size === 0) {
        return live ? tr("work.search_live") : tr("work.search_past");
      }
      return live ? tr("work.explore_live") : tr("work.explore_past");
    case "run":
      if (tally.backgroundLive > 0) return tr("work.background_live");
      if (tally.runs === 0 && tally.background > 0) {
        return tr("work.background_done");
      }
      return tally.runs === 1
        ? live
          ? tr("work.run_one_live")
          : tr("work.run_one_past")
        : `${live ? tr("work.running_command") : tr("work.run_many_past", { n: tally.runs })}`;
    case "agent":
      return tally.agents === 1
        ? live
          ? tr("work.agent_one_live")
          : tr("work.agent_one_past")
        : `${live ? tr("work.running_agent") : tr("work.agent_many_past", { n: tally.agents })}`;
    case "other":
      return tally.others === 1
        ? live
          ? tr("work.tool_one_live")
          : tr("work.tool_one_past")
        : `${live ? tr("work.using_tool") : tr("work.tool_many_past", { n: tally.others })}`;
  }
}

/** The kind of work the group is in the middle of: its most recent call. */
function currentWorkKind(steps: Block[]): ActivityWorkKind | undefined {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    if (isToolBlock(steps[index])) return toolCategory(steps[index]);
  }
  return undefined;
}

/**
 * What a run of work adds up to, one clause per kind: "Read 3 files · Edited 2
 * files · Ran a command". While the run is live, the clause for the call in
 * flight is present tense, so "Running 2 commands" settles to "Ran 2 commands"
 * when it folds. Interjections the turn absorbed ride along as a trailing
 * "N notes" clause; a group holding nothing but notes is just that clause.
 */
export function workSummaryLine(
  steps: Block[],
  live = false,
  tr: Translate = enTranslate,
): string {
  const appSummary = kernelcodeWorkSummary(steps, live, tr);
  if (appSummary) return appSummary;
  const tally = tallySteps(steps);
  const notes =
    tally.notes === 1
      ? tr("work.notes_one")
      : tally.notes > 1
        ? tr("work.notes_many", { n: tally.notes })
        : "";
  if (tally.order.length === 0) {
    if (notes) return notes;
    if (steps.length > 0 && steps.every(isStatusStep)) {
      return tr("work.status_update");
    }
    return live ? tr("work.thinking") : tr("work.thought");
  }
  const running = live ? currentWorkKind(steps) : undefined;
  return [
    ...tally.order.map((kind) =>
      workSummary(kind, tally, kind === running, tr),
    ),
    ...(notes ? [notes] : []),
  ].join(" · ");
}

/**
 * The group's header: the agent's own line if it wrote one, otherwise what the
 * calls add up to.
 */
export function activityPhaseTitle(
  phase: ActivityPhase,
  live = false,
  tr: Translate = enTranslate,
): string {
  const failure = subagentFailureSummary(phase.steps, tr);
  if (failure) return failure;
  if (phase.headline) {
    const summary = proseSummary(phase.headline.text);
    if (hasReadableText(summary)) return summary;
    if (!summary)
      return phase.headline.role === "reasoning"
        ? tr("transcript.thinking_plain")
        : tr("transcript.working_cap");
  }
  return workSummaryLine(phase.steps, live, tr);
}
