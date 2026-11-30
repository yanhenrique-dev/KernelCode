/**
 * In-memory composer drafts, keyed by session id.
 *
 * SessionPane keeps the text you are typing in a React ref so retyping while
 * the pane stays mounted does not re-render on every keystroke. A plain ref
 * only lives as long as that one component instance though: closing a
 * session's pane (or moving it to another split) unmounts SessionPane, and
 * the ref - and whatever you had typed - is gone with no warning the moment
 * it remounts.
 *
 * This module-level map survives that, because it lives outside the React
 * tree for as long as the app process is running: the draft comes back when
 * the pane for that session opens again.
 *
 * It does not survive an app restart or a full reload - that needs the
 * draft written into the session's persisted record on disk, which is a
 * separate, larger change (touches the Rust-side session_upsert schema
 * too).
 */
import type { McpTag } from "./mcpPicker";
import type { Attachment } from "./session";
import { revokeAttachment } from "./attachments";

const drafts = new Map<string, string>();
const mcpTags = new Map<string, McpTag[]>();
const draftAttachments = new Map<string, Attachment[]>();

export function getComposerDraft(sessionId: string): string | undefined {
  return drafts.get(sessionId);
}

export function setComposerDraft(sessionId: string, text: string): void {
  if (text) {
    drafts.set(sessionId, text);
  } else {
    drafts.delete(sessionId);
    mcpTags.delete(sessionId);
  }
}

export function getComposerDraftAttachments(
  sessionId: string,
): Attachment[] | undefined {
  return draftAttachments.get(sessionId);
}

/**
 * The composer owns the attachment objects and their preview URLs while it is
 * mounted. This cache keeps the same objects across an unmount so moving a
 * session to another split does not silently drop unsent files.
 */
export function setComposerDraftAttachments(
  sessionId: string,
  attachments: Attachment[],
): void {
  if (attachments.length > 0) {
    draftAttachments.set(sessionId, attachments);
  } else {
    draftAttachments.delete(sessionId);
  }
}

export function getComposerMcpTags(sessionId: string): McpTag[] {
  return mcpTags.get(sessionId) ?? [];
}

export function setComposerMcpTags(sessionId: string, tags: McpTag[]): void {
  if (tags.length > 0) {
    mcpTags.set(sessionId, tags);
  } else {
    mcpTags.delete(sessionId);
  }
}

export function clearComposerDraft(sessionId: string): void {
  drafts.delete(sessionId);
  mcpTags.delete(sessionId);
  const attachments = draftAttachments.get(sessionId) ?? [];
  for (const file of attachments) revokeAttachment(file);
  draftAttachments.delete(sessionId);
}
