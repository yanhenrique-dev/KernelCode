/**
 * Sanitizers shared by the save and load paths. Fields are optional on disk,
 * so malformed rows are dropped instead of failing the whole session.
 */
import { persistableAttachment } from "../model/attachments";
import type { Block, QueuedMessage } from "../model/session";
import { HARNESSES } from "../model/session";
import type { DeliverableFile } from "../model/deliverables";

import { sanitizeNoteCard } from "./sessionMetaSanitize";

/** Re-exported so block serialization keeps a single import edge to the model. */
export { persistableAttachment };

/** Matches Rust `validate_id` — a path here fails the whole upsert. */
export function isPersistableId(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}

export function sanitizeMonoSessionCompletion(
  value: unknown,
): Block["monoSessionCompletion"] {
  if (!value || typeof value !== "object") return undefined;
  const completion = value as NonNullable<Block["monoSessionCompletion"]>;
  if (
    typeof completion.sessionId !== "string" ||
    !isPersistableId(completion.sessionId) ||
    typeof completion.title !== "string" ||
    !["completed", "failed", "cancelled"].includes(completion.status)
  )
    return undefined;
  return {
    sessionId: completion.sessionId,
    title: completion.title,
    status: completion.status,
    ...(typeof completion.sessionCount === "number" &&
    Number.isInteger(completion.sessionCount) &&
    completion.sessionCount > 1
      ? { sessionCount: completion.sessionCount }
      : {}),
  };
}

/** Pending images need their bytes until delivery; object URLs never survive reloads. */
export function sanitizeQueuedMessages(value: unknown): QueuedMessage[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const message = entry as QueuedMessage;
    if (
      typeof message.id !== "string" ||
      !isPersistableId(message.id) ||
      seen.has(message.id) ||
      typeof message.text !== "string"
    )
      return [];
    seen.add(message.id);
    const attachments = Array.isArray(message.attachments)
      ? message.attachments.flatMap((file) => {
          if (
            !file ||
            typeof file.id !== "string" ||
            typeof file.name !== "string" ||
            typeof file.mimeType !== "string" ||
            !["image", "audio", "file"].includes(file.kind) ||
            typeof file.size !== "number" ||
            !Number.isFinite(file.size) ||
            file.size < 0
          )
            return [];
          return [
            {
              ...persistableAttachment(file),
              ...(!file.path &&
              file.kind === "image" &&
              typeof file.data === "string"
                ? { data: file.data }
                : {}),
            },
          ];
        })
      : [];
    const noteMeta = sanitizeNoteCard(message.noteCard);
    const completion = sanitizeMonoSessionCompletion(
      message.monoSessionCompletion,
    );
    const noteCard =
      noteMeta && typeof message.noteCard?.body === "string"
        ? { ...noteMeta, body: message.noteCard.body }
        : undefined;
    const handoff = message.handoffCard;
    const handoffCard =
      handoff &&
      typeof handoff.brief === "string" &&
      HARNESSES.includes(handoff.from) &&
      HARNESSES.includes(handoff.to)
        ? handoff
        : undefined;
    if (
      !message.text.trim() &&
      !attachments.length &&
      !noteCard &&
      !handoffCard
    )
      return [];
    return [
      {
        id: message.id,
        ...(typeof message.blockId === "string" &&
        isPersistableId(message.blockId)
          ? { blockId: message.blockId }
          : {}),
        text: message.text,
        attachments,
        ...(noteCard ? { noteCard } : {}),
        ...(handoffCard ? { handoffCard } : {}),
        ...(completion ? { monoSessionCompletion: completion } : {}),
        ...(["default", "plan", "build", "orchestrate"].includes(
          message.intent ?? "",
        )
          ? { intent: message.intent }
          : {}),
        ...(typeof message.error === "string" && message.error
          ? { error: message.error }
          : {}),
      },
    ];
  });
}

/**
 * Keeps the files a turn pinned. The list is small and user-authored, so a
 * blank path, a duplicate or a name that is not a string is dropped rather
 * than persisted: a reload must not resurrect a card that points nowhere.
 */
export function sanitizeDeliverables(
  value: readonly DeliverableFile[] | undefined,
): DeliverableFile[] | undefined {
  if (!value?.length) return undefined;
  const seen = new Set<string>();
  const files: DeliverableFile[] = [];
  for (const file of value) {
    const path = typeof file?.path === "string" ? file.path.trim() : "";
    if (!path || seen.has(path)) continue;
    seen.add(path);
    const name =
      typeof file.name === "string" && file.name.trim()
        ? file.name.trim()
        : (path.split(/[/\\]/).filter(Boolean).pop() ?? path);
    files.push({ path, name });
  }
  return files.length > 0 ? files : undefined;
}
