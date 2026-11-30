import { listen } from "../../../platform/tauri/events";
import { invoke } from "../../../platform/tauri/invoke";
import {
  AUTOMATIONS_CHANGED,
  applyTriggers,
  automationTriggers,
  draftFromAutomation,
  nextTriggersRunAt,
  overdueTriggerOccurrences,
  type Automation,
  type AutomationDraft,
  type AutomationRun,
  type AutomationRunStatus,
  type AutomationUpsert,
  type DueAutomationRun,
} from "../model/automations";

const LOCAL_CHANGED = "kernelcode:automations-local-changed";

let cachedAutomations: Automation[] | null = null;

/** Last successful list, for an immediate first render while refreshing. */
export function peekAutomations(): Automation[] | null {
  return cachedAutomations;
}

export async function listAutomations(): Promise<Automation[]> {
  const next = await invoke<Automation[]>("automations_list");
  cachedAutomations = next;
  return next;
}

export async function saveAutomation(
  draft: AutomationDraft,
): Promise<Automation> {
  const synced = applyTriggers(draft, draft.triggers);
  const automation: AutomationUpsert = {
    ...synced,
    id: synced.id ?? crypto.randomUUID(),
    nextRunAt: nextTriggersRunAt(synced.triggers),
  };
  const saved = await invoke<Automation>("automations_upsert", { automation });
  emitLocalChange();
  return saved;
}

export async function setAutomationEnabled(
  automation: Automation,
  enabled: boolean,
): Promise<Automation> {
  return saveAutomation({ ...draftFromAutomation(automation), enabled });
}

export async function deleteAutomation(id: string): Promise<void> {
  await invoke("automations_delete", { id });
  emitLocalChange();
}

export function listAutomationRuns(
  automationId: string,
): Promise<AutomationRun[]> {
  return invoke("automation_runs_list", { automationId });
}

export function recoverAutomationRuns(
  startedBefore: number,
  now = Date.now(),
): Promise<DueAutomationRun[]> {
  return invoke("automation_runs_recover", { startedBefore, now });
}

export async function createManualAutomationRun(
  automationId: string,
): Promise<AutomationRun> {
  const run = await invoke<AutomationRun>("automation_run_now", {
    automationId,
    now: Date.now(),
  });
  emitLocalChange();
  return run;
}

export async function claimDueAutomations(
  now = Date.now(),
): Promise<DueAutomationRun[]> {
  const automations = await listAutomations();
  const due = automations.filter(
    (automation) =>
      automation.enabled &&
      automationTriggers(automation).some((trigger) => trigger.kind === "time") &&
      automation.nextRunAt <= now,
  );
  const claimed: DueAutomationRun[] = [];
  for (const automation of due) {
    const triggers = automationTriggers(automation);
    // Bound each polling pass so a long offline period cannot monopolize the
    // webview. Any remaining overdue occurrences stay due for the next pass.
    for (const occurrence of overdueTriggerOccurrences(
      triggers,
      automation.nextRunAt,
      now,
    )) {
      let result: DueAutomationRun | null;
      try {
        result = await invoke<DueAutomationRun | null>(
          "automations_claim_due",
          {
            automationId: automation.id,
            expectedNextRunAt: occurrence.scheduledFor,
            nextRunAt: occurrence.nextRunAt,
            now,
          },
        );
      } catch {
        // Keep earlier successful claims launchable. This occurrence remains
        // due because the backend transaction did not accept it.
        break;
      }
      if (!result) break;
      if (result.run.status === "pending") claimed.push(result);
    }
  }
  if (due.length > 0) emitLocalChange();
  return claimed;
}

export async function updateAutomationRun(
  runId: string,
  status: AutomationRunStatus,
  options: { sessionId?: string; error?: string } = {},
): Promise<AutomationRun> {
  const run = await invoke<AutomationRun>("automation_run_update", {
    runId,
    status,
    sessionId: options.sessionId ?? null,
    error: options.error ?? null,
    now: Date.now(),
  });
  emitLocalChange();
  return run;
}

export function notifyAutomationsChanged(): void {
  emitLocalChange();
}

export function subscribeAutomations(onChange: () => void): () => void {
  const onLocal = () => onChange();
  window.addEventListener(LOCAL_CHANGED, onLocal);
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void listen(AUTOMATIONS_CHANGED, () => {
    cachedAutomations = null;
    onChange();
  })
    .then((stop) => {
      if (disposed) stop();
      else unlisten = stop;
    })
    .catch(() => undefined);
  return () => {
    disposed = true;
    unlisten?.();
    window.removeEventListener(LOCAL_CHANGED, onLocal);
  };
}

function emitLocalChange() {
  cachedAutomations = null;
  window.dispatchEvent(new Event(LOCAL_CHANGED));
}
