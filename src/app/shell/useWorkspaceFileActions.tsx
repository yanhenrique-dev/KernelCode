import type { WorkspaceProjectActionsState } from "./useWorkspaceProjectActions";

import { useFileOpenAction } from "../overlays/useFilePickerActions";
import { useSessionChoiceHandlers } from "../hooks/useSessionChoiceHandlers";
import { useSessionSubmit } from "../hooks/useSessionSubmission";
import type { Submit } from "../model/submission";
import { useCallback } from "react";
import { findSurfacePane } from "../../features/workspace/model/layout";
import { newPlanTab } from "../../features/workspace/model/layout";
import { openEditorTab } from "../../features/workspace/model/layout";
import { pinEditorFile } from "../../features/workspace/model/layout";
import { surfacePanes } from "../../features/workspace/model/layout";
import { withSurfacePanes } from "../../features/workspace/model/layout";
import { nudgeOpenEditors } from "../data/fsNudges";
import { trackSessionEdits } from "../data/fsNudges";
import { nudgeWorkspace } from "../data/fsNudges";
import { planTitle } from "../../features/sessions/model/plan";
import { HARNESS_LABEL } from "../../features/sessions/model/session";
import { canReplaceSessionTitle } from "../../features/sessions/model/session";
import { removeSessionDraft } from "../../features/sessions/model/session";
import { sessionDraftBlock } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import { titleFromPrompt } from "../../features/sessions/model/session";
import type { Attachment } from "../../features/sessions/model/session";
import { discardDraftSessionRecord } from "../../features/sessions/data/sessionStore";
import { shouldPersistSession } from "../../features/sessions/data/sessionStore";
import { remoteSessionActions } from "../../features/connections/model/remoteSessionActions";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";

export function useWorkspaceFileActions(state: WorkspaceProjectActionsState) {
  const {
    activateTab,
    activeSessionIdRef,
    activeTabId,
    activeTabIdRef,
    applyProjectLocationChange,
    closeMonoView,
    dismissNoticesForContinuedSession,
    editedResends,
    enqueueHarnessEvent,
    flushHarnessEvents,
    gitCwdRef,
    insertBesideActive,
    invalidateLoadedSession,
    lastPersisted,
    lastPersistedUserBlock,
    pendingPersist,
    persistSession,
    projectLocationSyncs,
    removingSessionIds,
    removingWorktreePaths,
    requestEditorNavigation,
    sessionsRef,
    setActiveTabId,
    setComposerFocused,
    setDirtyFiles,
    setFileErrorCounts,
    setHistory,
    setProjectTerminalFocused,
    setSessions,
    setStoredLinkedSessions,
    setTabs,
    sidebarCwdRef,
    stopSettlingRef,
    submitAfterProjectSyncRef,
    switchingWorktrees,
    tabsRef,
    turnGen,
    workspaceNavigation,
    workspacePins,
  } = state;

  const onOpenFile = useFileOpenAction({
    gitCwdRef,
    sidebarCwdRef,
    tabsRef,
    activeTabIdRef,
    sessionsRef,
    insertBesideActive,
    activateTab,
    closeMonoView,
    requestEditorNavigation,
    setTabs,
    setActiveTabId,
    setProjectTerminalFocused,
    setComposerFocused,
  });

  const onOpenPlan = useCallback(
    (sessionId: string, blockId: string) => {
      const tab = tabsRef.current.find((entry) => entry.id === activeTabId);
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (!tab || !session || !block) return;
      const file = {
        ...newPlanTab(
          session.id,
          block.id,
          planTitle(block.text),
          sessionWorkCwd(session),
        ),
        ...(session.worktreeCwd ? { projectCwd: session.cwd } : {}),
      };
      setTabs((prev) =>
        prev.map((entry) =>
          entry.id === tab.id ? openEditorTab(entry, file) : entry,
        ),
      );
      setComposerFocused(false);
    },
    [activeTabId],
  );

  /** Open the session's commands beside the conversation, or close them. */
  const onPinFile = useCallback((fileId: string) => {
    setTabs((prev) => {
      const next = prev.map((tab) => pinEditorFile(tab, fileId));
      return next.some((tab, index) => tab !== prev[index]) ? next : prev;
    });
  }, []);

  const onFileDirtyChange = useCallback(
    (fileId: string, dirty: boolean) => {
      // An edited preview must not be replaced by the next click.
      if (dirty) onPinFile(fileId);
      setDirtyFiles((prev) => {
        if (prev.has(fileId) === dirty) return prev;
        const next = new Set(prev);
        if (dirty) next.add(fileId);
        else next.delete(fileId);
        return next;
      });
    },
    [onPinFile],
  );

  /** The editor reports 0 as it unmounts, so closed tabs drop out on their own. */
  const onFileErrorCountChange = useCallback(
    (fileId: string, count: number) => {
      setFileErrorCounts((prev) => {
        if ((prev.get(fileId) ?? 0) === count) return prev;
        const next = new Map(prev);
        if (count > 0) next.set(fileId, count);
        else next.delete(fileId);
        return next;
      });
    },
    [],
  );

  const onSelectFileSurface = useCallback((paneId: string, fileId: string) => {
    closeMonoView();
    setTabs((prev) =>
      prev.map((tab) => {
        const found = findSurfacePane(tab, paneId);
        if (!found) return tab;
        return withSurfacePanes(
          { ...tab, focusedId: paneId },
          found.kind,
          surfacePanes(tab, found.kind).map((pane) =>
            pane.id === paneId ? { ...pane, activeFileId: fileId } : pane,
          ),
        );
      }),
    );
    setComposerFocused(false);
  }, []);

  const { onModelChange, onModelSettingsChange, onRuntimeModeChange } =
    useSessionChoiceHandlers({
      sessions: { ref: sessionsRef, set: setSessions },
      persistSession,
      enqueueHarnessEvent,
    });

  const onSaveDraft = useCallback(
    (
      sessionId: string,
      text: string,
      attachments: Attachment[] = [],
      appRequestId?: string,
    ) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (current && remoteProjectFor(current.cwd))
        return !!remoteSessionActions(sessionId)?.saveDraft(text, attachments);
      if (
        !current ||
        current.busy ||
        sessionDraftBlock(current) ||
        current.inboxAsk ||
        current.worktreeRemoved ||
        (!text.trim() && attachments.length === 0)
      ) {
        return false;
      }
      const placeholderTitle = canReplaceSessionTitle(
        current.title,
        current.harness,
        HARNESS_LABEL[current.harness],
      );
      const title = placeholderTitle
        ? titleFromPrompt(text, current.harness, attachments)
        : current.title;
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && !sessionDraftBlock(session)
            ? {
                ...session,
                title,
                blocks: [
                  ...session.blocks,
                  {
                    id: crypto.randomUUID(),
                    role: "user",
                    text,
                    ...(attachments.length > 0 ? { attachments } : {}),
                    draft: true,
                    ...(appRequestId ? { appRequestId } : {}),
                  },
                ],
              }
            : session,
        ),
      );
      return true;
    },
    [],
  );

  const onRemoveDraft = useCallback(
    (sessionId: string, draftBlockId: string) => {
      const current = sessionsRef.current.find(
        (session) => session.id === sessionId,
      );
      if (!current) return false;
      const withoutDraft = removeSessionDraft(current, draftBlockId);
      if (!withoutDraft) return false;

      if (!shouldPersistSession(withoutDraft)) {
        pendingPersist.current.delete(sessionId);
        lastPersisted.current.delete(sessionId);
        lastPersistedUserBlock.current.delete(sessionId);
        invalidateLoadedSession(sessionId);
        setHistory((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        setStoredLinkedSessions((history) =>
          history.filter((session) => session.id !== sessionId),
        );
        void discardDraftSessionRecord(sessionId).catch(() => undefined);
      }

      setSessions((sessions) =>
        sessions.map((session) =>
          session.id === sessionId
            ? (removeSessionDraft(session, draftBlockId) ?? session)
            : session,
        ),
      );
      return true;
    },
    [invalidateLoadedSession],
  );

  const { submitSession } = useSessionSubmit({
    state: { sessionsRef, setSessions },
    refs: {
      activeSessionIdRef,
      removingSessionIds,
      removingWorktreePaths,
      switchingWorktrees,
      stopSettlingRef,
      turnGen,
      projectLocationSyncs,
    },
    flows: {
      applyProjectLocationChange,
      dismissNoticesForContinuedSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      submitAfterProjectSyncRef,
    },
    editing: { editedResends },
    workspace: { workspaceNavigation, workspacePins },
    helpers: { trackSessionEdits, nudgeWorkspace, nudgeOpenEditors },
  });
  submitAfterProjectSyncRef.current = submitSession;
  // Interactive callers use the immediate result to clear their composer. The
  // queued-launch receiver uses submitSession to await the actual acceptance.
  const onSubmit = useCallback(
    (...args: Parameters<Submit>): boolean => {
      // Reject before async preparation can make the composer clear its draft.
      if (workspaceNavigation.isSwitching(args[0])) return false;
      const result = submitSession(...args);
      if (typeof result === "boolean") return result;
      // Deferred errors have already been displayed by submitAfterProjectSync.
      // A false/rejected acceptance must put the prompt and attachments back.
      void result
        .then((accepted) => {
          if (!accepted) args[3]?.onDeferredRejected?.();
        })
        .catch(() => args[3]?.onDeferredRejected?.());
      return true;
    },
    [submitSession],
  );

  return {
    ...state,
    onOpenFile,
    onOpenPlan,
    onPinFile,
    onFileDirtyChange,
    onFileErrorCountChange,
    onSelectFileSurface,
    onModelChange,
    onModelSettingsChange,
    onRuntimeModeChange,
    onSaveDraft,
    onRemoveDraft,
    submitSession,
    onSubmit,
  };
}


export type WorkspaceFileActionsState = ReturnType<typeof useWorkspaceFileActions>;
