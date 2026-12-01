/**
 * Public entry point for the automation model.
 *
 * Types and tables live in `automationsTypes`, trigger normalization in
 * `automationsTriggers`, scheduling math in `automationsScheduling`, locale
 * display in `automationsFormatting`, and draft factories in
 * `automationsDrafts`. This module only keeps the historical import surface
 * stable.
 */
export { AUTOMATIONS_CHANGED } from "../../../shared/lib/tauriEvents";

export type {
  Automation,
  AutomationDraft,
  AutomationRun,
  AutomationRunStatus,
  AutomationRunTrigger,
  AutomationScheduleKind,
  AutomationTrigger,
  AutomationTriggerKind,
  AutomationUpsert,
  AutomationWorkspaceMode,
  DueAutomationRun,
} from "./automationsTypes";

export {
  AUTOMATION_WEEKDAYS,
  AUTOMATION_WEEKDAY_KEYS,
  isScheduleKind,
} from "./automationsTypes";

export {
  applyTriggers,
  automationTriggers,
  createAutomationTrigger,
} from "./automationsTriggers";

export {
  nextAutomationRunAt,
  nextTriggersRunAt,
  overdueTriggerOccurrences,
} from "./automationsScheduling";

export {
  automationScheduleLabel,
  formatAutomationRunAt,
  formatAutomationRunDuration,
  gmtOffsetLabel,
  nextRunPreview,
} from "./automationsFormatting";

export {
  draftFromAutomation,
  draftFromTemplate,
  newAutomationDraft,
} from "./automationsDrafts";
