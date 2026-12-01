import { useRef, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { MarkdownSourceEditor } from "../../sessions/ui/MarkdownSourceEditor";
import { logWarn } from "../../../shared/lib/log";
import {
  MEMORY_MAX_BYTES,
  MEMORY_MAX_LINES,
  memoryWithinBudget,
  MonoFileConflict,
  saveMonoFile,
  type MonoFile,
} from "../model/monoFiles";

/**
 * One of the agent's files, edited in place in a box that grows with its
 * text. Saves on blur over the version it opened, so a change the agent made
 * meanwhile is never overwritten without asking.
 */
export function FileField({
  monoId,
  file,
  value,
  hash,
  label,
  author,
  placeholder,
  autoFocus = false,
}: {
  monoId: string;
  file: MonoFile;
  value: string;
  hash: string;
  label: string;
  /** Who else writes the file, named when it changed under the editor. */
  author: string;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(value);
  const [conflict, setConflict] = useState(false);
  // The version the draft started from; a newer one replaces a clean draft.
  const base = useRef({ value, hash });
  if (base.current.hash !== hash && draft === base.current.value) {
    base.current = { value, hash };
    setDraft(value);
  }
  const save = async (overwrite = false) => {
    const text = draft;
    try {
      const next = await saveMonoFile(
        monoId,
        file,
        text,
        overwrite ? undefined : base.current.hash,
      );
      base.current = { value: text, hash: next };
      setConflict(false);
    } catch (error) {
      if (error instanceof MonoFileConflict) setConflict(true);
      else logWarn(`Could not save ${label}`, error);
    }
  };
  return (
    <>
      <MarkdownSourceEditor
        lineNumbers={false}
        className="min-h-full"
        label={label}
        value={draft}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={setDraft}
        onBlur={() => {
          if (draft !== base.current.value) void save();
        }}
      />
      {conflict ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-[11px] leading-4 text-content/60">
          <span className="min-w-0 flex-1">
            {t("mono.field.conflict", { author })}
          </span>
          <button
            type="button"
            onClick={() => {
              setConflict(false);
              setDraft(value);
              base.current = { value, hash };
            }}
            className="rounded px-1.5 py-0.5 text-content/70 hover:bg-content/8 hover:text-content"
          >
            {t("mono.field.use_theirs")}
          </button>
          <button
            type="button"
            onClick={() => void save(true)}
            className="rounded px-1.5 py-0.5 text-content/70 hover:bg-content/8 hover:text-content"
          >
            {t("mono.field.keep_mine")}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** How much of MEMORY.md loads, against the budget each turn has for it. */
export function MemoryGauge({ memory }: { memory: string }) {
  const { t } = useLocale();
  const budget = memoryWithinBudget(memory);
  const share = Math.max(
    budget.lines / MEMORY_MAX_LINES,
    budget.bytes / MEMORY_MAX_BYTES,
  );
  const tone = budget.droppedLines
    ? "bg-red-500/70"
    : share >= 0.8
      ? "bg-amber-500/70"
      : "bg-content/30";
  return (
    <div className="mt-2 flex items-center gap-2 px-2 text-[11px] leading-4 text-content/45">
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-content/8">
        <span
          className={`block h-full rounded-full ${tone}`}
          style={{ width: `${Math.min(100, share * 100)}%` }}
        />
      </span>
      <span className="shrink-0 tabular-nums">
        {budget.droppedLines
          ? t("mono.memory.dropped", { count: budget.droppedLines })
          : t("mono.memory.lines", {
              lines: budget.lines,
              max: MEMORY_MAX_LINES,
            })}
      </span>
    </div>
  );
}
