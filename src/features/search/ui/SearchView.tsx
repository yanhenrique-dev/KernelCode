import { useLocale } from "../../../shared/lib/locale";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { type RecentProject } from "../../projects/model/recents";
import type { Session } from "../../sessions/model/session";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import { SearchEmptyState } from "./SearchEmptyState";
import { SearchResultList } from "./SearchResultList";
import { SearchToolbar } from "./SearchToolbar";
import { useSearchView } from "./useSearchView";
import { type SearchOpenFile } from "./searchViewTypes";

type Props = {
  tabbed?: boolean;
  open: boolean;
  cwd: string;
  recents: RecentProject[];
  history: SessionSummary[];
  sessions: Session[];
  focusToken?: number;
  besideRail?: boolean;
  onClose: () => void;
  onToggleSidebar?: () => void;
  onOpenFile: SearchOpenFile;
  onOpenSession: (sessionId: string, blockId?: string, query?: string) => void;
  onOpenProject: (path: string) => void;
};

export function SearchView({
  tabbed = false,
  open,
  cwd,
  recents,
  history,
  sessions,
  focusToken = 0,
  besideRail = false,
  onClose,
  onToggleSidebar,
  onOpenFile,
  onOpenSession,
  onOpenProject,
}: Props) {
  const {
    inputRef,
    listId,
    query,
    setQuery,
    scope,
    setScope,
    active,
    setActive,
    loading,
    error,
    hits,
    activeHit,
    trimmed,
    truncated,
    onQueryKeyDown,
    openHit,
  } = useSearchView({
    open,
    tabbed,
    cwd,
    recents,
    history,
    sessions,
    focusToken,
    onClose,
    onOpenFile,
    onOpenSession,
    onOpenProject,
  });
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();

  if (!open) return null;

  const empty = !trimmed;
  const noResults = !empty && hits.length === 0 && !loading;
  const limitNotice = truncated ? (
    <p className="px-2.5 py-1 text-[11px] text-content/45">
      {t("search.results_limited")}
    </p>
  ) : null;

  return (
    <div
      role="search"
      aria-label={t("search.label")}
      data-app-search
      className="flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      <SearchToolbar
        tabbed={tabbed}
        besideRail={besideRail}
        onClose={onClose}
        onToggleSidebar={onToggleSidebar}
        inputRef={inputRef}
        query={query}
        onQueryChange={setQuery}
        onQueryKeyDown={onQueryKeyDown}
        loading={loading}
        scope={scope}
        onScopeChange={setScope}
        hasHits={hits.length > 0}
        listId={listId}
        activeDescendant={activeHit ? `${listId}-option-${active}` : undefined}
      />

      <p role="status" className="sr-only">
        {loading
          ? t("project.search.searching")
          : empty || (error && hits.length === 0)
            ? ""
            : noResults
              ? t("search.no_results")
              : `${t("search.results")}: ${hits.length}`}
      </p>

      <div
        ref={lockOverscroll}
        className={
          empty
            ? "flex min-h-0 flex-1 items-center justify-center overflow-y-auto overscroll-none"
            : "min-h-0 flex-1 overflow-y-auto overscroll-none px-1.5 py-1.5"
        }
      >
        {empty ? (
          <SearchEmptyState />
        ) : error && hits.length === 0 ? (
          <p role="alert" className="px-2 py-1.5 text-[12px] text-red-400">
            {error}
          </p>
        ) : noResults ? (
          <>
            <p className="px-2 py-1.5 text-[12px] text-content/50">{t("search.no_results")}</p>
            {limitNotice}
          </>
        ) : (
          <>
            {limitNotice}
            <SearchResultList
              listId={listId}
              hits={hits}
              active={active}
              query={trimmed}
              onActive={setActive}
              onOpen={openHit}
            />
          </>
        )}
      </div>
    </div>
  );
}
