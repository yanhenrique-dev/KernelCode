import { invoke } from "../../../platform/tauri/invoke";
import type { SessionReminder } from "../model/sessionReminders";

/** The reminder commands. The labels and derived times stay in model/. */
export function listReminders(): Promise<SessionReminder[]> {
  return invoke("reminder_list");
}

export function setReminders(
  sessionIds: readonly string[],
  dueAt: number,
): Promise<void> {
  return invoke("reminder_set", { sessionIds, dueAt });
}

export function clearReminders(
  sessionIds: readonly string[],
  expectedDueAt?: number,
): Promise<void> {
  return invoke("reminder_clear", {
    sessionIds,
    expectedDueAt: expectedDueAt ?? null,
  });
}
