import {
  t as enT,
  type LocaleKey,
  type Translate,
} from "../../../shared/lib/locale";
import { isReadTool } from "../../../integrations/harness/core/preview";
import type { Block } from "./session";
import {
  isProseBlock,
  isThinkingBlock,
  isToolBlock,
  needsApproval,
  subagentFailureSummary,
  toolCategory,
  workKind,
  workSummaryLine,
  type ActivityPhaseKind,
} from "./transcriptActivity";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

const THINKING_KEYS: LocaleKey[] = [
  "work.thinking.thinking",
  "work.thinking.pondering",
  "work.thinking.considering",
  "work.thinking.working",
];

export type MonoWorkStatus = {
  key: string;
  label: string;
  kind: ActivityPhaseKind;
  active: boolean;
};

/** A short status for the latest activity, stable across its streamed chunks. */
export function monoWorkStatus(
  blocks: Block[],
  active: boolean,
  tr: Translate = enTranslate,
): MonoWorkStatus {
  if (!active) {
    return {
      key: "summary",
      label: subagentFailureSummary(blocks, tr) ?? workSummaryLine(blocks, false, tr),
      kind: workKind(blocks),
      active: false,
    };
  }
  const waiting = blocks.find(needsApproval);
  if (waiting) {
    return {
      key: `approval:${waiting.id}`,
      label: tr("work.waiting_approval"),
      kind: toolCategory(waiting),
      active: true,
    };
  }
  let thought = -1;
  let latest: Block | undefined;
  for (const block of blocks) {
    if (isProseBlock(block) || isThinkingBlock(block)) {
      thought += 1;
      latest = block;
    } else if (isToolBlock(block)) {
      latest = block;
    }
  }
  if (!latest || !isToolBlock(latest)) {
    return {
      key: latest?.id ?? "thinking",
      label: tr(THINKING_KEYS[Math.max(0, thought) % THINKING_KEYS.length]),
      kind: "think",
      active: true,
    };
  }
  const kind = toolCategory(latest);
  const label = {
    run: tr("work.running_command"),
    edit: tr("work.editing_file"),
    research: isReadTool(
      latest.tool?.kind,
      latest.text || latest.tool?.title,
      latest.tool?.preview,
    )
      ? tr("work.reading_file")
      : tr("work.exploring_project"),
    agent: tr("work.running_agent"),
    other: tr("work.using_tool"),
  }[kind];
  return { key: latest.id, label, kind, active: true };
}
