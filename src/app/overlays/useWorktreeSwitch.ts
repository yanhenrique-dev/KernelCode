import {
  useCallback,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import { isBlankSession } from "../../features/projects/model/projectReturn";
import { currentWorkspace } from "../model/submissionFacts";
import {
  flushSessionCheckpoint,
  keepSessionChanges,
  notifyReviewChanged,
} from "../../features/sessions/model/checkpoint";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import {
  sessionWorkCwd,
  type Session,
} from "../../features/sessions/model/session";
import {
  shouldPersistSession,
  upsertSession,
} from "../../features/sessions/data/sessionStore";
import {
  listWorktrees,
  sessionInWorktree,
  type Worktree,
} from "./worktreeModel";
import { newTab } from "../../features/workspace/model/layout";
import { forgetHarnessSession } from "../../integrations/harness";
import { notifyGitChanged } from "../../platform/tauri/fs";
import { isEqualOrInside, pathKey } from "../../shared/lib/paths";
import type { Orchestrator } from "../../features/orchestration/model/orchestration";
import type { Translate } from "../../shared/lib/locale";

type Options = {
  t: Translate;
  orchestrator: Pick<Orchestrator, "forSession">;
  sessionsRef: RefObject<Session[]>;
  switchingWorktrees: RefObject<Map<string, string>>;
  removingWorktreePaths: RefObject<Set<string>>;
  removingSessionIds: RefObject<Set<string>>;
  pendingPersist: RefObject<Map<string, Session>>;
  workspacePins: RefObject<Map<string, string>>;
  appendTab: (tab: ReturnType<typeof newTab>, cwd: string) => void;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  setActiveTabId: (id: string) => void;
  setComposerFocused: Dispatch<SetStateAction<boolean>>;
  invalidateLoadedSession: (sessionId: string) => void;
  refreshHistory: (cwd: string) => Promise<void>;
};

/**
 * Moves a session to another worktree from the composer or the worktree
 * picker. A conversation already bound to the tree returns in place; a new
 * checkout gets its own conversation and tab.
 */
export function useWorktreeSwitch({
  t,
  orchestrator,
  sessionsRef,
  switchingWorktrees,
  removingWorktreePaths,
  removingSessionIds,
  pendingPersist,
  workspacePins,
  appendTab,
  setSessions,
  setActiveTabId,
  setComposerFocused,
  invalidateLoadedSession,
  refreshHistory,
}: Options) {
  const onWorktreeChange = useCallback(
    async (
      sessionId: string,
      tree: Worktree,
      fromComposer = false,
      isCurrent: () => boolean = () => true,
    ) => {
      if (!isCurrent()) return;
      const current = sessionsRef.current.find((s) => s.id === sessionId);
      if (
        !current ||
        current.busy ||
        removingSessionIds.current.has(sessionId) ||
        switchingWorktrees.current.has(sessionId)
      ) {
        throw new Error(t("app.gate.session.chdir_wait"));
      }
      if (
        !current.worktreeRemoved &&
        pathKey(sessionWorkCwd(current)) === pathKey(tree.path)
      )
        return;
      if (
        [...removingWorktreePaths.current].some((path) =>
          isEqualOrInside(tree.path, path),
        )
      ) {
        throw new Error(t("worktree.select_other"));
      }
      if (!current.worktreeRemoved && current.queuedMessages?.length) {
        throw new Error(t("app.gate.session.chdir_queued"));
      }
      const run = orchestrator.forSession(sessionId);
      if (run && ["active", "paused"].includes(run.status)) {
        throw new Error(t("app.gate.session.chdir_conflict"));
      }
      switchingWorktrees.current.set(sessionId, tree.path);
      pendingPersist.current.delete(sessionId);
      try {
        const listed = await listWorktrees(current.cwd);
        if (!isCurrent()) return;
        const target = listed.worktrees.find(
          (entry) =>
            pathKey(entry.path) === pathKey(tree.path) && !entry.missing,
        );
        if (!target) {
          throw new Error(t("worktree.refresh_picker"));
        }
        const source = sessionsRef.current.find((s) => s.id === sessionId);
        if (
          !source ||
          source.busy ||
          source.cwd !== current.cwd ||
          sessionWorkCwd(source) !== sessionWorkCwd(current)
        ) {
          throw new Error(t("worktree.reject_stale"));
        }
        const selected = sessionInWorktree(source, target);
        if (selected.id !== sessionId) {
          // Leave the original conversation, checkpoints, and live provider
          // context attached to the files they describe.
          const tab = newTab(selected.id);
          if (fromComposer)
            workspacePins.current.set(
              selected.id,
              currentWorkspace(source.cwd),
            );
          sessionsRef.current = [...sessionsRef.current, selected];
          setSessions(sessionsRef.current);
          appendTab(tab, selected.cwd);
          setActiveTabId(tab.id);
          setComposerFocused(true);
          return;
        }
        await flushSessionCheckpoint(sessionId);
        if (!isCurrent()) return;
        for (const harness of sessionChildHarnesses(source)) {
          await forgetHarnessSession(harness, sessionId);
          if (!isCurrent()) return;
        }
        const latest = sessionsRef.current.find((s) => s.id === sessionId);
        if (
          !latest ||
          (!latest.worktreeRemoved && !isBlankSession(latest)) ||
          latest.cwd !== current.cwd ||
          sessionWorkCwd(latest) !== sessionWorkCwd(current)
        ) {
          throw new Error(t("worktree.reject_stale"));
        }
        const next = sessionInWorktree(latest, target);
        if (fromComposer)
          workspacePins.current.set(sessionId, currentWorkspace(latest.cwd));
        else workspacePins.current.delete(sessionId);
        if (latest.worktreeRemoved)
          await keepSessionChanges(sessionId, target.path);
        pendingPersist.current.delete(sessionId);
        if (shouldPersistSession(next)) await upsertSession(next);
        if (!isCurrent()) return;
        invalidateLoadedSession(sessionId);
        sessionsRef.current = sessionsRef.current.map((s) =>
          s.id === sessionId ? next : s,
        );
        setSessions(sessionsRef.current);
        notifyGitChanged();
        notifyReviewChanged(sessionId);
        void refreshHistory(next.cwd);
      } finally {
        switchingWorktrees.current.delete(sessionId);
      }
    },
    [
      appendTab,
      invalidateLoadedSession,
      orchestrator,
      pendingPersist,
      refreshHistory,
      removingSessionIds,
      removingWorktreePaths,
      sessionsRef,
      setActiveTabId,
      setComposerFocused,
      setSessions,
      switchingWorktrees,
      t,
      workspacePins,
    ],
  );

  const onComposerWorktreeChange = useCallback(
    (sessionId: string, tree: Worktree) =>
      onWorktreeChange(sessionId, tree, true),
    [onWorktreeChange],
  );

  return { onWorktreeChange, onComposerWorktreeChange };
}
