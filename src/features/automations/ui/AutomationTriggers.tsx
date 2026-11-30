import { useEffect, useState } from "react";
import {
  getIntlLocale,
  useLocale,
  type LocaleKey,
} from "../../../shared/lib/locale";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { Clock, X } from "../../../shared/ui/icons";
import { InboxProviderMark } from "../../inbox/ui/InboxProviderMark";
import { gitBranches } from "../../../platform/tauri/fs";
import { looksLikeProject } from "../../projects/model/recents";
import {
  AUTOMATION_WEEKDAY_KEYS,
  automationScheduleLabel,
  automationTriggers,
  gmtOffsetLabel,
  nextAutomationRunAt,
  nextRunPreview,
  type Automation,
  type AutomationTrigger,
  type AutomationTriggerKind,
} from "../model/automations";
import type { AutomationTemplate } from "../model/automationTemplates";

export const TRIGGER_CATEGORIES: readonly {
  value: AutomationTriggerKind;
  labelKey?: LocaleKey;
  label?: string;
}[] = [
  { value: "time", labelKey: "automations.scheduled_plain" },
  { value: "github", label: "GitHub" },
  { value: "linear", label: "Linear" },
  { value: "jira", label: "Jira" },
  { value: "gitlab", label: "GitLab" },
  { value: "azuredevops", label: "Azure DevOps" },
];

export type TriggerEvent = {
  value: string;
  labelKey: LocaleKey;
};

export const TRIGGER_EVENTS: Record<AutomationTriggerKind, readonly TriggerEvent[]> = {
  time: [
    { value: "hourly", labelKey: "automations.event.hourly" },
    { value: "daily", labelKey: "automations.event.daily" },
    { value: "weekdays", labelKey: "automations.event.weekdays" },
    { value: "weekly", labelKey: "automations.event.weekly" },
  ],
  github: [
    { value: "draft_opened", labelKey: "automations.event.draft_opened" },
    {
      value: "pull_request_opened",
      labelKey: "automations.event.pull_request_opened",
    },
    { value: "issue_opened", labelKey: "automations.event.issue_opened" },
  ],
  linear: [
    { value: "issue_created", labelKey: "automations.event.issue_created" },
  ],
  jira: [
    { value: "issue_created", labelKey: "automations.event.issue_appeared" },
  ],
  gitlab: [
    {
      value: "merge_request_opened",
      labelKey: "automations.event.merge_request_opened",
    },
    { value: "issue_opened", labelKey: "automations.event.issue_opened" },
  ],
  azuredevops: [
    {
      value: "pull_request_appeared",
      labelKey: "automations.event.pull_request_appeared",
    },
    {
      value: "work_item_appeared",
      labelKey: "automations.event.work_item_appeared",
    },
  ],
};

export function TriggerMark({
  kind,
  className,
}: {
  kind: AutomationTriggerKind;
  className?: string;
}) {
  if (kind === "time") {
    return <Clock className={className} strokeWidth={1.75} aria-hidden />;
  }
  return <InboxProviderMark provider={kind} className={className} />;
}

export function triggerName(
  kind: AutomationTriggerKind,
  tr: (key: LocaleKey, vars?: Record<string, string | number>) => string,
): string {
  const entry = TRIGGER_CATEGORIES.find((option) => option.value === kind);
  return entry?.labelKey ? tr(entry.labelKey) : (entry?.label ?? kind);
}

export function findTriggerEvent(
  kind: AutomationTriggerKind,
  value: string,
): TriggerEvent | undefined {
  return TRIGGER_EVENTS[kind].find((event) => event.value === value);
}

export type Tr = (key: LocaleKey, vars?: Record<string, string | number>) => string;

export function triggerLabel(automation: Automation, tr: Tr): string {
  const triggers = automationTriggers(automation);
  const first = triggers[0];
  if (!first) return tr("automations.no_trigger");
  const event =
    first.kind === "time"
      ? undefined
      : findTriggerEvent(first.kind, first.event);
  const label =
    first.kind === "time"
      ? automationScheduleLabel(first, tr)
      : event
        ? tr(event.labelKey)
        : triggerName(first.kind, tr);
  return triggers.length > 1 ? `${label} +${triggers.length - 1}` : label;
}

export function triggerEventLabel(
  kind: AutomationTriggerKind,
  value: string,
  tr: Tr,
): string {
  const entry = findTriggerEvent(kind, value);
  return entry ? tr(entry.labelKey) : value;
}

export function templateTriggerLabel(template: AutomationTemplate, tr: Tr): string {
  const trigger = template.trigger;
  if (trigger.kind === "time") {
    return automationScheduleLabel(
      {
        scheduleKind: trigger.scheduleKind ?? "weekdays",
        minute: trigger.minute ?? 0,
        time: trigger.time ?? "09:00",
        dayOfWeek: trigger.dayOfWeek ?? 0,
      },
      tr,
    );
  }
  const entry = findTriggerEvent(trigger.kind, trigger.event);
  return entry ? tr(entry.labelKey) : triggerName(trigger.kind, tr);
}

export function TriggerRow({
  trigger,
  cwd,
  onChange,
  onRemove,
}: {
  trigger: AutomationTrigger;
  cwd: string;
  onChange: (trigger: AutomationTrigger) => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const [branches, setBranches] = useState<string[]>([]);
  const projectPath = looksLikeProject(cwd) ? cwd : "";
  const push = trigger.event === "push_to_branch";
  useEffect(() => {
    if (!projectPath || !push) {
      setBranches([]);
      return;
    }
    let cancelled = false;
    void gitBranches(projectPath).then(
      (info) => {
        if (!cancelled) setBranches(info.branches.map((branch) => branch.name));
      },
      () => {
        if (!cancelled) setBranches([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [projectPath, push]);
  const branchOptions = branches.map((name) => ({ value: name, label: name }));
  if (
    trigger.branch &&
    !branchOptions.some((option) => option.value === trigger.branch)
  ) {
    branchOptions.unshift({ value: trigger.branch, label: trigger.branch });
  }
  const nextAt = trigger.kind === "time" ? nextAutomationRunAt(trigger) : 0;

  return (
    <div className="group flex min-h-10 items-center gap-2.5 py-1">
      <TriggerMark
        kind={trigger.kind}
        className="size-3.5 shrink-0 text-content/45"
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-content/70">
        {trigger.kind === "time" ? (
          <TimeTriggerSentence
            trigger={trigger}
            nextAt={nextAt}
            onChange={onChange}
          />
        ) : (
          <EventTriggerSentence
            trigger={trigger}
            branchOptions={branchOptions}
            projectChosen={Boolean(projectPath)}
            onChange={onChange}
          />
        )}
      </div>
      <button
        type="button"
        aria-label={t("automations.remove_trigger")}
        onClick={onRemove}
        className="grid size-7 shrink-0 place-items-center rounded-md text-content/35 opacity-0 transition-opacity duration-150 ease-out group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-content/8 hover:text-content focus-visible:opacity-100"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

export function TimeTriggerSentence({
  trigger,
  nextAt,
  onChange,
}: {
  trigger: AutomationTrigger;
  nextAt: number;
  onChange: (trigger: AutomationTrigger) => void;
}) {
  const { locale, t } = useLocale();
  const dayOptions = AUTOMATION_WEEKDAY_KEYS.map((key, value) => ({
    value: String(value),
    label: t(key),
  }));
  const minuteOptions = [0, 15, 30, 45].map((value) => ({
    value: String(value),
    label: `:${String(value).padStart(2, "0")}`,
  }));
  const prefix = t(
    trigger.scheduleKind === "hourly"
      ? "automations.every_hour"
      : trigger.scheduleKind === "daily"
        ? "automations.every_day"
        : trigger.scheduleKind === "weekdays"
          ? "automations.every_weekday"
          : "automations.every_week_on",
  );
  return (
    <>
      <span>{prefix}</span>
      {trigger.scheduleKind === "weekly" ? (
        <>
          <TriggerPill
            label={t("automations.day_word")}
            value={String(trigger.dayOfWeek)}
            options={dayOptions}
            onChange={(value) =>
              onChange({ ...trigger, dayOfWeek: Number(value) })
            }
          />
          <span>{t("automations.at_word")}</span>
        </>
      ) : null}
      {trigger.scheduleKind === "hourly" ? (
        <TriggerPill
          label={t("automations.minute_word")}
          value={String(trigger.minute)}
          options={minuteOptions}
          onChange={(value) => onChange({ ...trigger, minute: Number(value) })}
        />
      ) : (
        <TriggerPill
          label={t("automations.time_word")}
          value={trigger.time}
          options={timeOptions(trigger.time)}
          onChange={(value) => onChange({ ...trigger, time: value })}
        />
      )}
      <span className="text-content/45">{gmtOffsetLabel()}</span>
      <span className="ml-1 text-content/35">
        {nextRunPreview(nextAt, t, getIntlLocale(locale))}
      </span>
    </>
  );
}

export function EventTriggerSentence({
  trigger,
  branchOptions,
  projectChosen,
  onChange,
}: {
  trigger: AutomationTrigger;
  branchOptions: { value: string; label: string }[];
  projectChosen: boolean;
  onChange: (trigger: AutomationTrigger) => void;
}) {
  const { t } = useLocale();
  const stem =
    trigger.event === "push_to_branch"
      ? t("automations.push_word")
      : triggerEventLabel(trigger.kind, trigger.event, t);
  const push = trigger.event === "push_to_branch";
  return (
    <>
      <span>{stem}</span>
      {push ? (
        <>
          <span>{t("automations.on_word")}</span>
          <TriggerPill
            label={t("automations.branch_word")}
            value={trigger.branch}
            options={branchOptions}
            placeholder={t("automations.select_branch")}
            disabled={!projectChosen}
            emptyLabel={
              projectChosen
                ? t("automations.no_branches")
                : t("automations.choose_project")
            }
            onChange={(value) => onChange({ ...trigger, branch: value })}
          />
        </>
      ) : null}
      <span>{t("automations.by_word")}</span>
      <TriggerPill
        label={t("automations.actor_word")}
        value={trigger.actor || "anyone"}
        options={[{ value: "anyone", label: t("automations.anyone") }]}
        onChange={(value) => onChange({ ...trigger, actor: value })}
      />
    </>
  );
}

export function TriggerPill({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  emptyLabel,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string; keywords?: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  emptyLabel?: string;
}) {
  return (
    <SearchableSelect
      label={label}
      value={value}
      options={options}
      onChange={onChange}
      placeholder={placeholder}
      disabled={disabled}
      emptyLabel={emptyLabel}
      variant="pill"
      searchable={options.length > 8}
    />
  );
}

export function timeOptions(
  current: string,
): { value: string; label: string }[] {
  const options = Array.from({ length: 24 }, (_, hour) => {
    const prefix = String(hour).padStart(2, "0");
    return [
      { value: `${prefix}:00`, label: `${prefix}:00` },
      { value: `${prefix}:30`, label: `${prefix}:30` },
    ];
  }).flat();
  if (current && !options.some((option) => option.value === current)) {
    options.unshift({ value: current, label: current });
  }
  return options;
}
