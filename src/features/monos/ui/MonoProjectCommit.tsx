import { useCallback, useEffect, useState } from "react";
import {
  cachedIndex,
  rememberIndex,
  sameIndex,
} from "../../source-control/ui/GitChangesPanel";
import {
  gitDiffIndex,
  subscribeGitChanged,
  type GitDiffIndex,
} from "../../source-control/ui/gitPanelPlatform";
import type { HarnessId } from "../../sessions/model/session";
import { MonoCommitComposer } from "./MonoCommitComposer";
import { MonoProjectChanges } from "./MonoProjectChanges";
import type { MonoProjectFile } from "./monoProjectCommitTypes";
import { useMonoProjectCommit } from "./useMonoProjectCommit";

export type { MonoProjectFile } from "./monoProjectCommitTypes";

/**
 * Live Git status for a project a Mono touched. It opens on the last status
 * read for that checkout, here or in the project's Changes panel, and
 * refreshes behind it.
 */
export function useProjectIndex(root: string | undefined): {
  index: GitDiffIndex | null;
  reload: () => void;
} {
  const [loaded, setLoaded] = useState<{
    root: string | undefined;
    index: GitDiffIndex | null;
  }>(() => ({ root, index: cachedIndex(root) }));
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!root) return;
    let cancelled = false;
    let generation = 0;
    const load = () => {
      const current = ++generation;
      void gitDiffIndex(root)
        .then((next) => {
          if (cancelled || current !== generation) return;
          rememberIndex(root, next);
          setLoaded((previous) =>
            previous.root === root && sameIndex(previous.index, next)
              ? previous
              : { root, index: next },
          );
        })
        .catch(() => {
          if (cancelled || current !== generation) return;
          rememberIndex(root, null);
          setLoaded({ root, index: null });
        });
    };
    load();
    const unsubscribe = subscribeGitChanged(load);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("focus", load);
    };
  }, [root, nonce]);

  return {
    index: loaded.root === root ? loaded.index : cachedIndex(root),
    reload,
  };
}

/**
 * Commit a Mono's work in one project. Staging goes through the Git index,
 * so it matches what the project's own Changes panel shows.
 */
export function MonoProjectCommit({
  sessionId,
  cwd,
  root,
  files,
  index,
  reloadIndex,
  textHarness,
  onOpenFile,
}: {
  sessionId: string;
  /** The session's checkpoint folder, which owns `file.relative`. */
  cwd: string;
  root: string;
  files: MonoProjectFile[];
  index: GitDiffIndex | null;
  reloadIndex: () => void;
  textHarness?: HarnessId;
  /** The file, opened with its changes over the list. */
  onOpenFile: (path: string) => void;
}) {
  const {
    pr,
    message,
    setMessage,
    busy,
    status,
    staged,
    unstaged,
    hasRemote,
    hasOpenPr,
    onDefault,
    canCommit,
    canCommitPush,
    canCommitPushPr,
    canPublish,
    canSync,
    canCreatePr,
    generate,
    cancelGenerate,
    commit,
    sync,
    createPr,
    onAction,
    onFolderAction,
    stageAll,
    unstageAll,
  } = useMonoProjectCommit({
    sessionId,
    cwd,
    root,
    files,
    index,
    reloadIndex,
    textHarness,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-mono-commit={root}>
      <MonoCommitComposer
        index={index}
        pr={pr}
        message={message}
        busy={busy}
        stagedCount={staged.length}
        hasRemote={hasRemote}
        hasOpenPr={hasOpenPr}
        onDefault={onDefault}
        canCommit={canCommit}
        canCommitPush={canCommitPush}
        canCommitPushPr={canCommitPushPr}
        canPublish={canPublish}
        canSync={canSync}
        canCreatePr={canCreatePr}
        onMessageChange={setMessage}
        onGenerate={() => void generate()}
        onCancelGenerate={cancelGenerate}
        onCommit={(push, createPr) => void commit(push, createPr)}
        onSync={() => void sync()}
        onCreatePr={() => void createPr()}
      />
      <MonoProjectChanges
        index={index}
        staged={staged}
        unstaged={unstaged}
        status={status}
        busy={busy}
        onOpenFile={onOpenFile}
        onAction={onAction}
        onFolderAction={onFolderAction}
        onStageAll={() => void stageAll()}
        onUnstageAll={() => void unstageAll()}
      />
    </div>
  );
}
