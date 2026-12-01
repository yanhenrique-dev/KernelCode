import type { ReactNode } from "react";
import { ChevronDown, Terminal } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import type { CommandRow } from "../model/commandRows";
import { CommandRowView } from "./TasksPaneCommandRow";

/** One section label, quiet enough to stay out of the rows' way. */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-3 pt-2.5 pb-1 text-[10px] font-medium tracking-[0.08em] text-content/30 uppercase">
      {children}
    </div>
  );
}

/** The pane before it has any command to show. */
export function TasksPaneEmpty({
  historyEnabled,
  historyLoading,
}: {
  historyEnabled: boolean;
  historyLoading: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-content/35">
      <Terminal aria-hidden className="size-5" />
      <p className="text-[12px]">
        {!historyEnabled
          ? t("composer.shells_empty")
          : historyLoading
            ? t("composer.shells_loading")
            : t("composer.shells_history_empty")}
      </p>
    </div>
  );
}

/** The pane when the filter hides every command. */
export function TasksPaneNoMatches() {
  const { t } = useLocale();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-content/35">
      <Terminal aria-hidden className="size-5" />
      <p className="text-[12px]">{t("composer.shells_no_match")}</p>
    </div>
  );
}

/** The pane when nothing runs and the finished list is still closed. */
export function TasksPaneIdle({
  finishedCount,
  onShowFinished,
}: {
  finishedCount: number;
  onShowFinished: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="px-3 py-3 text-[11.5px] leading-[1.5] text-content/40">
      <p>{t("commands.idle")}</p>
      {finishedCount > 0 ? (
        <button
          type="button"
          onClick={onShowFinished}
          className="mt-1 text-[11px] text-accent hover:underline"
        >
          {t("commands.show_finished", { count: finishedCount })}
        </button>
      ) : null}
    </div>
  );
}

/** The commands running right now. */
export function TasksPaneRunningSection({
  cwd,
  locale,
  active,
  rows,
  count,
  onRemove,
}: {
  cwd: string;
  locale: string;
  active: boolean;
  rows: CommandRow[];
  count: number;
  onRemove: (id: string) => void;
}) {
  const { t } = useLocale();
  if (rows.length === 0) return null;
  return (
    <>
      <SectionLabel>
        {t("commands.running_section", { count })}
      </SectionLabel>
      {rows.map((row, index) => (
        <CommandRowView
          key={row.key}
          cwd={cwd}
          row={row}
          locale={locale}
          active={active}
          autoOpen={index === 0}
          onRemove={onRemove}
        />
      ))}
    </>
  );
}

/** The finished commands, behind a section the user opens on demand. */
export function TasksPaneFinishedSection({
  cwd,
  locale,
  active,
  rows,
  count,
  shownCount,
  searching,
  visible,
  onToggle,
  onClear,
  onRemove,
}: {
  cwd: string;
  locale: string;
  active: boolean;
  rows: CommandRow[];
  count: number;
  shownCount: number;
  searching: boolean;
  visible: boolean;
  onToggle: () => void;
  onClear: () => void;
  onRemove: (id: string) => void;
}) {
  const { t } = useLocale();
  if (count === 0) return null;
  return (
    <div className="mt-1 border-t border-stroke/60">
      <div className="flex items-center gap-2 px-3 pt-2 pb-1">
        <button
          type="button"
          aria-expanded={visible}
          onClick={onToggle}
          className="flex min-w-0 items-center gap-1 text-[10px] font-medium tracking-[0.08em] text-content/30 uppercase hover:text-content/60"
        >
          <ChevronDown aria-hidden
            className={`size-3 transition-transform ${
              visible ? "rotate-180" : "-rotate-90"
            }`}
          />
          {t("commands.finished_section", {
            count: searching ? shownCount : count,
          })}
        </button>
        {visible ? (
          <button
            type="button"
            onClick={onClear}
            className="ml-auto shrink-0 rounded px-1.5 py-0.5 text-[10.5px] text-content/40 hover:bg-content/8 hover:text-content"
          >
            {t("composer.shells_clear")}
          </button>
        ) : null}
      </div>
      {visible
        ? rows.map((row) => (
            <CommandRowView
              key={row.key}
              cwd={cwd}
              row={row}
              locale={locale}
              active={active}
              onRemove={onRemove}
            />
          ))
        : null}
    </div>
  );
}
