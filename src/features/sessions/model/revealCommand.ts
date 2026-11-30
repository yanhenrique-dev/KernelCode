import type { Block } from "./session";

/**
 * The panel beside the conversation asks the transcript to show a command.
 * They live in different panes with no shared parent state, so the request
 * travels as a window event, like the other cross-surface actions.
 */
export const REVEAL_COMMAND_EVENT = "kernelcode:reveal-command";

export type RevealCommandTarget = {
  /** Provider call id, when the transcript read the command back. */
  callId?: string;
  /** The command text, used when only the live shell is known. */
  command: string;
};

/** Scroll the conversation to a command and flash it. */
export function requestRevealCommand(target: RevealCommandTarget): void {
  window.dispatchEvent(
    new CustomEvent<RevealCommandTarget>(REVEAL_COMMAND_EVENT, {
      detail: target,
    }),
  );
}

/**
 * The transcript block that ran a command: the provider call id is exact,
 * the command text is the fallback for a command still running. Newest first,
 * so a repeated command lands on the most recent run.
 */
export function findRevealBlock(
  blocks: readonly Block[],
  target: RevealCommandTarget,
): string | null {
  const command = target.command.trim().toLowerCase();
  for (let index = blocks.length - 1; index >= 0; index--) {
    const block = blocks[index];
    if (block.role !== "tool" && block.role !== "approval") continue;
    if (target.callId && block.tool?.callId === target.callId) {
      return block.id;
    }
    if (!command) continue;
    const text = `${block.text}\n${block.tool?.title ?? ""}`.toLowerCase();
    if (text.includes(command)) return block.id;
  }
  return null;
}
