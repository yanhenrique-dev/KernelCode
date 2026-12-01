import type { KeyboardEvent as ReactKeyboardEvent, ReactNode, RefObject } from "react";
import { Search } from "../../../shared/ui/icons";
import { fuzzyMatch, type FuzzyHit } from "../../../shared/lib/fuzzy";
import { t, useLocale, type Translate, type LocaleKey } from "../../../shared/lib/locale";
import { MOD, SHIFT } from "../../../platform/tauri/platform";
import { looksLikeProject } from "../../projects/model/recents";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

export type FilePickerAction = {
  id: string;
  label: string;
  hint?: string;
};

export type RankedAction = FilePickerAction & FuzzyHit;

export function reloadActionHint(mod = MOD, shift = SHIFT) {
  return `${mod}${shift}R`;
}

export const FILE_PICKER_ACTIONS: readonly {
  id: string;
  labelKey: LocaleKey;
  hint?: string;
}[] = [
  {
    id: "reload",
    labelKey: "picker.file.reload_kernelcode",
    hint: reloadActionHint(),
  },
];

/** The highlighted option after a step, wrapping at either end. */
export function stepActive(index: number, count: number, step: number): number {
  if (count === 0) return 0;
  return (index + step + count) % count;
}

/** Keeps the highlight inside a list that shrank under it. */
export function clampActive(index: number, count: number): number {
  return count === 0 ? 0 : Math.min(index, count - 1);
}

/** Split `a/b/C.ts` into its directory and the offset where its name starts. */
export function relativePathParts(relative: string): {
  dir: string;
  nameOffset: number;
  slash: number;
} {
  const slash = relative.lastIndexOf("/");
  return {
    dir: slash === -1 ? "" : relative.slice(0, slash),
    nameOffset: slash === -1 ? 0 : slash + 1,
    slash,
  };
}

export function rankPickerActions(
  actions: FilePickerAction[],
  actionQuery: string,
  paletteMode: boolean,
): RankedAction[] {
  if (!paletteMode) return [];
  if (!actionQuery) {
    return actions.map((action) => ({
      ...action,
      score: 0,
      positions: [],
    }));
  }
  return actions.flatMap((action) => {
    const hit = fuzzyMatch(actionQuery, action.label);
    return hit ? [{ ...action, ...hit }] : [];
  }).sort((a, b) => b.score - a.score);
}

export function emptyLabel(
  {
    cwd,
    query,
    loading,
    error,
    fileCount,
    matchCount,
    paletteMode,
    actionCount,
  }: {
    cwd: string;
    query: string;
    loading: boolean;
    error: string | null;
    fileCount: number;
    matchCount: number;
    paletteMode: boolean;
    actionCount: number;
  },
  tr: Translate = enTranslate,
): string | null {
  if (paletteMode) {
    return actionCount === 0 ? tr("picker.file.no_commands") : null;
  }
  if (error && fileCount === 0) return error;
  if (!looksLikeProject(cwd)) return tr("picker.file.open_project");
  if (loading && fileCount === 0) return tr("picker.file.indexing");
  if (fileCount === 0) return tr("picker.file.no_files");
  if (matchCount === 0) {
    return query.trim()
      ? tr("picker.file.no_match")
      : tr("picker.file.type_name");
  }
  return null;
}

export function FilePickerSearchField({
  inputRef,
  query,
  paletteMode,
  onChange,
  onKeyDown,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  paletteMode: boolean;
  onChange: (value: string) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="pb-1.5">
      <label className="flex items-center gap-2 border-b border-stroke px-2 py-2.5 text-content/50">
        <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          placeholder={t("picker.file.title")}
          aria-label={
            paletteMode ? t("picker.file.palette") : t("picker.file.goto")
          }
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/40"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
    </div>
  );
}

export function FilePickerEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="px-3 pb-3 pt-1 text-[12px] text-content/50">{children}</p>
  );
}
