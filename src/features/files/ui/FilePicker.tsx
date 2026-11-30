import { RefreshCw, Search } from "../../../shared/ui/icons";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  loadProjectFiles,
  peekProjectFiles,
  rankProjectFiles,
  recentOpenedFiles,
  rememberOpenedFile,
  type RankedFile,
} from "../model/fileIndex";
import { LAYER } from "../../../shared/lib/layers";
import { fuzzyMatch, type FuzzyHit } from "../../../shared/lib/fuzzy";
import {
  looksLikeProject,
} from "../../projects/model/recents";
import type { OpenFileFn } from "../../search/model/search";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { SlidingMenuList } from "../../../shared/ui/SlidingMenuList";
import { FileTypeIcon } from "./FileTypeIcon";
import { MatchText } from "../../../shared/ui/MatchText";
import { MOD, SHIFT } from "../../../platform/tauri/platform";
import { t, useLocale, type Translate, type LocaleKey } from "../../../shared/lib/locale";

const enTranslate: Translate = (key, vars) => t("en", key, vars);

type Action = {
  id: string;
  label: string;
  hint?: string;
};


type RankedAction = Action & FuzzyHit;
export function reloadActionHint(mod = MOD, shift = SHIFT) {
  return `${mod}${shift}R`;
}

const ACTIONS: readonly { id: string; labelKey: LocaleKey; hint?: string }[] = [
  {
    id: "reload",
    labelKey: "picker.file.reload_kernelcode",
    hint: reloadActionHint(),
  },
];

type Props = {
  open: boolean;
  cwd: string;
  openPaths?: string[];
  initialQuery?: string;
  onOpenFile: OpenFileFn;
  onRunAction: (id: string) => void;
  onClose: () => void;
};

export function FilePicker({
  open,
  cwd,
  openPaths = [],
  initialQuery = "",
  onOpenFile,
  onRunAction,
  onClose,
}: Props) {
  const { t } = useLocale();
  const peekFiles = useCallback(() => peekProjectFiles(cwd), [cwd]);
  const search = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [files, setFiles] = useState(() => peekFiles() ?? []);
  const [loading, setLoading] = useState(() => peekFiles() == null);
  const [error, setError] = useState<string | null>(null);

  const recents = useMemo(() => {
    // `recentOpenedFiles` is a mutable module store. Reading `open` here makes
    // the refresh explicit when the dialog reopens for the same cwd.
    if (!open) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const path of [...recentOpenedFiles(cwd), ...openPaths]) {
      if (seen.has(path)) continue;
      seen.add(path);
      out.push(path);
    }
    return out;
  }, [cwd, openPaths, open]);
  const paletteMode = query.trim().startsWith(">");
  const actionQuery = paletteMode ? query.trim().slice(1).trim() : "";

  const results = useMemo(
    () => (paletteMode ? [] : rankProjectFiles(files, query, recents)),
    [files, paletteMode, query, recents],
  );
  const actions = useMemo(
    () =>
      ACTIONS.map(({ labelKey, ...rest }) => ({
        ...rest,
        label: t(labelKey),
      })),
    [t],
  );
  const actionResults = useMemo((): RankedAction[] => {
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
  }, [actionQuery, paletteMode, actions]);
  const optionCount = paletteMode ? actionResults.length : results.length;

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setActive(0);
    setError(null);
    const searchable = looksLikeProject(cwd);
    const cached = peekFiles();
    if (cached) {
      setFiles(cached);
      setLoading(false);
    } else {
      setFiles([]);
      setLoading(searchable);
    }
    if (!searchable) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void loadProjectFiles(cwd, true)
      .then((next) => {
        if (cancelled) return;
        setFiles(next);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, cwd, initialQuery, peekFiles]);

  useEffect(() => {
    setActive((index) =>
      optionCount === 0 ? 0 : Math.min(index, optionCount - 1),
    );
  }, [optionCount]);

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!open) return null;

  const pick = (file: RankedFile) => {
    rememberOpenedFile(cwd, file.path);
    onOpenFile(file.path, undefined, { exact: true });
    onClose();
  };
  const runAction = (action: RankedAction) => {
    onRunAction(action.id);
    onClose();
  };

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (optionCount === 0) return;
      setActive((index) => (index + 1) % optionCount);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (optionCount === 0) return;
      setActive((index) => (index - 1 + optionCount) % optionCount);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (paletteMode) {
        const action = actionResults[active];
        if (action) runAction(action);
      } else {
        const file = results[active];
        if (file) pick(file);
      }
      return;
    }
    if (e.key === "Tab") e.preventDefault();
  };

  const empty = emptyLabel({
    cwd,
    query,
    loading,
    error,
    fileCount: files.length,
    matchCount: results.length,
    paletteMode,
    actionCount: actionResults.length,
  }, t);

  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: LAYER.dialog }}>
      <div className="absolute inset-0" onMouseDown={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={paletteMode ? t("picker.file.palette") : t("picker.file.goto")}
        data-file-picker
        onMouseDown={(e) => e.stopPropagation()}
        className="absolute left-1/2 top-[12%] flex w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl"
      >
        <div className="pb-1.5">
          <label className="flex items-center gap-2 border-b border-stroke px-2 py-2.5 text-content/50">
            <Search className="size-3.5 shrink-0" strokeWidth={1.75} />
            <input
              ref={search}
              type="text"
              value={query}
              placeholder={t("picker.file.title")}
              aria-label={paletteMode ? t("picker.file.palette") : t("picker.file.goto")}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-content outline-none placeholder:text-content/40"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onSearchKey}
            />
          </label>
        </div>
        {empty ? (
          <p className="px-3 pb-3 pt-1 text-[12px] text-content/50">{empty}</p>
        ) : paletteMode ? (
          <ActionList
            actions={actionResults}
            active={active}
            query={actionQuery}
            onActive={setActive}
            onRun={runAction}
          />
        ) : (
          <FileList
            files={results}
            active={active}
            query={query}
            onActive={setActive}
            onPick={pick}
          />
        )}
      </div>
    </div>,
    document.body,
  );
}

function emptyLabel(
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

function ActionList({
  actions,
  active,
  query,
  onActive,
  onRun,
}: {
  actions: RankedAction[];
  active: number;
  query: string;
  onActive: (index: number) => void;
  onRun: (action: RankedAction) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.file.commands")}
      className="max-h-[min(380px,50vh)] overflow-y-auto overscroll-none px-1.5 pb-1.5"
    >
      <SlidingMenuList
        activeKey={active >= 0 ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {actions.map((action, index) => {
          const highlighted = index === active;
          return (
            <button
              key={action.id}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={highlighted}
              data-menu-row={index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onRun(action)}
              className="relative z-10 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm leading-none text-content"
            >
              <RefreshCw
                className="size-4 shrink-0 text-content/50"
                strokeWidth={1.75}
              />
              <span className="min-w-0 flex-1 truncate">
                <MatchText
                  text={action.label}
                  positions={action.positions}
                  active={Boolean(query)}
                />
              </span>
              {action.hint ? (
                <kbd className="ml-auto shrink-0 rounded border border-content/10 bg-content/5 px-1.5 py-0.5 font-mono text-[10px] text-content/50">
                  {action.hint}
                </kbd>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}
function FileList({
  files,
  active,
  query,
  onActive,
  onPick,
}: {
  files: RankedFile[];
  active: number;
  query: string;
  onActive: (index: number) => void;
  onPick: (file: RankedFile) => void;
}) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div
      ref={lockOverscroll}
      role="listbox"
      aria-label={t("picker.file.files")}
      className="max-h-[min(380px,50vh)] overflow-y-auto overscroll-none px-1.5 pb-1.5"
    >
      <SlidingMenuList
        activeKey={active >= 0 ? String(active) : null}
        onActive={(index) => onActive(index)}
      >
        {files.map((file, index) => {
          const highlighted = index === active;
          const slash = file.relative.lastIndexOf("/");
          const dir = slash === -1 ? "" : file.relative.slice(0, slash);
          const nameOffset = slash === -1 ? 0 : slash + 1;
          return (
            <button
              key={file.path}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={highlighted}
              data-menu-row={index}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(file)}
              className="relative z-10 flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm leading-none text-content"
            >
              <span className="shrink-0">
                <FileTypeIcon name={file.name} isDir={false} />
              </span>
              <span className="min-w-0 flex-1 truncate">
                <MatchText
                  text={file.name}
                  positions={file.positions
                    .filter((pos) => pos >= nameOffset)
                    .map((pos) => pos - nameOffset)}
                  active={Boolean(query.trim())}
                />
              </span>
              {dir ? (
                <span className="min-w-0 max-w-[45%] truncate font-mono text-[11px] text-content/40">
                  <MatchText
                    text={dir}
                    positions={file.positions.filter((pos) => pos < slash)}
                    active={Boolean(query.trim())}
                  />
                </span>
              ) : null}
            </button>
          );
        })}
      </SlidingMenuList>
    </div>
  );
}
