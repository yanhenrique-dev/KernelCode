import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLocale } from "../../../shared/lib/locale";
import { isLocalProject, type RecentProject } from "../../projects/model/recents";
import { type Session } from "../../sessions/model/session";
import {
  cancelSessionSearch,
  searchSessions,
  type SessionSummary,
} from "../../sessions/data/sessionStore";
import {
  flattenGrouped,
  groupHits,
  hitsFromContentMatches,
  hitsFromSessionSearch,
  mergeHits,
  type AppSearchHit,
  type SearchScope,
} from "../model/appSearch";
import {
  cancelProjectSearch,
  searchProject,
} from "../model/search";
import { useSearchSources } from "./useSearchSources";
import { useSearchSelection } from "./useSearchSelection";
import { type SearchOpenFile } from "./searchViewTypes";

type Options = {
  open: boolean;
  tabbed: boolean;
  cwd: string;
  recents: RecentProject[];
  history: SessionSummary[];
  sessions: Session[];
  focusToken: number;
  onClose: () => void;
  onOpenFile: SearchOpenFile;
  onOpenSession: (sessionId: string, blockId?: string, query?: string) => void;
  onOpenProject: (path: string) => void;
};

/** Query, sources, remote search and selection state for the search view. */
export function useSearchView({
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
}: Options) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const { t } = useLocale();
  const activeProjectSearchId = useRef<string | null>(null);
  const activeSessionOwner = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [contentHits, setContentHits] = useState<AppSearchHit[]>([]);
  const [remoteHits, setRemoteHits] = useState<AppSearchHit[]>([]);
  const [contentTruncated, setContentTruncated] = useState(false);
  const [sessionTruncated, setSessionTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = query.trim();
  const truncated = contentTruncated || sessionTruncated;
  const { fileHits, titleHits, liveMessageHits, projectHits } =
    useSearchSources({ open, cwd, recents, history, sessions, trimmed });

  const hits = useMemo(() => {
    if (!trimmed) return [];
    return flattenGrouped(
      groupHits(
        mergeHits(
          titleHits,
          liveMessageHits,
          remoteHits,
          fileHits,
          contentHits,
          projectHits,
        ),
        scope,
      ),
    );
  }, [
    contentHits,
    fileHits,
    liveMessageHits,
    projectHits,
    remoteHits,
    scope,
    titleHits,
    trimmed,
  ]);

  const { active, setActive, activeHit, openHit, onQueryKeyDown } =
    useSearchSelection({
      hits,
      trimmed,
      scope,
      onClose,
      onOpenFile,
      onOpenSession,
      onOpenProject,
    });

  useEffect(() => {
    if (!open || tabbed) return;
    setQuery("");
    setScope("all");
    setActive(0);
    setContentHits([]);
    setRemoteHits([]);
    setContentTruncated(false);
    setSessionTruncated(false);
    setError(null);
  }, [open, tabbed, setActive]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, focusToken]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  useEffect(() => {
    if (!open || !trimmed) {
      setRemoteHits([]);
      setContentHits([]);
      setSessionTruncated(false);
      setContentTruncated(false);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const jobs: Promise<void>[] = [];
      const wantSessions = scope === "all" || scope === "conversations";
      const wantFiles = scope === "all" || scope === "files";

      if (wantSessions) {
        const searchOwner = crypto.randomUUID();
        activeSessionOwner.current = searchOwner;
        setLoading(true);
        jobs.push(
          searchSessions({ query: trimmed, searchOwner })
            .then((result) => {
              if (cancelled) return;
              setRemoteHits(hitsFromSessionSearch(result.hits, t));
              setSessionTruncated(result.truncated);
            })
            .catch(() => {
              if (cancelled) return;
              setRemoteHits([]);
              setSessionTruncated(false);
            })
            .finally(() => {
              if (activeSessionOwner.current === searchOwner) {
                activeSessionOwner.current = null;
              }
            }),
        );
      } else {
        setRemoteHits([]);
        setSessionTruncated(false);
      }

      if (wantFiles && isLocalProject(cwd)) {
        const searchId = crypto.randomUUID();
        activeProjectSearchId.current = searchId;
        setLoading(true);
        jobs.push(
          searchProject({
            cwd,
            query: trimmed,
            searchId,
          })
            .then((result) => {
              if (cancelled) return;
              setContentHits(hitsFromContentMatches(result.matches));
              setContentTruncated(result.truncated);
              setError(null);
            })
            .catch((err: unknown) => {
              if (cancelled) return;
              setContentHits([]);
              setContentTruncated(false);
              setError(err instanceof Error ? err.message : String(err));
            })
            .finally(() => {
              if (activeProjectSearchId.current === searchId) {
                activeProjectSearchId.current = null;
              }
            }),
        );
      } else {
        setContentHits([]);
        setContentTruncated(false);
      }

      void Promise.all(jobs).then(() => {
        if (!cancelled) setLoading(false);
      });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const searchOwner = activeSessionOwner.current;
      activeSessionOwner.current = null;
      if (searchOwner) {
        void cancelSessionSearch(searchOwner).catch(() => undefined);
      }
      const searchId = activeProjectSearchId.current;
      activeProjectSearchId.current = null;
      if (searchId && isLocalProject(cwd)) {
        void cancelProjectSearch(cwd, searchId).catch(() => undefined);
      }
    };
  }, [cwd, open, scope, trimmed]);

  return {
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
  };
}
