/**
 * Facade for the persisted session store. The Tauri commands and their SQL
 * live in Rust; this module only re-exports the client-side seams:
 *
 * - `sessionRecord` maps database rows to sessions and owns the public types.
 * - `sessionPersistence` decides what gets written and fingerprints saves.
 * - `sessionPersistValidation` sanitizes queued rows and linked work items.
 * - `sessionBlockSanitize` / `sessionNestedSanitize` clean stored blocks.
 * - `sessionReads` / `sessionWrites` wrap the read and write commands.
 */

export type {
  MonoTranscriptPage,
  SessionRecord,
  SessionSearchHit,
  SessionSearchResult,
  SessionSummary,
} from "./sessionRecord";

export {
  persistFingerprint,
  sanitizeLinkedWorkItem,
  sanitizeSessionForPersist,
  shouldPersistSession,
} from "./sessionPersistence";

export { isPersistableId } from "./sessionPersistValidation";

export {
  cancelSessionSearch,
  findMonoTranscript,
  getMonoTranscriptPage,
  getSession,
  listLinkedSessions,
  listSessionsByProject,
  loadToolDetail,
  MONO_PAGE_TURNS,
  readSession,
  rebaseProjectSessions,
  searchSessions,
} from "./sessionReads";

export {
  deleteSession,
  discardDraftSessionRecord,
  flushSessionWrites,
  listInFlightSessions,
  loadWorkspaceSnapshot,
  replaceInFlightSessions,
  saveWorkspaceSnapshot,
  setSessionArchived,
  setSessionLinkedWorkItem,
  setSessionPinned,
  upsertSession,
} from "./sessionWrites";
