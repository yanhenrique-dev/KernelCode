import type { Block, Session } from "./session";

/** A file the user pinned as an output of the conversation. */
export type DeliverableFile = {
  path: string;
  name: string;
};

/** Fired by the card's remove action; the workspace drops it from the turn. */
export const REMOVE_DELIVERABLE_EVENT = "kernelcode:remove-deliverable";
export type RemoveDeliverableDetail = { path: string };

/** Fired by the explorer menu; the workspace appends it to the active turn. */
export const MARK_DELIVERABLE_EVENT = "kernelcode:mark-deliverable";
export type MarkDeliverableDetail = { path: string };

export function deliverableFromPath(path: string): DeliverableFile {
  const name = path.split(/[/\\]/).filter(Boolean).pop() ?? path;
  return { path, name };
}

/** Adds the file to the last turn that can carry it, ignoring duplicates. */
export function addDeliverable(session: Session, path: string): Session {
  const file = deliverableFromPath(path);
  const index = lastTurnBlockIndex(session.blocks);
  if (index < 0) return session;
  const block = session.blocks[index];
  const current = block.deliverables ?? [];
  if (current.some((entry) => entry.path === file.path)) return session;
  const blocks = [...session.blocks];
  blocks[index] = { ...block, deliverables: [...current, file] };
  return { ...session, blocks };
}

export function removeDeliverable(session: Session, path: string): Session {
  let changed = false;
  const blocks = session.blocks.map((block) => {
    if (!block.deliverables?.some((entry) => entry.path === path)) return block;
    changed = true;
    return {
      ...block,
      deliverables: block.deliverables.filter((entry) => entry.path !== path),
    };
  });
  return changed ? { ...session, blocks } : session;
}

/** Every file pinned in a turn, in the order it was added. */
export function deliverablesOf(
  blocks: readonly Block[],
): DeliverableFile[] {
  const seen = new Map<string, DeliverableFile>();
  for (const block of blocks)
    for (const file of block.deliverables ?? []) seen.set(file.path, file);
  return [...seen.values()];
}

/** The newest block that belongs to a user turn and can hold the files. */
function lastTurnBlockIndex(blocks: readonly Block[]): number {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    if (blocks[index].role === "user") return index;
  }
  return -1;
}
