import { describe, expect, it } from "vitest";
import type { Translate } from "../../../shared/lib/locale";
import * as automationModule from "./automations";
import {
  AUTOMATIONS_CHANGED,
  AUTOMATION_WEEKDAYS,
  AUTOMATION_WEEKDAY_KEYS,
  applyTriggers,
  automationScheduleLabel,
  automationTriggers,
  createAutomationTrigger,
  draftFromAutomation,
  draftFromTemplate,
  formatAutomationRunAt,
  formatAutomationRunDuration,
  gmtOffsetLabel,
  isScheduleKind,
  newAutomationDraft,
  nextAutomationRunAt,
  nextRunPreview,
  nextTriggersRunAt,
  overdueTriggerOccurrences,
} from "./automations";
import type { Automation } from "./automations";

const at = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  new Date(year, month, day, hour, minute, 0, 0).getTime();

const tr: Translate = (key, vars) =>
  vars
    ? `${key}:${Object.entries(vars)
        .map(([name, value]) => `${name}=${value}`)
        .join(",")}`
    : key;

const automation = (
  overrides: Partial<Automation> = {},
  draft = newAutomationDraft("/repo", "opencode", "model"),
): Automation => ({
  ...draft,
  id: "automation-id",
  nextRunAt: at(2026, 8, 21, 9),
  createdAt: at(2026, 8, 19, 9),
  updatedAt: at(2026, 8, 19, 10),
  ...overrides,
});

describe("automations facade contract", () => {
  it("keeps the public value surface", () => {
    expect(Object.keys(automationModule).sort()).toEqual([
      "AUTOMATIONS_CHANGED",
      "AUTOMATION_WEEKDAYS",
      "AUTOMATION_WEEKDAY_KEYS",
      "applyTriggers",
      "automationScheduleLabel",
      "automationTriggers",
      "createAutomationTrigger",
      "draftFromAutomation",
      "draftFromTemplate",
      "formatAutomationRunAt",
      "formatAutomationRunDuration",
      "gmtOffsetLabel",
      "isScheduleKind",
      "newAutomationDraft",
      "nextAutomationRunAt",
      "nextRunPreview",
      "nextTriggersRunAt",
      "overdueTriggerOccurrences",
    ]);
  });

  it("keeps the weekday tables aligned", () => {
    expect(AUTOMATION_WEEKDAYS).toEqual([
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ]);
    expect(AUTOMATION_WEEKDAY_KEYS).toEqual([
      "automations.weekday.sunday",
      "automations.weekday.monday",
      "automations.weekday.tuesday",
      "automations.weekday.wednesday",
      "automations.weekday.thursday",
      "automations.weekday.friday",
      "automations.weekday.saturday",
    ]);
  });

  it("recognizes only the four schedule kinds", () => {
    for (const kind of ["hourly", "daily", "weekdays", "weekly"]) {
      expect(isScheduleKind(kind)).toBe(true);
    }
    for (const kind of ["monthly", "", "DAILY", "weekly "]) {
      expect(isScheduleKind(kind)).toBe(false);
    }
  });
});

describe("automation trigger normalization", () => {
  it("creates a trigger with defaults and inferred schedule kind", () => {
    expect(createAutomationTrigger("time", "daily", { id: "trigger" })).toEqual({
      id: "trigger",
      kind: "time",
      event: "daily",
      scheduleKind: "daily",
      minute: 0,
      time: "09:00",
      dayOfWeek: 1,
      repos: [],
      repo: "",
      branch: "",
      actor: "anyone",
    });
    expect(
      createAutomationTrigger("time", "monthly", { id: "trigger" }).scheduleKind,
    ).toBe("weekdays");
    expect(
      createAutomationTrigger("github", "daily", { id: "trigger" })
        .scheduleKind,
    ).toBe("weekdays");
  });

  it("lets extras override every default without sharing arrays", () => {
    const repos = ["acme/api"];
    const trigger = createAutomationTrigger("gitlab", "push", {
      id: "trigger",
      scheduleKind: "weekly",
      minute: 7,
      time: "18:30",
      dayOfWeek: 5,
      repos,
      repo: "acme/api",
      branch: "main",
      actor: "nick",
    });
    expect(trigger).toEqual({
      id: "trigger",
      kind: "gitlab",
      event: "push",
      scheduleKind: "weekly",
      minute: 7,
      time: "18:30",
      dayOfWeek: 5,
      repos,
      repo: "acme/api",
      branch: "main",
      actor: "nick",
    });
    expect(trigger.repos).toBe(repos);
  });

  it("hydrates legacy fields with a stable synthetic trigger id", () => {
    const triggers = automationTriggers({
      id: "legacy",
      triggerKind: "github",
      triggerEvent: "",
      scheduleKind: "weekly",
      minute: 30,
      time: "08:15",
      dayOfWeek: 4,
    });
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toMatchObject({
      id: "legacy:legacy",
      kind: "github",
      event: "weekly",
      scheduleKind: "weekly",
      minute: 30,
      time: "08:15",
      dayOfWeek: 4,
    });
  });

  it("keeps an explicit trigger list untouched", () => {
    const explicit = [createAutomationTrigger("linear", "issue", { id: "a" })];
    expect(
      automationTriggers({
        id: "legacy",
        triggers: explicit,
        triggerKind: "github",
        triggerEvent: "push",
        scheduleKind: "daily",
        minute: 0,
        time: "09:00",
        dayOfWeek: 1,
      }),
    ).toBe(explicit);
  });

  it("syncs legacy fields from the earliest time trigger", () => {
    const draft = newAutomationDraft("/repo", "opencode", "model");
    const github = createAutomationTrigger("github", "push", { id: "github" });
    const weekly = createAutomationTrigger("time", "weekly", {
      id: "weekly",
      scheduleKind: "weekly",
      minute: 7,
      time: "18:30",
      dayOfWeek: 3,
    });
    expect(applyTriggers(draft, [github, weekly])).toMatchObject({
      triggers: [github, weekly],
      triggerKind: "time",
      triggerEvent: "weekly",
      scheduleKind: "weekly",
      minute: 7,
      time: "18:30",
      dayOfWeek: 3,
    });
  });

  it("falls back to the first trigger and then to time defaults", () => {
    const draft = newAutomationDraft("/repo", "opencode", "model");
    const github = createAutomationTrigger("github", "push", {
      id: "github",
      scheduleKind: "weekly",
      minute: 5,
      time: "11:45",
      dayOfWeek: 2,
    });
    expect(applyTriggers(draft, [github])).toMatchObject({
      triggerKind: "github",
      triggerEvent: "push",
      scheduleKind: "weekly",
      minute: 5,
      time: "11:45",
      dayOfWeek: 2,
    });
    expect(applyTriggers(draft, [])).toMatchObject({
      triggers: [],
      triggerKind: "time",
      triggerEvent: "",
      scheduleKind: "weekdays",
      minute: 0,
      time: "09:00",
      dayOfWeek: 1,
    });
  });
});

describe("automation schedule arithmetic", () => {
  it("moves hourly schedules past the current minute", () => {
    expect(
      nextAutomationRunAt(
        { scheduleKind: "hourly", minute: 15, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 20),
      ),
    ).toBe(at(2026, 8, 19, 11, 15));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "hourly", minute: 99, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 20),
      ),
    ).toBe(at(2026, 8, 19, 10, 59));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "hourly", minute: -4, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 0),
      ),
    ).toBe(at(2026, 8, 19, 11, 0));
  });

  it("keeps daily runs on the same day only before the time", () => {
    expect(
      nextAutomationRunAt(
        { scheduleKind: "daily", minute: 0, time: "18:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 0),
      ),
    ).toBe(at(2026, 8, 19, 18, 0));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "daily", minute: 0, time: "10:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 0),
      ),
    ).toBe(at(2026, 8, 20, 10, 0));
  });

  it("skips weekends for weekday schedules", () => {
    // Friday after the run and Saturday before it both land on Monday.
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekdays", minute: 0, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 18, 10, 0),
      ),
    ).toBe(at(2026, 8, 21, 9, 0));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekdays", minute: 0, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 19, 8, 0),
      ),
    ).toBe(at(2026, 8, 21, 9, 0));
  });

  it("wraps weekly runs to the next matching weekday", () => {
    // Saturday 19th to Monday 21st.
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 0),
      ),
    ).toBe(at(2026, 8, 21, 9, 0));
    // Monday before and exactly at the time.
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 21, 8, 0),
      ),
    ).toBe(at(2026, 8, 21, 9, 0));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 1 },
        at(2026, 8, 21, 9, 0),
      ),
    ).toBe(at(2026, 8, 28, 9, 0));
  });

  it("clamps malformed times and weekday indexes", () => {
    expect(
      nextAutomationRunAt(
        { scheduleKind: "daily", minute: 0, time: "not-a-time", dayOfWeek: 1 },
        at(2026, 8, 19, 10, 0),
      ),
    ).toBe(at(2026, 8, 20, 0, 0));
    // 9 clamps to Saturday, -3 to Sunday.
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 9 },
        at(2026, 8, 17, 10, 0),
      ),
    ).toBe(at(2026, 8, 19, 9, 0));
    expect(
      nextAutomationRunAt(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: -3 },
        at(2026, 8, 17, 10, 0),
      ),
    ).toBe(at(2026, 8, 20, 9, 0));
  });

  it("picks the earliest run across time triggers", () => {
    const daily = createAutomationTrigger("time", "daily", {
      id: "daily",
      time: "18:00",
    });
    const weekly = createAutomationTrigger("time", "weekly", {
      id: "weekly",
      time: "09:00",
      dayOfWeek: 1,
    });
    expect(nextTriggersRunAt([weekly, daily], at(2026, 8, 19, 10, 0))).toBe(
      at(2026, 8, 19, 18, 0),
    );
  });

  it("uses a one-year horizon without time triggers", () => {
    const after = at(2026, 8, 19, 10, 0);
    const year = 365 * 24 * 60 * 60 * 1000;
    const provider = createAutomationTrigger("github", "push", { id: "github" });
    expect(nextTriggersRunAt([provider], after)).toBe(after + year);
    expect(overdueTriggerOccurrences([provider], after, after + 10)).toEqual([
      { scheduledFor: after, nextRunAt: after + year },
    ]);
  });

  it("enumerates overdue occurrences in order and respects the limit", () => {
    const morning = createAutomationTrigger("time", "daily", {
      id: "morning",
      time: "09:00",
    });
    const later = createAutomationTrigger("time", "daily", {
      id: "later",
      time: "10:00",
    });
    const firstRunAt = at(2026, 8, 19, 9, 0);
    const now = at(2026, 8, 19, 10, 30);

    expect(
      overdueTriggerOccurrences([morning, later], firstRunAt, now).map(
        (occurrence) => occurrence.scheduledFor,
      ),
    ).toEqual([firstRunAt, at(2026, 8, 19, 10, 0)]);
    expect(
      overdueTriggerOccurrences([morning, later], firstRunAt, now, 1).map(
        (occurrence) => occurrence.scheduledFor,
      ),
    ).toEqual([firstRunAt]);
    expect(
      overdueTriggerOccurrences([morning], firstRunAt, firstRunAt - 1),
    ).toEqual([]);
  });
});

describe("automation schedule display", () => {
  it("labels every schedule kind, including invalid weekdays", () => {
    expect(
      automationScheduleLabel(
        { scheduleKind: "hourly", minute: 75, time: "09:00", dayOfWeek: 1 },
        tr,
      ),
    ).toBe("automations.schedule_hourly:minute=59");
    expect(
      automationScheduleLabel(
        { scheduleKind: "daily", minute: 0, time: "09:00", dayOfWeek: 1 },
        tr,
      ),
    ).toBe("automations.schedule_daily:time=9:00 AM");
    expect(
      automationScheduleLabel(
        { scheduleKind: "weekdays", minute: 0, time: "09:00", dayOfWeek: 1 },
        tr,
      ),
    ).toBe("automations.schedule_weekdays:time=9:00 AM");
    expect(
      automationScheduleLabel(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 1 },
        tr,
      ),
    ).toBe("automations.weekday.monday automations.at_word 9:00 AM");
    expect(
      automationScheduleLabel(
        { scheduleKind: "weekly", minute: 0, time: "09:00", dayOfWeek: 9 },
        tr,
      ),
    ).toBe("automations.schedule_weekly:time=9:00 AM");
  });

  it("describes the system offset with and without minutes", () => {
    expect(
      gmtOffsetLabel({ getTimezoneOffset: () => 0 } as Date),
    ).toBe("GMT+0");
    expect(
      gmtOffsetLabel({ getTimezoneOffset: () => -330 } as Date),
    ).toBe("GMT+5:30");
    expect(
      gmtOffsetLabel({ getTimezoneOffset: () => 120 } as Date),
    ).toBe("GMT-2");
  });

  it("previews the next run through the injected translator and locale", () => {
    expect(
      nextRunPreview(at(2026, 8, 21, 9, 0), tr, "en-US"),
    ).toMatch(/^automations.next_run Mon Sep 21, 09:00 (?:GMT|UTC|GMT[+-]\d)/);
  });

  it("formats run timestamps and invalid values", () => {
    const stamp = at(2026, 8, 19, 13, 36);
    expect(formatAutomationRunAt(stamp)).toBe(
      new Date(stamp).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    );
    expect(formatAutomationRunAt(0)).toBe("—");
    expect(formatAutomationRunAt(-1)).toBe("—");
    expect(formatAutomationRunAt(Number.NaN)).toBe("—");
  });

  it("summarizes run durations in minutes and hours", () => {
    const createdAt = at(2026, 8, 19, 13, 0);
    expect(
      formatAutomationRunDuration({ status: "pending", createdAt }),
    ).toBe("—");
    expect(
      formatAutomationRunDuration(
        { status: "pending", createdAt, startedAt: createdAt },
        createdAt + 90_000,
      ),
    ).toBe("1m");
    expect(
      formatAutomationRunDuration(
        { status: "running", createdAt },
        createdAt + 3_600_000,
      ),
    ).toBe("1h");
    expect(
      formatAutomationRunDuration({
        status: "succeeded",
        createdAt,
        startedAt: createdAt,
        completedAt: createdAt + 2 * 3_600_000 + 30 * 60_000,
      }),
    ).toBe("2h 30m");
    expect(
      formatAutomationRunDuration({
        status: "succeeded",
        createdAt,
        completedAt: createdAt + 3 * 60_000,
      }),
    ).toBe("3m");
    expect(
      formatAutomationRunDuration({
        status: "failed",
        createdAt,
        startedAt: createdAt,
        completedAt: createdAt - 1,
      }),
    ).toBe("—");
    expect(
      formatAutomationRunDuration({
        status: "cancelled",
        createdAt,
        completedAt: createdAt + 60_000,
      }),
    ).toBe("1m");
  });
});

describe("automation drafts", () => {
  it("keeps the new-draft defaults", () => {
    expect(newAutomationDraft("/repo", "opencode", "model")).toEqual({
      name: "",
      prompt: "",
      harness: "opencode",
      model: "model",
      modelSettings: {},
      cwd: "/repo",
      workspaceMode: "worktree",
      worktreeCwd: "",
      sessionFolderId: "",
      reuseSession: false,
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
    });
  });

  it("prefills from a template and applies its trigger", () => {
    const draft = draftFromTemplate("/repo", "opencode", "model", {
      nameKey: "automations.template.find_critical_bugs_name",
      prompt: "Review recent commits.",
      trigger: {
        kind: "github",
        event: "push",
      },
    });
    expect(draft).toMatchObject({
      name: "Find critical bugs",
      prompt: "Review recent commits.",
      triggerKind: "github",
      triggerEvent: "push",
      scheduleKind: "weekdays",
      minute: 0,
      time: "09:00",
      dayOfWeek: 1,
    });
    expect(draft.triggers).toHaveLength(1);
    expect(draft.triggers[0]).toMatchObject({
      kind: "github",
      event: "push",
      scheduleKind: "weekdays",
    });
  });

  it("restores a stored automation without leaking run fields", () => {
    const initial = newAutomationDraft("/repo", "opencode", "model");
    const restored = draftFromAutomation(
      automation(
        {
          modelSettings: undefined,
          worktreeCwd: undefined,
          sessionFolderId: undefined,
          triggers: undefined,
          lastRunAt: 123,
          lastRunStatus: "failed",
          lastRunError: "boom",
          lastSessionId: "session",
        },
        initial,
      ),
    );
    expect(restored).toMatchObject({
      id: "automation-id",
      name: "",
      prompt: "",
      harness: "opencode",
      model: "model",
      modelSettings: {},
      cwd: "/repo",
      workspaceMode: "worktree",
      worktreeCwd: "",
      sessionFolderId: "",
      reuseSession: false,
      runtimeMode: "full-access",
      triggerKind: "time",
      triggerEvent: "",
      scheduleKind: "weekdays",
      minute: 0,
      time: "09:00",
      dayOfWeek: 1,
      missedRunGraceMinutes: 720,
      enabled: true,
    });
    expect(restored.triggers).toHaveLength(1);
    expect(restored.triggers[0]?.id).toBe("automation-id:legacy");
    expect("lastRunAt" in restored).toBe(false);
  });
});

describe("automation event name", () => {
  it("keeps the bridge event re-export", () => {
    expect(AUTOMATIONS_CHANGED).toBe("kernelcode:automations-changed");
  });
});
