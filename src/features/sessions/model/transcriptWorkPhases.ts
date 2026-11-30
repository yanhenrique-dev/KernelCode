import {
  isAgentTool,
  isEditTool,
  isExecuteTool,
  isReadTool,
  isSearchTool,
} from "../../../integrations/harness/core/preview";
import type { Block } from "./session";
import {
  isProseBlock,
  isStatusStep,
  isThinkingBlock,
  isToolBlock,
} from "./transcriptBlocks";
import { toolCallLabel } from "./transcriptToolActivity";

/**
 * What a run of tool calls was for. Reads and searches are one thing — looking
 * around — so a grep followed by the file it turned up stays one group.
 */
export type ActivityWorkKind = "research" | "edit" | "run" | "agent" | "other";

/** A work kind, or a group the agent only narrated: a thought, or a note. */
export type ActivityPhaseKind = ActivityWorkKind | "think" | "note";

/**
 * One chunk of a turn: the line the agent wrote before it started ("now I need
 * to find the theme provider"), and the calls that line introduced.
 */
export type ActivityPhase = {
  id: string;
  kind: ActivityPhaseKind;
  /** The agent's own words for this run, when it wrote some. */
  headline?: Block;
  steps: Block[];
};

/** Ties break towards the kind that changed the most: an edit outranks a read. */
const WORK_KIND_ORDER: ActivityWorkKind[] = [
  "edit",
  "run",
  "agent",
  "research",
  "other",
];

export function toolCategory(block: Block): ActivityWorkKind {
  const kind = block.tool?.kind;
  const title = block.text || block.tool?.title;
  const preview = block.tool?.preview;
  const label = toolCallLabel(block);
  if (isAgentTool(kind, title)) return "agent";
  if (isEditTool(kind, title, preview)) return "edit";
  if (isSearchTool(kind, title, preview)) return "research";
  if (isReadTool(kind, title, preview)) return "research";
  if (/^(?:Edit|Write)\s+\S/i.test(label)) return "edit";
  if (/^(?:Read|List|Find)\b/i.test(label)) return "research";
  if (isExecuteTool(kind, title)) return "run";
  return "other";
}

/**
 * Splits a turn's activity into labelled groups. Only the agent saying what it
 * is about to do starts a new one: a run of work is one group however many
 * shapes it takes, so a read, two edits and a test run read as one thing done
 * rather than three rows of chrome.
 */
export function buildActivityPhases(blocks: Block[]): ActivityPhase[] {
  const phases: ActivityPhase[] = [];
  let current: ActivityPhase | undefined;
  const counts = new Map<ActivityWorkKind, number>();

  const open = (kind: ActivityPhaseKind, headline?: Block) => {
    current = { id: headline?.id ?? "", kind, headline, steps: [] };
    counts.clear();
    phases.push(current);
    return current;
  };

  for (const block of blocks) {
    // Reasoning is a step, never a header. The agent's own words title a
    // group; the thinking behind them belongs inside it, where it reads as
    // working out rather than as another thing the agent said.
    if (isThinkingBlock(block)) {
      if (!current) current = open("think");
      current.steps.push(block);
      if (!current.id) current.id = block.id;
      continue;
    }
    if (isProseBlock(block)) {
      const narrating = current?.kind === "think" || current?.kind === "note";
      // A line after work has started is the title of what comes next, not a
      // footnote to what just happened.
      if (!current || !narrating) {
        current = open("note", block);
      } else if (!current.headline) {
        // A group that opened on a thought takes the agent's words as its
        // title, keeping the id it already has so the group is not remounted.
        current.headline = block;
        current.kind = "note";
      } else {
        current.steps.push(block);
      }
      continue;
    }
    // Status rows and interjections are steps, never headlines: a note the
    // turn absorbed joins the group it landed in rather than titling one.
    if (block.role === "system") {
      if (!current) current = open("note");
      current.steps.push(block);
      if (!current.id) current.id = block.id;
      continue;
    }
    if (!current) current = open(toolCategory(block));
    current.steps.push(block);
    // Count each call once. Rescanning the growing group here makes long
    // tool runs quadratic, including work hidden behind a transcript fold.
    if (isToolBlock(block)) {
      const kind = toolCategory(block);
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
      current.kind = dominantCountedWorkKind(counts) ?? current.kind;
    }
    if (!current.id) current.id = block.id;
  }

  return phases;
}

function dominantWorkKind(steps: Block[]): ActivityWorkKind | undefined {
  const counts = new Map<ActivityWorkKind, number>();
  for (const block of steps) {
    if (!isToolBlock(block)) continue;
    const kind = toolCategory(block);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  return dominantCountedWorkKind(counts);
}

function dominantCountedWorkKind(
  counts: ReadonlyMap<ActivityWorkKind, number>,
): ActivityWorkKind | undefined {
  let best: ActivityWorkKind | undefined;
  for (const kind of WORK_KIND_ORDER) {
    const count = counts.get(kind) ?? 0;
    if (count > 0 && (!best || count > (counts.get(best) ?? 0))) best = kind;
  }
  return best;
}

/** The icon a run of work answers to: whatever it did most of. */
export function workKind(steps: Block[]): ActivityPhaseKind {
  return (
    dominantWorkKind(steps) ??
    (steps.some((block) => block.interjection) ||
    (steps.length > 0 && steps.every(isStatusStep))
      ? "note"
      : "think")
  );
}
