import { isAgentTool } from "../../../integrations/harness/core/preview";
import { t as enT, type Translate } from "../../../shared/lib/locale";
import type { Block } from "./session";
import { allModels } from "./models";
import { isToolBlock } from "./transcriptBlocks";
import { needsApproval, toolCallState } from "./transcriptToolActivity";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export function hasRunningSubagent(blocks: Block[]): boolean {
  return blocks.some(
    (block) => isSubagentBlock(block) && toolCallState(block) === "pending",
  );
}

/**
 * A delegated run: the tool call that spawned a subagent. One still waiting on
 * you is not one yet — it stays in the work trail, where its approval controls
 * are.
 */
export function isSubagentBlock(block: Block): boolean {
  return (
    isToolBlock(block) &&
    !needsApproval(block) &&
    isAgentTool(block.tool?.kind, block.text || block.tool?.title)
  );
}

/**
 * The whole brief a run was spawned with. Providers put the instructions here,
 * so this can be a paragraph; it belongs on a tooltip, not on a row.
 */
export function subagentBrief(
  block: Block,
  tr: Translate = enTranslate,
): string {
  const name =
    block.agentRun?.name?.trim() ||
    (block.text || block.tool?.title || "").trim();
  const stripped = name
    .replace(/^(?:agent|task|subagent)\b[\s:·-]*/i, "")
    .trim();
  return stripped || tr("transcript.subagent.unnamed");
}

/** Past this a name stops being a name and starts being the brief again. */
const MAX_SUBAGENT_NAME = 56;

/**
 * What to call a run on its row. A row is one line next to a live status, so
 * take the brief's first sentence and cap it on a word — the full text stays
 * one hover away.
 */
export function subagentName(
  block: Block,
  tr: Translate = enTranslate,
): string {
  const brief = subagentBrief(block, tr);
  const sentence = (brief.match(/^[^.!?]*[.!?]?/)?.[0] ?? brief).trim();
  const name = sentence || brief;
  if (name.length <= MAX_SUBAGENT_NAME) return name;
  const cut = name.slice(0, MAX_SUBAGENT_NAME);
  const space = cut.lastIndexOf(" ");
  const trimmed = space > MAX_SUBAGENT_NAME / 2 ? cut.slice(0, space) : cut;
  return `${trimmed.replace(/[\s,;:]+$/, "")}\u2026`;
}

export function subagentModelName(block: Block): string | undefined {
  const id = block.agentRun?.model?.trim();
  if (!id || /^(?:auto|default|inherit|unspecified)$/i.test(id))
    return undefined;
  return (
    allModels().find((model) => model.id === id || model.nativeId === id)
      ?.name ?? id
  );
}

/**
 * What a delegated run handed back: its report, or the reason it died. The
 * provider puts both in the tool result, so a finished run always has the one
 * thing worth reading at the end of its trail. A provider reports the child's last
 * assistant message on the finish notification instead, so that wins.
 */
export function subagentReport(
  block: Block,
  detail = block.tool?.detail,
): string | undefined {
  const summary = block.agentRun?.summary?.trim();
  if (summary) return summary;
  if (toolCallState(block) === "pending") return undefined;
  return detail?.trim() || undefined;
}

/** A failed delegated call must stay visible even when the work trail folds. */
export function subagentFailureSummary(
  blocks: Block[],
  tr: Translate = enTranslate,
): string | undefined {
  const failed = blocks.filter(
    (block) =>
      isToolBlock(block) &&
      isAgentTool(block.tool?.kind, block.text || block.tool?.title) &&
      toolCallState(block) === "rejected",
  ).length;
  if (failed === 0) return undefined;
  return failed === 1
    ? tr("transcript.summary.subagent_failed.one")
    : tr("transcript.summary.subagent_failed.other", { count: failed });
}
