import {
  useCallback,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import {
  openChangesTab,
  openCommitTab,
  openSessionChangesTab,
} from "../../features/workspace/model/layout";
import {
  resolveOpenablePath,
  rememberOpenedFile,
} from "../../features/files/model/fileIndex";
import {
  newFileTab,
  openEditorTab,
  type WorkspaceTab,
} from "../../features/workspace/model/layout";
import { loadDiffViewer } from "../../features/settings/model/prefs";
import type { GitFileDiffKind, GitHistoryCommit } from "../../platform/tauri/fs";
import type { Session } from "../../features/sessions/model/session";
import type { MonoChangesRequest } from "../../features/monos/ui/MonoChangesView";

type Options = {
  activeTabId: string;
  gitCwdRef: MutableRefObject<string>;
  sessionsRef: MutableRefObject<Session[]>;
  sidebarCwdRef: MutableRefObject<string>;
  setTabs: Dispatch<SetStateAction<WorkspaceTab[]>>;
  setSidebarTab: (tab: "changes", cwd: string | undefined) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  setMonoShownSession: Dispatch<SetStateAction<string | null>>;
  setMonoOverviewDocument: Dispatch<SetStateAction<string | null>>;
  setMonoChangesRequest: Dispatch<SetStateAction<MonoChangesRequest>>;
  setMonoOverviewTab: (tab: "changes") => void;
  setMonoOverviewOpen: Dispatch<SetStateAction<boolean>>;
};

/** Open diffs and reviews in the active tab or the Mono overview. */
export function useDiffOpenHandlers({
  activeTabId,
  gitCwdRef,
  sessionsRef,
  sidebarCwdRef,
  setTabs,
  setSidebarTab,
  setComposerFocused,
  setMonoShownSession,
  setMonoOverviewDocument,
  setMonoChangesRequest,
  setMonoOverviewTab,
  setMonoOverviewOpen,
}: Options) {
  // The click is applied only after an async path lookup. Track the latest
  // active tab so the result lands in whatever tab the user is on when the
  // lookup finishes, not the one that was active when they clicked.
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;

  const onOpenDiff = useCallback(
    (
      path?: string,
      session?: { sessionId: string; cwd: string },
      changeKind?: GitFileDiffKind,
      pin = false,
      options?: { exact?: boolean },
    ) => {
      void (async () => {
        const diffCwd = session?.cwd ?? gitCwdRef.current;
        const diffProjectCwd = session
          ? sessionsRef.current.find((entry) => entry.id === session.sessionId)
              ?.cwd
          : sidebarCwdRef.current;
        const resolved = path
          ? options?.exact
            ? path
            : ((await resolveOpenablePath(diffCwd, path)) ?? path)
          : undefined;
        if (resolved) rememberOpenedFile(diffCwd, resolved);
        // Re-read at resolution time: the active tab may have changed while
        // the path resolved. If its replacement is gone by the time the state
        // updater runs, drop the open rather than resurrect or hide it.
        const targetTabId = activeTabIdRef.current;
        setTabs((prev) => {
          if (!prev.some((tab) => tab.id === targetTabId)) return prev;
          return prev.map((tab) => {
            if (tab.id !== targetTabId) return tab;
            if (session) {
              return openSessionChangesTab(
                tab,
                session.cwd,
                session.sessionId,
                resolved,
                diffProjectCwd,
                pin,
              );
            }
            if (loadDiffViewer() === "unified") {
              return openChangesTab(
                tab,
                diffCwd,
                resolved,
                changeKind,
                diffProjectCwd,
              );
            }
            if (!resolved) return tab;
            return openEditorTab(
              tab,
              newFileTab(resolved, diffCwd, true, changeKind, diffProjectCwd),
              { pin },
            );
          });
        });
        setSidebarTab("changes", diffProjectCwd);
        setComposerFocused(false);
      })();
    },
    [gitCwdRef, sessionsRef, setComposerFocused, setSidebarTab, setTabs, sidebarCwdRef],
  );

  // A Mono view covers the workspace, so its session changes open on the
  // overview's Changes tab instead of in a project tab hidden behind it.
  const openMonoChanges = useCallback((request: MonoChangesRequest) => {
    setMonoShownSession(null);
    setMonoOverviewDocument(null);
    setMonoChangesRequest(request);
    setMonoOverviewTab("changes");
    setMonoOverviewOpen(true);
  }, [setMonoChangesRequest, setMonoOverviewDocument, setMonoOverviewOpen, setMonoOverviewTab, setMonoShownSession]);

  const onOpenMonoDiff = useCallback(
    (path?: string, session?: { sessionId: string; cwd: string }) => {
      if (!session) {
        onOpenDiff(path);
        return;
      }
      openMonoChanges({ path });
    },
    [onOpenDiff, openMonoChanges],
  );
  const onCommitMonoChanges = useCallback(
    () => openMonoChanges({}),
    [openMonoChanges],
  );

  const onOpenWorkingTreeDiff = useCallback(
    (path: string, kind?: GitFileDiffKind, pin?: boolean) =>
      onOpenDiff(path, undefined, kind, pin, { exact: true }),
    [onOpenDiff],
  );

  /** Stack one section's working-tree changes in one review, whatever the diff-view setting. */
  const onOpenAllChanges = useCallback(
    (kind: GitFileDiffKind) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? openChangesTab(
                tab,
                gitCwdRef.current,
                undefined,
                kind,
                sidebarCwdRef.current,
              )
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId, gitCwdRef, setComposerFocused, setTabs, sidebarCwdRef],
  );

  const onOpenCommit = useCallback(
    (commit: GitHistoryCommit, pin?: boolean) => {
      setTabs((prev) =>
        prev.map((tab) =>
          tab.id === activeTabId
            ? openCommitTab(
                tab,
                gitCwdRef.current,
                {
                  sha: commit.sha,
                  shortSha: commit.shortSha,
                  subject: commit.subject,
                },
                sidebarCwdRef.current,
                pin,
              )
            : tab,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId, gitCwdRef, setComposerFocused, setTabs, sidebarCwdRef],
  );

  return {
    onOpenDiff,
    onOpenMonoDiff,
    onCommitMonoChanges,
    onOpenWorkingTreeDiff,
    onOpenAllChanges,
    onOpenCommit,
  };
}
