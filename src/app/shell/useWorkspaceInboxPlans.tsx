import type { WorkspaceAutomationRecoveryState } from "./useWorkspaceAutomationRecovery";

import { useBtwThreadCore } from "../hooks/useBtwThreadCore";
import { useSessionQueue } from "../hooks/useSessionQueue";
import { useUsageLimitRecovery } from "../hooks/useUsageLimitRecovery";
import { useCallback } from "react";
import { leafIds } from "../../features/workspace/model/layout";
import { newTab } from "../../features/workspace/model/layout";
import { splitPane } from "../../features/workspace/model/layout";
import { mergeModelSettings } from "../../features/sessions/model/models";
import { resolveModel } from "../../features/sessions/model/models";
import { saveLastModelSettings } from "../../features/sessions/model/models";
import { latestPlanBlockId } from "../../features/sessions/model/plan";
import { formatSessionTitle } from "../../features/sessions/model/session";
import { newSession } from "../../features/sessions/model/session";
import { sessionWorkCwd } from "../../features/sessions/model/session";
import type { Block } from "../../features/sessions/model/session";
import type { ModelTarget } from "../../features/sessions/model/session";
import type { PlanBuildTarget } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import { claimInboxAutomationRuns } from "../../features/automations/data/automationEvents";
import { SECOND_OPINION_TITLE } from "../../features/sessions/model/secondOpinion";
import { buildSecondOpinionRequest } from "../../features/sessions/model/secondOpinion";
import { harnessForTurn } from "../../features/sessions/model/secondOpinion";
import { buildRemotePlan } from "../../features/connections/model/remoteSessionActions";
import { remoteProjectFor } from "../../features/connections/model/remoteProjects";

export function useWorkspaceInboxPlans(state: WorkspaceAutomationRecoveryState) {
  const {
    activeTabIdRef,
    appendTab,
    btwRequestsRef,
    enqueueHarnessEvent,
    ensureAutomationRecovery,
    flushHarnessEvents,
    launchAutomation,
    onSubmit,
    persistSession,
    sessions,
    sessionsRef,
    setActiveTabId,
    setComposerFocused,
    setProjectTerminalFocused,
    setSessions,
    setTabs,
    submitSession,
    t,
    tabsRef,
  } = state;

  const onInboxAppeared = useCallback(
    (items: Parameters<typeof claimInboxAutomationRuns>[0]) => {
      void ensureAutomationRecovery()
        .then(() => claimInboxAutomationRuns(items))
        .then((due) => {
          for (const item of due) {
            void launchAutomation(
              item.automation,
              item.run,
              false,
              item.prompt,
              item.linkedWorkItem,
            ).catch(() => undefined);
          }
        })
        .catch(() => undefined);
    },
    [ensureAutomationRecovery, launchAutomation],
  );

  const onUpdatePlan = useCallback(
    (sessionId: string, blockId: string, text: string) => {
      setSessions((prev) =>
        prev.map((session) => {
          if (remoteProjectFor(session.cwd)) return session;
          if (session.id !== sessionId || session.busy) return session;
          return {
            ...session,
            blocks: session.blocks.map((block) => {
              if (
                block.id !== blockId ||
                block.role !== "plan" ||
                block.plan?.status === "streaming" ||
                block.plan?.status === "building" ||
                block.plan?.status === "built"
              ) {
                return block;
              }
              const originalText = block.plan?.originalText ?? block.text;
              return {
                ...block,
                text,
                plan: {
                  ...(block.plan ?? { status: "ready" as const }),
                  status: "ready" as const,
                  originalText,
                  edited: text !== originalText,
                },
              };
            }),
          };
        }),
      );
    },
    [],
  );

  const onBuildPlan = useCallback(
    (sessionId: string, blockId: string, target?: PlanBuildTarget) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (session && remoteProjectFor(session.cwd)) {
        buildRemotePlan(sessionId, blockId, target);
        return;
      }
      const block = session?.blocks.find((entry) => entry.id === blockId);
      if (
        !session ||
        session.busy ||
        block?.role !== "plan" ||
        !!block.orchestration ||
        // A revision replaced this plan: the card is muted, and the pane's
        // Build button must not resurrect it either.
        latestPlanBlockId(session.blocks) !== blockId ||
        !block.text.trim() ||
        block.plan?.status === "streaming" ||
        block.plan?.status === "building" ||
        block.plan?.status === "built"
      ) {
        return;
      }
      if (target && session.modelSettings) {
        saveLastModelSettings(session.modelSettings, "fill");
      }
      onSubmit(sessionId, t("session.auto_message.build_plan"), [], {
        intent: "build",
        planBlockId: blockId,
        buildTarget: target,
      });
    },
    [onSubmit],
  );

  const {
    onDeleteQueuedMessage,
    onQueuedMessageEditingChange,
    onEditQueuedMessage,
    onSteerQueuedMessage,
    onResumeQueue,
  } = useSessionQueue({
    state: { sessions, sessionsRef, setSessions },
    flows: {
      submitSession,
      submit: onSubmit,
      enqueueHarnessEvent,
      flushHarnessEvents,
    },
  });

  const { onUsageLimitDismiss, onUsageLimitResumeAtReset, onUsageLimitResume } =
    useUsageLimitRecovery({
      sessions,
      sessionsRef,
      setSessions,
      onSubmit: submitSession,
    });

  const openSessionBeside = useCallback(
    (
      sourceId: string,
      session: Session,
      cwd: string,
      focusComposer = false,
    ) => {
      const nextSessions = [...sessionsRef.current, session];
      sessionsRef.current = nextSessions;
      setSessions(nextSessions);

      const tab = tabsRef.current.find((entry) =>
        leafIds(entry.layout).includes(sourceId),
      );
      if (tab) {
        const nextTabs = tabsRef.current.map((entry) =>
          entry.id === tab.id
            ? {
                ...entry,
                layout: splitPane(entry.layout, sourceId, "right", session.id),
                focusedId: session.id,
                diffFocused: false,
              }
            : entry,
        );
        tabsRef.current = nextTabs;
        setTabs(nextTabs);
        if (tab.id !== activeTabIdRef.current) setActiveTabId(tab.id);
      } else {
        const nextTab = newTab(session.id);
        appendTab(nextTab, cwd);
        setActiveTabId(nextTab.id);
      }

      setProjectTerminalFocused(false);
      setComposerFocused(focusComposer);
    },
    [appendTab],
  );

  const onSecondOpinion = useCallback(
    (sourceId: string, target: ModelTarget, turn: Block[]) => {
      const source = sessionsRef.current.find(
        (session) => session.id === sourceId,
      );
      if (!source || source.worktreeRemoved) return;
      const { harness, model, modelSettings } = target;
      const cwd = sessionWorkCwd(source);
      const from = harnessForTurn(source.blocks, turn, source.harness);
      const request = buildSecondOpinionRequest({
        from,
        to: harness,
        turn,
        cwd,
      });
      const session = {
        ...newSession(harness, source.cwd, model, source.runtimeMode),
        worktreeCwd: source.worktreeCwd,
        branch: source.branch,
        modelSettings: mergeModelSettings(
          resolveModel(harness, model),
          modelSettings,
        ),
        title: formatSessionTitle(harness, SECOND_OPINION_TITLE),
      };
      openSessionBeside(sourceId, session, source.cwd);
      onSubmit(session.id, request.prompt, [], request.options);
    },
    [onSubmit, openSessionBeside],
  );
  const { updateBtwThread, removeBtwThread, runBtwRequest } = useBtwThreadCore({
    sessionsRef,
    setSessions,
    persistSession,
    btwRequestsRef,
  });

  return {
    ...state,
    onInboxAppeared,
    onUpdatePlan,
    onBuildPlan,
    onDeleteQueuedMessage,
    onQueuedMessageEditingChange,
    onEditQueuedMessage,
    onSteerQueuedMessage,
    onResumeQueue,
    onUsageLimitDismiss,
    onUsageLimitResumeAtReset,
    onUsageLimitResume,
    openSessionBeside,
    onSecondOpinion,
    updateBtwThread,
    removeBtwThread,
    runBtwRequest,
  };
}


export type WorkspaceInboxPlansState = ReturnType<typeof useWorkspaceInboxPlans>;
