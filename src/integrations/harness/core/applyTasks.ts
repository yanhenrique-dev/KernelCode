import type {
  Block,
  Session,
  TaskListItem,
} from "../../../features/sessions/model/session";
import { taskListText } from "../../../features/sessions/model/taskList";
import { lastMatchingBlock } from "./applyHelpers";
import { appendBlock } from "./applyStreams";
import type { HarnessEvent } from "./types";

function upsertTaskList(
  session: Session,
  event: Extract<HarnessEvent, { type: "tasks.updated" }>,
): Session {
  const key = event.key?.trim() || undefined;
  const lastUser = lastMatchingBlock(
    session.blocks,
    (block) => block.role === "user",
  );
  const existing = lastMatchingBlock(session.blocks, (block, index) => {
    if (block.role !== "tasks") return false;
    if (key) {
      if (block.taskList?.key !== key) return false;
      // A list from another provider conversation stays as history.
      return (
        !event.providerSessionId ||
        block.taskList?.providerSessionId === event.providerSessionId
      );
    }
    return index > lastUser;
  });
  const previousItems =
    existing >= 0 ? session.blocks[existing].taskList?.items : undefined;
  const previousTurn =
    existing >= 0 ? session.blocks[existing].taskList?.turn : undefined;
  const turn = event.turn ?? previousTurn;
  const items = previousItems
    ? event.merge
      ? mergeTaskListItems(previousItems, event.items)
      : event.authoritative
        ? event.items
        : preserveTaskListLabels(previousItems, event.items)
    : event.items;

  if (items.length === 0) {
    if (existing < 0) return session;
    return {
      ...session,
      blocks: session.blocks.filter((_, index) => index !== existing),
    };
  }

  const taskList = {
    ...(key ? { key } : {}),
    ...(event.providerSessionId
      ? { providerSessionId: event.providerSessionId }
      : {}),
    ...(turn != null ? { turn } : {}),
    // A new snapshot reopens the list: it is work in flight until the turn
    // that wrote it ends.
    settled: false,
    ...(event.explanation?.trim()
      ? { explanation: event.explanation.trim() }
      : {}),
    items,
  };
  const text = taskListText(items);
  if (existing >= 0) {
    const blocks = session.blocks.slice();
    blocks[existing] = {
      ...blocks[existing],
      text,
      taskList,
    };
    return { ...session, blocks };
  }

  return appendBlock(session, {
    id: crypto.randomUUID(),
    role: "tasks",
    text,
    taskList,
  });
}

function mergeTaskListItems(
  existing: TaskListItem[],
  updates: TaskListItem[],
): TaskListItem[] {
  if (updates.length === 0) return existing;
  const items = existing.slice();
  const indexById = new Map<string, number>();
  for (let index = 0; index < items.length; index += 1) {
    const id = items[index].id;
    if (id) indexById.set(id, index);
  }

  for (const update of updates) {
    const index = update.id
      ? (indexById.get(update.id) ??
        items.findIndex((item) => item.text === update.text))
      : items.findIndex((item) => item.text === update.text);
    if (index < 0) {
      items.push(update);
      if (update.id) indexById.set(update.id, items.length - 1);
      continue;
    }
    const current = items[index];
    items[index] = {
      ...(current.id || update.id ? { id: current.id ?? update.id } : {}),
      // A merge update changes state. Full snapshots remain responsible for
      // intentional task renames or reordered lists.
      text: current.text,
      status: update.status,
    };
  }
  return items;
}

function preserveTaskListLabels(
  existing: TaskListItem[],
  snapshot: TaskListItem[],
): TaskListItem[] {
  const existingById = new Map(
    existing.flatMap((item) => (item.id ? [[item.id, item] as const] : [])),
  );
  return snapshot.map((item) => {
    const previous = item.id ? existingById.get(item.id) : undefined;
    return previous && previous.text !== item.text
      ? { ...item, text: previous.text }
      : item;
  });
}

function settleOpenTaskList(block: Block): Block {
  if (block.role !== "tasks" || !block.taskList || block.taskList.settled) {
    return block;
  }
  return { ...block, taskList: { ...block.taskList, settled: true } };
}

function settleTaskListsForTurn(
  session: Session,
  providerTurnId: string,
): Session {
  const turn = Number(providerTurnId);
  if (!Number.isFinite(turn)) return session;
  let changed = false;
  const blocks = session.blocks.map((block) => {
    if (block.role !== "tasks" || !block.taskList) return block;
    if (block.taskList.settled) return block;
    if (block.taskList.turn !== turn) return block;
    changed = true;
    return { ...block, taskList: { ...block.taskList, settled: true } };
  });
  return changed ? { ...session, blocks } : session;
}

/**
 * A stopped turn parks a running checklist item instead of claiming it
 * finished. Returns null when there is no live task list to settle.
 */
export function stopTaskListProgress(block: Block): Block | null {
  const current = block.taskList;
  if (!current?.items.some((item) => item.status === "in_progress")) {
    return null;
  }
  const items = current.items.map((item) =>
    item.status === "in_progress"
      ? { ...item, status: "pending" as const }
      : item,
  );
  return {
    ...block,
    text: taskListText(items),
    taskList: { ...current, items },
  };
}

export {
  settleOpenTaskList,
  settleTaskListsForTurn,
  upsertTaskList,
};
