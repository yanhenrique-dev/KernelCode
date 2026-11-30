import { invoke } from "../../../platform/tauri/invoke";

/** Grant a session the notes-only CLI token, scoped to one project. */
export function enableNotesAccess(sessionId: string, cwd: string): Promise<void> {
  return invoke("notes_access_enable", { sessionId, cwd });
}

/** Revoke the token this window granted to a session. */
export function disableNotesAccess(sessionId: string): Promise<void> {
  return invoke("notes_access_disable", { sessionId });
}
