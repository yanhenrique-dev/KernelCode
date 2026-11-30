import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ListEnd, Loader } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { TaskListItem } from "../model/session";
import { taskListProgressLabel } from "../model/taskList";
import { TaskState } from "./TaskListPreview";

type Props = {
  items: TaskListItem[];
  explanation?: string;
  /**
   * The composer box sits in a gutter; the dock takes the same one so the two
   * edges line up instead of the dock hanging out past the box.
   */
  inset?: boolean;
};

/**
 * A compact copy of the transcript's task card, shown above the composer only
 * after that card has scrolled out of view. The card remains the source of
 * truth; this is a reminder, not a second task editor.
 *
 * The list opens as a card anchored to the trigger, above the composer. It is
 * layered over the transcript's own floating scroll button (z-30), which used
 * to draw on top of it.
 */
export function ComposerTaskDock({ items, explanation, inset = false }: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const current =
    items.find((item) => item.status === "in_progress") ??
    items.find((item) => item.status === "pending");
  const remaining = items.filter(
    (item) => item.status === "pending" && item !== current,
  ).length;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!current) return null;
  const progress = taskListProgressLabel(items, t);

  return (
    <div
      ref={rootRef}
      data-composer-task-dock
      data-open={open ? "" : undefined}
      role="region"
      aria-label={t("tasks.dock_aria")}
      className={`relative mx-auto mb-2 w-full max-w-4xl ${inset ? "px-1.5" : ""}`}
    >
      {open ? (
        <div
          id={`${menuId}-panel`}
          data-composer-frost="raised"
          data-task-dock-panel
          className={`absolute bottom-full z-30 max-h-[min(50vh,16rem)] overflow-y-auto overscroll-contain border border-content/10 ${
            inset ? "inset-x-1.5" : "inset-x-0"
          }`}
        >
          {explanation ? (
            <p className="line-clamp-2 border-b border-stroke px-3 py-2 text-[11.5px] leading-4 text-content/50">
              {explanation}
            </p>
          ) : null}
          <ol className="py-1">
            {items.map((item, index) => (
              <li
                key={item.id ?? `${index}:${item.text}`}
                className="flex min-w-0 items-start gap-2.5 px-3 py-1.5"
              >
                <TaskState status={item.status} />
                <span
                  className={`min-w-0 flex-1 text-[12.5px] leading-4.5 ${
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
        </div>
      ) : null}

      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? `${menuId}-panel` : undefined}
        aria-label={open ? t("tasks.dock_close") : t("tasks.dock_open")}
        onClick={() => setOpen((value) => !value)}
        data-composer-frost
        className="flex min-h-10 w-full items-center gap-2.5 border border-content/10 px-2.5 py-1.5 text-left outline-none transition-colors hover:border-content/20 focus-visible:ring-2 focus-visible:ring-accent"
        title={current.text}
      >
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] tracking-wide text-content/50">
          <ListEnd aria-hidden className="size-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">{t("tasks.title")}</span>
          <span className="rounded-full bg-content/7 px-1.5 py-0.5 text-[9.5px] text-content/45">
            {progress}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {current.status === "in_progress" ? (
            <Loader
              aria-hidden
              className="size-4 shrink-0 text-sky-300 motion-safe:animate-spin"
              strokeWidth={2}
            />
          ) : (
            <span
              aria-hidden="true"
              className="size-3.5 shrink-0 rounded-full border border-content/25"
            />
          )}
          <span className="min-w-0 truncate text-[12.5px] text-content/90">
            {current.text}
          </span>
        </span>
        {remaining > 0 ? (
          <span className="hidden shrink-0 text-[10.5px] text-content/40 sm:inline">
            {t("tasks.dock_remaining", { count: remaining })}
          </span>
        ) : null}
        {open ? (
          <ChevronUp aria-hidden className="size-3.5 shrink-0 text-content/40" strokeWidth={1.75} />
        ) : (
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-content/40" strokeWidth={1.75} />
        )}
      </button>
    </div>
  );
}
