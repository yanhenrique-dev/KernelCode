import { useEffect, useRef, useState } from "react";
import { GitBranch, RefreshCw, Search, X } from "../../../shared/ui/icons";
import { useLocale } from "../../../shared/lib/locale";
import { PaneHeader } from "../../../shared/ui/PaneHeader";
import type { GitHistoryCommit } from "../../../platform/tauri/fs";

export function GitHistoryToolbar({
  cwd,
  commits,
  loading,
  error,
  onRefresh,
  query,
  onQueryChange,
}: {
  cwd: string;
  commits: GitHistoryCommit[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  query: string;
  onQueryChange: (query: string) => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const wasSearching = useRef(false);
  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
    else if (wasSearching.current) searchButton.current?.focus();
    wasSearching.current = searchOpen;
  }, [searchOpen]);
  const { t } = useLocale();
  const closeSearch = () => {
    onQueryChange("");
    setSearchOpen(false);
  };
  const head = commits.find((commit) => commit.head);
  const branch = head?.refs.find((ref) => ref.kind === "local")?.name;
  const actionClass =
    "flex size-6 shrink-0 items-center justify-center rounded-md text-content/50 hover:bg-content/5 hover:text-content disabled:pointer-events-none disabled:opacity-40";
  return (
    <div className="shrink-0">
      <PaneHeader compact role="toolbar" aria-label={t("shell.session.history")}>
        {searchOpen ? (
          <>
            <Search aria-hidden className="size-3.5 shrink-0 text-content/45" />
            <input
              ref={searchInput}
              type="text"
              aria-label={t("git.history.search_commits")}
              placeholder={t("git.history.search_placeholder")}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  closeSearch();
                }
              }}
              className="h-full min-w-0 flex-1 bg-transparent text-[12px] font-normal text-content outline-none placeholder:text-content/35"
            />
            <button
              type="button"
              aria-label={t("git.history.close_search")}
              title={t("git.history.close_search")}
              className={actionClass}
              onClick={closeSearch}
            >
              <X className="size-3" />
            </button>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <GitBranch className="size-3.5 shrink-0 text-content/45" />
              <span
                className="truncate"
                title={
                  branch ??
                  (head
                    ? t("git.history.detached_head")
                    : t("shell.session.history"))
                }
              >
                {branch ?? (head ? head.shortSha : t("shell.session.history"))}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                ref={searchButton}
                type="button"
                aria-label={t("git.history.search_aria")}
                title={t("git.history.search_aria")}
                className={actionClass}
                onClick={() => setSearchOpen(true)}
              >
                <Search className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label={t("git.history.refresh")}
                title={t("git.history.refresh")}
                disabled={!cwd || cwd === "~" || loading}
                className={actionClass}
                onClick={() => void onRefresh()}
              >
                <RefreshCw
                  className={`size-3.5 ${loading ? "animate-spin motion-reduce:animate-none" : ""}`}
                />
              </button>
            </div>
          </>
        )}
      </PaneHeader>
      {error ? (
        <p
          role="alert"
          className="border-b border-stroke px-3 py-2 break-words text-[11px] text-red-400"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
