import { isEditTool } from "../../../integrations/harness/core/preview";
import { interruptMessage } from "./inFlight";
import type { Block } from "./session";
import { isHiddenTool, needsApproval } from "./transcriptToolActivity";

/**
 * A system row the reader must not miss — an error, or the note that a quit
 * cut the turn short. Sessions persisted before the `notice` tag still carry
 * the interrupt's literal text, so it is recognised by content as well.
 */
export function isNoticeBlock(block: Block): boolean {
  return (
    block.role === "system" &&
    (!!block.notice || block.text === interruptMessage())
  );
}

/** Turn chrome the trail absorbed: a status ping, not a notice. */
export function isStatusStep(block: Block): boolean {
  return block.role === "system" && !block.interjection;
}

/**
 * Foldable work: tool calls, thinking, and edits. An edit still awaiting
 * approval stays out — you cannot judge a diff you cannot see.
 *
 * A status row ("Advisor reviewed this turn") is turn chrome, not transcript
 * text: it joins the work around it instead of splitting the group. An
 * interjection stays a standalone block while the turn is live — the reader
 * should see it land — and joins the trail only once the turn settles, which
 * is the caller's branch to make. A notice — an error, an interruption — is
 * neither work nor chrome, so it keeps its own row live and settled alike.
 */
export function isActivityBlock(block: Block): boolean {
  if (isThinkingBlock(block)) return true;
  if (block.role === "system") {
    return !block.interjection && !isNoticeBlock(block);
  }
  if (block.role !== "tool" && block.role !== "approval") return false;
  if (
    isEditTool(
      block.tool?.kind,
      block.text || block.tool?.title,
      block.tool?.preview,
    ) &&
    needsApproval(block)
  ) {
    return false;
  }
  return !isHiddenTool(block);
}

/** Reasoning the agent streams while it works. */
export function isThinkingBlock(block: Block): boolean {
  return block.role === "reasoning" && !!block.text.trim();
}

export function isToolBlock(block: Block): boolean {
  return block.role === "tool" || block.role === "approval";
}

/** Assistant prose with something in it. */
export function isProseBlock(block: Block): boolean {
  return block.role === "assistant" && !!block.text.trim();
}

/**
 * The block a live row draws as its current activity: a pending approval wins,
 * then the newest tool, thought, reply or preparing handoff. Live-agent cards
 * and the shell signature must agree on it, so the rule lives here once.
 */
export function lastActivityBlock(blocks: readonly Block[]): Block | undefined {
  const pending = blocks.find(needsApproval);
  if (pending) return pending;
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (isToolBlock(block)) return block;
    if (isThinkingBlock(block)) return block;
    if (isProseBlock(block)) return block;
    if (block.role === "handoff" && block.handoff?.status === "preparing") {
      return block;
    }
  }
  return undefined;
}

/** First paragraph of a folded prose block, stripped to one plain line. */
export function proseSummary(text: string): string {
  const body = text.replace(/```[\s\S]*?(?:```|$)/g, " ");
  const paragraph =
    body
      .split(/\n\s*\n/)
      .map((part) => part.trim())
      .find(Boolean) ?? "";
  return paragraph
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}
