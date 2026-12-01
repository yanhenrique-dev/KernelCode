import { useEffect, useMemo, useState } from "react";
import { useLocale } from "../../../shared/lib/locale";
import { isLocalProject, type RecentProject } from "../../projects/model/recents";
import type { Session } from "../../sessions/model/session";
import type { SessionSummary } from "../../sessions/data/sessionStore";
import {
  loadProjectFiles,
  peekProjectFiles,
  rankProjectFiles,
  recentOpenedFiles,
} from "../../files/model/fileIndex";
import {
  conversationRowsFrom,
  hitsFromFileRanks,
  searchConversationTitles,
  searchRecentProjects,
  searchSessionMessages,
} from "../model/appSearch";

type Options = {
  open: boolean;
  cwd: string;
  recents: RecentProject[];
  history: SessionSummary[];
  sessions: Session[];
  trimmed: string;
};

/** Local file index plus the in-memory conversation, message and project hits. */
export function useSearchSources({
  open,
  cwd,
  recents,
  history,
  sessions,
  trimmed,
}: Options) {
  const { t } = useLocale();
  const [files, setFiles] = useState(() => peekProjectFiles(cwd) ?? []);

  useEffect(() => {
    if (!open) return;
    if (!isLocalProject(cwd)) {
      setFiles([]);
      return;
    }
    const cached = peekProjectFiles(cwd);
    if (cached) setFiles(cached);
    let cancelled = false;
    void loadProjectFiles(cwd).then((next) => {
      if (!cancelled) setFiles(next);
    });
    return () => {
      cancelled = true;
    };
  }, [cwd, open]);

  const conversationRows = useMemo(
    () => conversationRowsFrom(history, sessions),
    [history, sessions],
  );
  const fileHits = useMemo(
    () =>
      trimmed && isLocalProject(cwd)
        ? hitsFromFileRanks(
            rankProjectFiles(files, trimmed, recentOpenedFiles(cwd), 40),
          )
        : [],
    [cwd, files, trimmed],
  );
  const titleHits = useMemo(
    () => (trimmed ? searchConversationTitles(conversationRows, trimmed, t) : []),
    [conversationRows, trimmed],
  );
  const liveMessageHits = useMemo(
    () =>
      trimmed
        ? searchSessionMessages(
            sessions.map((session) => ({
              id: session.id,
              cwd: session.cwd,
              harness: session.harness,
              title: session.title,
              updatedAt: Date.now(),
              blocks: session.blocks,
            })),
            trimmed,
            t,
          )
        : [],
    [sessions, trimmed, t],
  );
  const projectHits = useMemo(
    () => (trimmed ? searchRecentProjects(recents, trimmed) : []),
    [recents, trimmed],
  );

  return { fileHits, titleHits, liveMessageHits, projectHits };
}
