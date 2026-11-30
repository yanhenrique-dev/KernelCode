import {
  Check,
  ListEnd,
  Loader,
  Minus,
  Pause,
  X,
} from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { TaskListItem, TaskListItemStatus } from "../model/session";
import { taskListPendingCount, taskListProgressLabel } from "../model/taskList";

type Props = {
  items: TaskListItem[];
  explanation?: string;
  /** The turn that wrote this list is over and items are still open. */
  interrupted?: boolean;
  /** False while another turn runs: the list can be read, not continued. */
  canContinue?: boolean;
  onContinue?: () => void;
  /** Drop the card from the transcript; the harness-side list is untouched. */
  onDismiss?: () => void;
};

export function TaskListPreview({
  items,
  explanation,
  interrupted,
  canContinue = true,
  onContinue,
  onDismiss,
}: Props) {
  const { t } = useLocale();
  const pending = taskListPendingCount(items);
  return (
    <section
      aria-label={t("tasks.progress_aria")}
      className="mb-2 overflow-hidden rounded-[10px] border border-content/10 bg-content/[0.035]"
    >
      <div className="flex items-start gap-2 border-b border-stroke px-2.5 py-2">
        <ListEnd aria-hidden
          className="mt-0.5 size-4 shrink-0 text-content/45"
          strokeWidth={1.75}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-mono text-[12px] font-medium text-content/85">
              {t("tasks.title")}
            </h3>
            <span className="flex shrink-0 items-center gap-1.5">
              <span className="rounded-full bg-content/7 px-2 py-0.5 font-mono text-[10px] text-content/50">
                {taskListProgressLabel(items, t)}
              </span>
              {interrupted && onDismiss ? (
                <button
                  type="button"
                  title={t("tasks.dismiss")}
                  aria-label={t("tasks.dismiss")}
                  onClick={onDismiss}
                  className="grid size-5 place-items-center rounded text-content/40 hover:bg-content/8 hover:text-content/80"
                >
                  <X aria-hidden className="size-3" />
                </button>
              ) : null}
            </span>
          </div>
          {explanation ? (
            <p className="mt-0.5 line-clamp-2 font-sans text-[11.5px] leading-4 text-content/50">
              {explanation}
            </p>
          ) : null}
        </div>
      </div>
      <ol className="py-1">
        {items.map((item, index) => (
          <li
            key={item.id ?? `${index}:${item.text}`}
            className="flex min-w-0 items-start gap-2.5 px-2.5 py-1.5"
          >
            <TaskState status={item.status} interrupted={interrupted} />
            <span
              className={`min-w-0 flex-1 font-sans text-[12.5px] leading-4.5 ${
                item.status === "completed"
                  ? "text-content/40 line-through decoration-content/25"
                  : item.status === "cancelled"
                    ? "text-content/35 line-through decoration-content/20"
                    : item.status === "in_progress"
                      ? "text-content/85"
                      : "text-content/60"
              }`}
            >
              {item.text}
            </span>
          </li>
        ))}
      </ol>
      {interrupted && pending > 0 && onContinue ? (
        <div className="flex items-center gap-2 border-t border-stroke px-2.5 py-2 text-[11px] text-amber-300/80">
          <span>{t("tasks.turn_ended", { count: pending })}</span>
          <button
            type="button"
            disabled={!canContinue}
            onClick={onContinue}
            className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-accent hover:bg-content/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          >
            {t("tasks.continue")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function TaskState({
  status,
  interrupted = false,
}: {
  status: TaskListItemStatus;
  /** The owning turn ended while this item was still in progress. */
  interrupted?: boolean;
}) {
  const { t } = useLocale();
  if (status === "completed") {
    return (
      <span
        aria-label={t("picker.tasks.completed")}
        className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-emerald-400/20 text-emerald-300"
      >
        <Check className="size-2.5" strokeWidth={2.5} />
      </span>
    );
  }
  if (status === "in_progress") {
    if (interrupted) {
      return (
        <span
          aria-label={t("picker.tasks.interrupted")}
          className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-amber-400/15 text-amber-300"
        >
          <Pause className="size-2.5" strokeWidth={2} />
        </span>
      );
    }
    return (
      <span
        aria-label={t("picker.tasks.in_progress")}
        className="mt-px grid size-4 shrink-0 place-items-center text-sky-300"
      >
        <Loader
          className="size-4 motion-safe:animate-spin"
          strokeWidth={2}
        />
      </span>
    );
  }
  if (status === "cancelled") {
    return (
      <span
        aria-label={t("picker.tasks.cancelled")}
        className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-content/8 text-content/35"
      >
        <Minus className="size-2.5" strokeWidth={2} />
      </span>
    );
  }
  return (
    <span
      aria-label={t("picker.tasks.pending")}
      className="mt-px size-4 shrink-0 rounded-full border border-content/25 bg-content/[0.02]"
    />
  );
}
