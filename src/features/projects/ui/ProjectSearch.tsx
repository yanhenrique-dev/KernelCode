import {
  CaseSensitive,
  ChevronLeft,
  LoaderCircle,
  Regex,
  WholeWord,
} from "../../../shared/ui/icons";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  cancelProjectSearch,
  searchProject,
  type OpenFileFn,
  type ProjectSearchMatch,
  type ProjectSearchOptions,
  type ProjectSearchResult,
} from "../../search/model/search";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { useLocale } from "../../../shared/lib/locale";

type Props = {
  cwd: string;
  focusToken?: number;
  onClose: () => void;
  search?: (options: ProjectSearchOptions) => Promise<ProjectSearchResult>;
} & (
  | { onOpenFile: OpenFileFn; onOpenMatch?: never }
  | {
      onOpenFile?: never;
      onOpenMatch: (match: ProjectSearchMatch, pin: boolean) => void;
    }
);

type MatchGroup = {
  path: string;
  relative: string;
  name: string;
  matches: ProjectSearchMatch[];
};

/** One compiled highlight query shared by every match row in a result set. */
type Highlight =
  | { kind: "regex"; pattern: RegExp | null }
  | { kind: "text"; needle: string };

export function ProjectSearch({
  cwd,
  focusToken = 0,
  onOpenFile,
  onOpenMatch,
  onClose,
  search = searchProject,
}: Props) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [query, setQuery] = useState("");
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<ProjectSearchMatch[]>([]);
  const [truncated, setTruncated] = useState(false);
  const activeSearchId = useRef<string | null>(null);

  useEffect(() => {
    if (!focusToken) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !cwd || cwd === "~") {
      setMatches([]);
      setTruncated(false);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const searchId = crypto.randomUUID();
      activeSearchId.current = searchId;
      setLoading(true);
      setError(null);
      void search({
        cwd,
        query: trimmed,
        searchId,
        caseSensitive,
        wholeWord,
        regex,
        include: include.trim() || undefined,
        exclude: exclude.trim() || undefined,
      })
        .then((result) => {
          if (cancelled) return;
          setMatches(result.matches);
          setTruncated(result.truncated);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setMatches([]);
          setTruncated(false);
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        })
        .finally(() => {
          if (activeSearchId.current === searchId) activeSearchId.current = null;
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const searchId = activeSearchId.current;
      activeSearchId.current = null;
      if (searchId) {
        void cancelProjectSearch(cwd, searchId).catch(() => undefined);
      }
    };
  }, [caseSensitive, cwd, exclude, include, query, regex, wholeWord, search]);

  const groups = useMemo(() => groupMatches(matches), [matches]);
  const highlight = useMemo<Highlight | null>(() => {
    const needle = query.trim();
    if (!needle) return null;
    if (regex) {
      try {
        return {
          kind: "regex",
          pattern: new RegExp(needle, caseSensitive ? "" : "i"),
        };
      } catch {
        return { kind: "regex", pattern: null };
      }
    }
    return {
      kind: "text",
      needle: caseSensitive ? needle : needle.toLowerCase(),
    };
  }, [caseSensitive, query, regex]);
  const matchCount = matches.length;
  const fileCount = groups.length;

  const openMatch = (match: ProjectSearchMatch, pin = false) => {
    if (onOpenMatch) onOpenMatch(match, pin);
    else
      onOpenFile?.(
        match.path,
        { line: match.line, column: match.column },
        { exact: true, pin },
      );
  };

  const onQueryKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "Enter" && matches[0]) {
      event.preventDefault();
      openMatch(matches[0]);
    }
  };

  if (!cwd || cwd === "~") {
    return (
      <p className="px-3 py-2 text-[12px] text-content/50">{t("git.panel.no_project")}</p>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-1 border-b border-stroke px-1.5 py-1">
        <button
          type="button"
          onClick={onClose}
          title={t("project.search.back")}
          aria-label={t("project.search.back")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/50 hover:bg-content/10 hover:text-content"
        >
          <ChevronLeft aria-hidden className="size-4" strokeWidth={1.75} />
        </button>
        <span className="min-w-0 flex-1 truncate text-[12px] text-content/55">
          {t("project.search.in_files")}
        </span>
      </div>
      <div className="shrink-0 space-y-2 border-b border-stroke p-2">
        <div className="flex items-center gap-1 rounded-md border border-content/10 bg-content/5 px-2 pr-1 focus-within:border-content/20">
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onQueryKeyDown}
            placeholder={t("project.search.search")}
            aria-label={t("project.search.search")}
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent py-1.5 text-[12px] text-content outline-none placeholder:text-content/35"
          />
          <Toggle
            label={t("project.search.match_case")}
            active={caseSensitive}
            onClick={() => setCaseSensitive((value) => !value)}
          >
            <CaseSensitive aria-hidden className="size-3.5" strokeWidth={1.75} />
          </Toggle>
          <Toggle
            label={t("project.search.whole_word")}
            active={wholeWord}
            onClick={() => setWholeWord((value) => !value)}
          >
            <WholeWord aria-hidden className="size-3.5" strokeWidth={1.75} />
          </Toggle>
          <Toggle
            label={t("project.search.regex")}
            active={regex}
            onClick={() => setRegex((value) => !value)}
          >
            <Regex aria-hidden className="size-3.5" strokeWidth={1.75} />
          </Toggle>
        </div>
        <input
          value={include}
          onChange={(event) => setInclude(event.target.value)}
          placeholder={t("project.search.include")}
          aria-label={t("project.search.include")}
          spellCheck={false}
          className="w-full rounded-md border border-content/10 bg-content/5 px-2 py-1.5 text-[11px] text-content outline-none placeholder:text-content/35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        />
        <input
          value={exclude}
          onChange={(event) => setExclude(event.target.value)}
          placeholder={t("project.search.exclude")}
          aria-label={t("project.search.exclude")}
          spellCheck={false}
          className="w-full rounded-md border border-content/10 bg-content/5 px-2 py-1.5 text-[11px] text-content outline-none placeholder:text-content/35 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
        />
      </div>

      <div
        role="status"
        className="flex min-h-8 shrink-0 items-center gap-2 px-3 py-1.5 text-[11px] text-content/45"
      >
        {loading ? (
          <>
            <LoaderCircle aria-hidden className="size-3 animate-spin" strokeWidth={1.75} />
            <span>{t("project.search.searching")}</span>
          </>
        ) : error ? (
          <span className="text-red-400">{error}</span>
        ) : query.trim() ? (
          <span>
            {matchCount === 0
              ? t("project.search.no_results")
              : matchCount === 1
                ? t("project.search.results_one", { n: matchCount, f: fileCount })
                : t("project.search.results_many", { n: matchCount, f: fileCount })}
            {truncated ? t("project.search.limited") : ""}
          </span>
        ) : (
          <span>{t("project.search.type_hint")}</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-none">
        {groups.map((group) => (
          <section key={group.path} className="border-b border-stroke">
            <div className="flex items-center gap-1.5 px-2 py-1.5">
              <FileTypeIcon name={group.name} isDir={false} size={16} />
              <span className="min-w-0 flex-1 truncate text-[12px] text-content">
                {group.name}
              </span>
              <span className="rounded-full bg-accent/20 px-1.5 py-0.5 text-[10px] tabular-nums text-accent">
                {group.matches.length}
              </span>
            </div>
            <p
              className="truncate px-2 pb-1 text-[10px] text-content/40"
              title={group.relative}
            >
              {group.relative}
            </p>
            <ul>
              {group.matches.map((match) => (
                <li key={`${match.path}:${match.line}:${match.column}`}>
                  <button
                    type="button"
                    onClick={() => openMatch(match)}
                    onDoubleClick={() => openMatch(match, true)}
                    className="flex w-full items-start gap-2 px-2 py-1 text-left hover:bg-content/5"
                  >
                    <span className="w-7 shrink-0 pt-px text-right font-mono text-[11px] text-content/35 tabular-nums">
                      {match.line}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] leading-5 text-content/80">
                      <MatchPreview
                        preview={match.preview.trimEnd()}
                        highlight={highlight}
                        caseSensitive={caseSensitive}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Toggle({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={`grid size-6 place-items-center rounded-sm ${
        active
          ? "bg-selection-hover text-content"
          : "text-content/40 hover:bg-content/10 hover:text-content/70"
      }`}
    >
      {children}
    </button>
  );
}

function groupMatches(matches: ProjectSearchMatch[]): MatchGroup[] {
  const byPath = new Map<string, MatchGroup>();
  for (const match of matches) {
    const existing = byPath.get(match.path);
    if (existing) {
      existing.matches.push(match);
      continue;
    }
    byPath.set(match.path, {
      path: match.path,
      relative: match.relative,
      name: match.relative.split("/").pop() ?? match.relative,
      matches: [match],
    });
  }
  return [...byPath.values()];
}

function MatchPreview({
  preview,
  highlight,
  caseSensitive,
}: {
  preview: string;
  highlight: Highlight | null;
  caseSensitive: boolean;
}) {
  if (!highlight) return <>{preview}</>;
  if (highlight.kind === "regex") {
    if (!highlight.pattern) return <>{preview}</>;
    const match = preview.match(highlight.pattern);
    if (!match || match.index == null) return <>{preview}</>;
    const start = match.index;
    const end = start + match[0].length;
    return (
      <>
        {preview.slice(0, start)}
        <mark className="rounded-sm bg-accent/35 text-content">
          {preview.slice(start, end)}
        </mark>
        {preview.slice(end)}
      </>
    );
  }

  const source = caseSensitive ? preview : preview.toLowerCase();
  const index = source.indexOf(highlight.needle);
  if (index < 0) return <>{preview}</>;
  const end = index + highlight.needle.length;
  return (
    <>
      {preview.slice(0, index)}
      <mark className="rounded-sm bg-accent/35 text-content">
        {preview.slice(index, end)}
      </mark>
      {preview.slice(end)}
    </>
  );
}
