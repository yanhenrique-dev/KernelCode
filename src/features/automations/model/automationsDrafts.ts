import {
  t as enT,
  type LocaleKey,
  type Translate,
} from "../../../shared/lib/locale";
import type { HarnessId } from "../../sessions/model/session";
import {
  automationTriggers,
  applyTriggers,
  createAutomationTrigger,
} from "./automationsTriggers";
import type {
  Automation,
  AutomationDraft,
  AutomationScheduleKind,
  AutomationTriggerKind,
} from "./automationsTypes";

const enTranslate: Translate = (key, vars) => enT("en", key, vars);

export function newAutomationDraft(
  cwd: string,
  harness: HarnessId,
  model: string,
): AutomationDraft {
  return {
    name: "",
    prompt: "",
    harness,
    model,
    modelSettings: {},
    cwd,
    workspaceMode: "worktree",
    worktreeCwd: "",
    sessionFolderId: "",
    reuseSession: false,
    // Runs are unattended, so they need full access; a scheduled job cannot
    // wait for an approval prompt that nobody is there to answer.
    runtimeMode: "full-access",
    triggerKind: "time",
    triggerEvent: "",
    scheduleKind: "weekdays",
    minute: 0,
    time: "09:00",
    dayOfWeek: 1,
    triggers: [],
    missedRunGraceMinutes: 720,
    enabled: true,
  };
}

export function draftFromTemplate(
  cwd: string,
  harness: HarnessId,
  model: string,
  template: {
    nameKey: LocaleKey;
    prompt: string;
    trigger: {
      kind: AutomationTriggerKind;
      event: string;
      scheduleKind?: AutomationScheduleKind;
      time?: string;
      dayOfWeek?: number;
      minute?: number;
    };
  },
  tr: Translate = enTranslate,
): AutomationDraft {
  const draft = newAutomationDraft(cwd, harness, model);
  const trigger = createAutomationTrigger(
    template.trigger.kind,
    template.trigger.event,
    {
      scheduleKind: template.trigger.scheduleKind,
      time: template.trigger.time,
      dayOfWeek: template.trigger.dayOfWeek,
      minute: template.trigger.minute,
    },
  );
  return applyTriggers(
    {
      ...draft,
      name: tr(template.nameKey),
      prompt: template.prompt,
    },
    [trigger],
  );
}

export function draftFromAutomation(automation: Automation): AutomationDraft {
  return {
    id: automation.id,
    name: automation.name,
    prompt: automation.prompt,
    harness: automation.harness,
    model: automation.model,
    modelSettings: automation.modelSettings ?? {},
    cwd: automation.cwd,
    workspaceMode: automation.workspaceMode,
    worktreeCwd: automation.worktreeCwd ?? "",
    sessionFolderId: automation.sessionFolderId ?? "",
    reuseSession: automation.reuseSession,
    runtimeMode: automation.runtimeMode,
    triggerKind: automation.triggerKind,
    triggerEvent: automation.triggerEvent,
    scheduleKind: automation.scheduleKind,
    minute: automation.minute,
    time: automation.time,
    dayOfWeek: automation.dayOfWeek,
    triggers: automationTriggers(automation),
    missedRunGraceMinutes: automation.missedRunGraceMinutes,
    enabled: automation.enabled,
  };
}
