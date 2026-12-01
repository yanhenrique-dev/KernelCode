import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  loadProjectFiles,
  peekProjectFiles,
  rankProjectFiles,
  recentOpenedFiles,
  rememberOpenedFile,
  type RankedFile,
} from "../model/fileIndex";
import { looksLikeProject } from "../../projects/model/recents";
import type { OpenFileFn } from "../../search/model/search";
import { useLocale } from "../../../shared/lib/locale";
import {
  clampActive,
  FILE_PICKER_ACTIONS,
  rankPickerActions,
  stepActive,
  type RankedAction,
} from "./FilePickerSearch";

type Props = {
  open: boolean;
  cwd: string;
  openPaths?: string[];
  initialQuery?: string;
  onOpenFile: OpenFileFn;
  onRunAction: (id: string) => void;
  onClose: () => void;
};

export function useFilePickerState({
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
      FILE_PICKER_ACTIONS.map(({ labelKey, ...rest }) => ({
        ...rest,
        label: t(labelKey),
      })),
    [t],
  );
  const actionResults = useMemo(
    (): RankedAction[] => rankPickerActions(actions, actionQuery, paletteMode),
    [actionQuery, paletteMode, actions],
  );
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
    setActive((index) => clampActive(index, optionCount));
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
      setActive((index) => stepActive(index, optionCount, 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (optionCount === 0) return;
      setActive((index) => stepActive(index, optionCount, -1));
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

  return {
    search,
    query,
    setQuery,
    active,
    setActive,
    files,
    loading,
    error,
    paletteMode,
    actionQuery,
    results,
    actions,
    actionResults,
    optionCount,
    onSearchKey,
    pick,
    runAction,
  };
}
