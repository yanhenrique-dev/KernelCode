import type { WorkspaceFileActionsState } from "./useWorkspaceFileActions";

import { submitWithSettlement } from "../model/managedSubmission";
import { useEffect } from "react";
import { useRef } from "react";
import { discardHarnessSession } from "../../integrations/harness";
import { forgetHarnessSession } from "../../integrations/harness";
import { sessionChildHarnesses } from "../../features/sessions/model/handoff";
import { TASK_CONTINUE_EVENT } from "../../features/sessions/model/taskList";
import { TASK_DISMISS_EVENT } from "../../features/sessions/model/taskList";
import type { Block } from "../../features/sessions/model/session";
import type { Session } from "../../features/sessions/model/session";
import { deleteSession } from "../../features/sessions/data/sessionStore";
import { announceSessionFinished } from "../../features/notifications/data/notifications";
import { useMonoHabits } from "../hooks/useMonoHabits";
import { dropRelays } from "../../features/monos/model/monoHabits";
import { relayApproval } from "../../features/monos/model/monoHabits";

export function useWorkspaceMonoSubmit(state: WorkspaceFileActionsState) {
  const {
    activeSessionIdRef,
    ensureOpenSession,
    monoReplies,
    onSubmit,
    persistSession,
    sessionsRef,
    setSessions,
    stopSessionForRemoval,
    submitSession,
    t,
  } = state;

  useEffect(() => {
    const onContinue = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      const session = sessionsRef.current.find(
        (entry) =>
          !entry.busy &&
          entry.blocks.some(
            (block) => block.id === blockId && block.role === "tasks",
          ),
      );
      if (!session) return;
      onSubmit(session.id, t("tasks.continue_message"), []);
    };
    window.addEventListener(TASK_CONTINUE_EVENT, onContinue);
    return () => window.removeEventListener(TASK_CONTINUE_EVENT, onContinue);
  }, [onSubmit, t]);

  // A settled task card can be dismissed when the model left it behind. The
  // block is only the user's view of the harness todo list, so dropping it
  // never changes the runtime's own state.
  useEffect(() => {
    const onDismiss = (event: Event) => {
      const blockId = (event as CustomEvent<{ blockId?: string }>).detail
        ?.blockId;
      if (!blockId) return;
      const session = sessionsRef.current.find((entry) =>
        entry.blocks.some(
          (block) => block.id === blockId && block.role === "tasks",
        ),
      );
      if (!session) return;
      const next = sessionsRef.current.map((entry) =>
        entry.id === session.id
          ? {
              ...entry,
              blocks: entry.blocks.filter((block) => block.id !== blockId),
            }
          : entry,
      );
      sessionsRef.current = next;
      setSessions(next);
    };
    window.addEventListener(TASK_DISMISS_EVENT, onDismiss);
    return () => window.removeEventListener(TASK_DISMISS_EVENT, onDismiss);
  }, [setSessions]);

  // onApproval is created once; it reaches the current helper through this.
  const decideMonoBlockRef = useRef<
    (
      monoId: string,
      blockId: string,
      decided: "allow" | "always" | "deny" | "cancelled",
    ) => void
  >(() => {});
  /** Adds a block to a Mono's chat outside any turn, once no reply is streaming. */
  const appendToMono = (
    monoId: string,
    block: Block,
    then?: (mono: Session) => void,
    attempt = 0,
  ) => {
    const mono = sessionsRef.current.find((session) => session.id === monoId);
    if (!mono) return;
    if (mono.busy && attempt < 120) {
      window.setTimeout(
        () => appendToMono(monoId, block, then, attempt + 1),
        5_000,
      );
      return;
    }
    const next: Session = { ...mono, blocks: [...mono.blocks, block] };
    sessionsRef.current = sessionsRef.current.map((session) =>
      session.id === monoId ? next : session,
    );
    setSessions(sessionsRef.current);
    persistSession(next);
    then?.(next);
  };
  const decideMonoBlock = (
    monoId: string,
    blockId: string,
    decided: "allow" | "always" | "deny" | "cancelled",
  ) => {
    const decide = (session: Session) =>
      session.id === monoId
        ? {
            ...session,
            blocks: session.blocks.map((block) =>
              block.id === blockId && block.approval
                ? { ...block, approval: { ...block.approval, decided } }
                : block,
            ),
          }
        : session;
    sessionsRef.current = sessionsRef.current.map(decide);
    setSessions(sessionsRef.current);
    persistSession(
      sessionsRef.current.find((session) => session.id === monoId),
    );
  };
  decideMonoBlockRef.current = decideMonoBlock;

  useMonoHabits({
    sessions: () => sessionsRef.current,
    open: async (id) => (await ensureOpenSession(id)) ?? undefined,
    add: (session) => {
      sessionsRef.current = [...sessionsRef.current, session];
      setSessions(sessionsRef.current);
    },
    run: (id, prompt) =>
      new Promise((resolve) => {
        void submitWithSettlement({
          submit: (onSettled) => submitSession(id, prompt, [], { onSettled }),
          onSettled: resolve,
          rejectionMessage: t("app.gate.run.start_failed"),
        });
      }),
    remove: async (id) => {
      const open = await stopSessionForRemoval(id);
      if (open) {
        if (open.ephemeral) await discardHarnessSession(open.harness, id);
        await Promise.all(
          sessionChildHarnesses(open).map((harness) =>
            forgetHarnessSession(harness, id),
          ),
        );
      }
      await deleteSession(id, []);
      sessionsRef.current = sessionsRef.current.filter(
        (session) => session.id !== id,
      );
      setSessions(sessionsRef.current);
    },
    post: (monoId, habit, text, name, artifacts, launches) =>
      appendToMono(
        monoId,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text,
          monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
          ...(artifacts?.length ? { artifactCards: artifacts } : {}),
          ...(launches?.length ? { monoSpawnedSessions: launches } : {}),
        },
        (posted) => {
          monoReplies.noteReply(monoId);
          void announceSessionFinished(
            { ...posted, title: name },
            monoId === activeSessionIdRef.current,
          );
        },
      ),
    // The chat shows it like any approval, and the usual approval banner
    // fires for the Mono; the answer is routed back in onApproval.
    askApproval: (monoId, habit, runId, block) => {
      const blockId = crypto.randomUUID();
      const requestId = relayApproval({
        monoId,
        runId,
        requestId: block.approval!.requestId,
        blockId,
      });
      appendToMono(monoId, {
        id: blockId,
        role: "approval",
        text: block.text,
        ...(block.tool ? { tool: block.tool } : {}),
        approval: { requestId },
        monoHabit: { id: habit.id, name: habit.name, at: Date.now() },
      });
    },
    endApprovals: (runId) => {
      for (const relay of dropRelays(runId))
        decideMonoBlock(relay.monoId, relay.blockId, "cancelled");
    },
  });

  return {
    ...state,
    decideMonoBlockRef,
  };
}


export type WorkspaceMonoSubmitState = ReturnType<typeof useWorkspaceMonoSubmit>;
