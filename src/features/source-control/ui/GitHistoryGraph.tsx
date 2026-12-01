import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "../../../shared/ui/icons";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { useLocale } from "../../../shared/lib/locale";
import type { GitHistoryCommit } from "../../../platform/tauri/fs";
import { layoutGitGraph } from "../model/gitGraph";
import { GitHistoryRow } from "./GitHistoryRow";
import { GitHistoryToolbar } from "./GitHistoryToolbar";
import { useGitHistory } from "./useGitHistory";

type Props = {
  cwd: string;
  enabled: boolean;
  expanded?: boolean;
  selectedSha?: string;
  /** Omit for the full-height History tab with its own toolbar. */
  onToggleExpanded?: () => void;
  onOpenCommit: (commit: GitHistoryCommit, pin?: boolean) => void;
};

export function GitHistoryGraph({
  cwd,
  enabled,
  expanded = true,
  selectedSha,
  onToggleExpanded,
  onOpenCommit,
}: Props) {
  const { t } = useLocale();
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const standalone = !onToggleExpanded;
  const { commits, loading, error, refresh } = useGitHistory(
    cwd,
    enabled && expanded,
  );
  const rows = useMemo(() => layoutGitGraph(commits), [commits]);
  const [search, setSearch] = useState({ cwd, query: "" });
  useEffect(() => {
    setSearch((current) =>
      current.cwd === cwd ? current : { cwd, query: "" },
    );
  }, [cwd]);
  const query = standalone && search.cwd === cwd ? search.query : "";
  const searchText = query.trim().toLocaleLowerCase();
  const items = useMemo(
    () =>
      commits.flatMap((commit, index) => {
        const row = rows[index];
        if (!row) return [];
        if (
          searchText &&
          ![
            commit.subject,
            commit.author,
            commit.sha,
            ...commit.refs.map((ref) => ref.name),
          ].some((value) => value.toLocaleLowerCase().includes(searchText))
        )
          return [];
        return [{ commit, row }];
      }),
    [commits, rows, searchText],
  );

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      {onToggleExpanded ? (
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-label={expanded ? t("picker.graph.collapse") : t("picker.graph.expand")}
          className={`flex w-full shrink-0 items-center gap-1 px-3 text-left leading-none hover:bg-content/5 ${
            expanded ? "h-7" : "h-full"
          }`}
        >
          <span className="text-[10px] font-semibold tracking-[0.04em] text-content/55 uppercase">
            {t("git.history.graph")}
          </span>
          {expanded ? (
            <ChevronDown
              className="ml-auto size-3.5 shrink-0 text-content/50"
              strokeWidth={1.75}
            />
          ) : (
            <ChevronRight
              className="ml-auto size-3.5 shrink-0 text-content/50"
              strokeWidth={1.75}
            />
          )}
        </button>
      ) : (
        <GitHistoryToolbar
          key={cwd}
          cwd={cwd}
          commits={commits}
          loading={loading}
          error={error}
          onRefresh={refresh}
          query={query}
          onQueryChange={(query) => setSearch({ cwd, query })}
        />
      )}
      {expanded ? (
        <div
          ref={lockOverscroll}
          className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-none"
        >
          {!cwd || cwd === "~" ? (
            <p className="px-3 py-2 text-[12px] text-content/45">
              {t("git.panel.no_project")}
            </p>
          ) : error && commits.length === 0 ? (
            standalone ? null : (
              <p className="px-3 py-2 text-[12px] text-content/45">{error}</p>
            )
          ) : commits.length === 0 ? (
            <p className="px-3 py-2 text-[12px] text-content/45">
              {loading ? t("git.history.loading") : t("picker.graph.no_commits")}
            </p>
          ) : items.length === 0 ? (
            <p className="px-3 py-4 text-center text-[12px] text-content/45">
              {t("git.history.no_match")}
            </p>
          ) : (
            <ul className="min-w-0 max-w-full">
              {items.map(({ commit, row }) => (
                <GitHistoryRow
                  key={commit.sha}
                  commit={commit}
                  row={row}
                  active={selectedSha === commit.sha}
                  detailed={standalone}
                  filtered={Boolean(searchText)}
                  onOpen={(pin) => onOpenCommit(commit, pin)}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}

export {
  GraphResizeSash,
  GRAPH_PANEL_DEFAULT,
  GRAPH_PANEL_MIN,
  loadGraphPanelHeight,
  saveGraphPanelHeight,
} from "./GitHistoryResizeSash";
