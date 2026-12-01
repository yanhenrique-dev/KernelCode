import { LoaderCircle } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import {
  automationScheduleLabel,
  formatAutomationRunAt,
  formatAutomationRunDuration,
  type AutomationDraft,
  type AutomationRun,
  type AutomationTriggerKind,
} from "../model/automations";
import { SectionTitle } from "./AutomationPrimitives";
import {
  findTriggerEvent,
  triggerName,
  TriggerMark,
  type Tr,
} from "./AutomationTriggers";

const RUN_GRID =
  "grid grid-cols-[minmax(0,1.4fr)_9.5rem_6.75rem_3.5rem] items-center gap-4 px-4";

export function AutomationRunHistory({
  runs,
  draft,
  onOpenSession,
}: {
  runs: AutomationRun[];
  draft: AutomationDraft;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <section className="mx-auto w-full max-w-5xl px-8 py-5 pb-10">
      <SectionTitle>{t("automations.history")}</SectionTitle>
      {runs.length > 0 ? (
        <div className="mt-3 overflow-hidden rounded-md border border-content/10">
          <div className={`${RUN_GRID} h-10 text-[11px] text-content/40`}>
            <span>{t("automations.col_trigger")}</span>
            <span>{t("automations.col_triggered")}</span>
            <span>{t("automations.col_status")}</span>
            <span className="text-right">
              {t("automations.col_duration")}
            </span>
          </div>
          <ul className="divide-y divide-content/8 border-t border-content/8">
            {runs.slice(0, 100).map((run) => (
              <RunRow
                key={run.id}
                run={run}
                draft={draft}
                onOpenSession={onOpenSession}
              />
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-3 rounded-md border border-dashed border-content/10 px-4 py-16 text-center text-[12px] text-content/40">
          {t("automations.no_runs")}
        </div>
      )}
    </section>
  );
}

function RunRow({
  run,
  draft,
  onOpenSession,
}: {
  run: AutomationRun;
  draft: AutomationDraft;
  onOpenSession: (sessionId: string) => void | Promise<void>;
}) {
  const { t } = useLocale();
  const trigger = runTriggerMeta(run, draft, t);
  const sessionId = run.sessionId;
  return (
    <li>
      <button
        type="button"
        disabled={!sessionId}
        title={
          sessionId
            ? t("automations.open_session")
            : (run.error ?? t("automations.no_session"))
        }
        onClick={() => {
          if (!sessionId) return;
          void onOpenSession(sessionId);
        }}
        className={`${RUN_GRID} h-11 w-full text-left text-[13px] disabled:opacity-100 ${
          sessionId ? "cursor-pointer hover:bg-content/5" : "cursor-default"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2 text-content">
          <TriggerMark
            kind={trigger.kind}
            className="size-3.5 shrink-0 text-content/40"
          />
          <span className="min-w-0 truncate">{trigger.label}</span>
        </span>
        <span className="truncate text-content/70">
          {formatAutomationRunAt(run.scheduledFor || run.createdAt)}
        </span>
        <span>
          <RunStatusPill status={run.status} />
        </span>
        <span className="text-right tabular-nums text-content/55">
          {formatAutomationRunDuration(run)}
        </span>
      </button>
    </li>
  );
}

function RunStatusPill({ status }: { status: AutomationRun["status"] }) {
  const { t } = useLocale();
  const running = status === "running";
  return (
    <span
      className={`inline-flex h-5 max-w-full items-center gap-1 rounded-full px-2 text-[11px] font-medium ${runStatusTone(status)}`}
    >
      {running ? (
        <LoaderCircle className="size-2.5 shrink-0 animate-spin" aria-hidden />
      ) : null}
      {runStatusLabel(status, t)}
    </span>
  );
}

function runStatusLabel(status: AutomationRun["status"], tr: Tr): string {
  if (status === "succeeded") return tr("automations.run.succeeded");
  if (status === "failed") return tr("automations.run.failed");
  if (status === "skipped") return tr("automations.run.skipped");
  if (status === "cancelled") return tr("automations.run.cancelled");
  if (status === "running") return tr("automations.run.running");
  return tr("automations.run.pending");
}

function runStatusTone(status: AutomationRun["status"]): string {
  if (status === "succeeded") return "bg-emerald-500/12 text-emerald-400";
  if (status === "failed") return "bg-rose-500/12 text-rose-400";
  if (status === "skipped") return "bg-amber-500/12 text-amber-400";
  if (status === "cancelled") return "bg-content/8 text-content/50";
  return "bg-blue-500/12 text-blue-400";
}

function runTriggerMeta(
  run: AutomationRun,
  draft: AutomationDraft,
  tr: Tr,
): { kind: AutomationTriggerKind; label: string } {
  if (run.trigger === "manual") {
    return { kind: "time", label: tr("automations.test_run") };
  }
  if (run.trigger === "event") {
    const kind = run.eventKind ?? draft.triggerKind;
    const event = run.event ?? draft.triggerEvent;
    const entry = findTriggerEvent(kind, event);
    return {
      kind,
      label: entry ? tr(entry.labelKey) : triggerName(kind, tr),
    };
  }
  const times = draft.triggers.filter((trigger) => trigger.kind === "time");
  if (times[0]) {
    return {
      kind: "time",
      label: tr("automations.scheduled_chip", {
        label: automationScheduleLabel(times[0], tr),
      }),
    };
  }
  const first = draft.triggers[0];
  if (!first) {
    return { kind: "time", label: tr("automations.scheduled_plain") };
  }
  const entry = findTriggerEvent(first.kind, first.event);
  const event = entry ? tr(entry.labelKey) : triggerName(first.kind, tr);
  return { kind: first.kind, label: event };
}
