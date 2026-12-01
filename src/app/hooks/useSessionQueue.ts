import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { HarnessEventQueue } from "../model/harnessFlush";
import { trNow } from "../model/localeNow";
import type { Submit } from "../model/submission";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import {
  canDispatchQueuedHead,
  canSteerQueuedHead,
  dequeueQueuedMessage,
  queuedMessageForSubmit,
} from "../../features/sessions/model/messageQueue";
import { monoForSession } from "../../features/monos/model/mono";
import { resumeMonoUsageLimit } from "../../features/monos/model/monoUsageLimit";
import { consumeOperatorCommand } from "../../features/sessions/model/operatorCommand";
import type { Session } from "../../features/sessions/model/session";
import { canSteerHarness } from "../../integrations/harness";

export type SessionQueueDeps = {
  state: {
    /** The rendered list; a new array re-runs the dispatch sweep. */
    sessions: Session[];
    sessionsRef: RefObject<Session[]>;
    setSessions: Dispatch<SetStateAction<Session[]>>;
  };
  flows: {
    /** Awaits the real acceptance; the sweep reads the boolean. */
    submitSession: Submit;
    /** Fire-and-forget submit used by steer and resume. */
    submit: Submit;
    enqueueHarnessEvent: HarnessEventQueue["enqueue"];
    flushHarnessEvents: HarnessEventQueue["flush"];
  };
};

/**
 * Drains each session's queued messages.
 *
 * The sweep dispatches the head of the queue when the session is idle, or
 * steers it into a running turn. A rejection pauses the queue with the reason
 * attached to the message instead of retrying. Handlers for deleting, editing,
 * steering and resuming a stopped queue live next to the sweep so the
 * dispatching set and the re-run counter stay in one owner.
 */
export function useSessionQueue(deps: SessionQueueDeps) {
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const { sessions, sessionsRef, setSessions } = deps.state;

  const queueDispatchingRef = useRef(new Set<string>());
  const [queueDispatchVersion, setQueueDispatchVersion] = useState(0);

  const submitSession = deps.flows.submitSession;
  const submit = deps.flows.submit;
  const { enqueueHarnessEvent, flushHarnessEvents } = deps.flows;

  useEffect(() => {
    const timers: number[] = [];
    const scheduled = new Set<string>();
    for (const session of sessions) {
      const queued = session.queuedMessages ?? [];
      if (queued.length === 0) continue;

      // An admitted message waits for the provider's own user-message event to
      // become a transcript block. If the session settles without it, the
      // provider never confirmed the message: hand it back to the local queue.
      const admitted = queued[0]?.admitted ? queued[0] : undefined;
      if (admitted && !session.busy) {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === session.id
              ? {
                  ...entry,
                  queueStatus: "paused",
                  queuedMessages: entry.queuedMessages?.map((message) =>
                    message.id === admitted.id
                      ? {
                          ...message,
                          admitted: false,
                          admittedId: undefined,
                          error: trNow("queue.not_delivered"),
                        }
                      : message,
                  ),
                }
              : entry,
          ),
        );
        continue;
      }

      if (!session.busy && session.queueStatus === "resuming") {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === session.id
              ? { ...entry, queueStatus: "active" }
              : entry,
          ),
        );
        continue;
      }
      if (
        !(
          canDispatchQueuedHead(session) ||
          (monoForSession(session.id) &&
            canSteerQueuedHead(session) &&
            canSteerHarness(session.harness) &&
            !consumeOperatorCommand(queued[0].text).matched)
        ) ||
        queueDispatchingRef.current.has(session.id)
      ) {
        continue;
      }

      const next = queued[0];
      if (!next) continue;
      queueDispatchingRef.current.add(session.id);
      scheduled.add(session.id);
      timers.push(
        window.setTimeout(async () => {
          scheduled.delete(session.id);
          const latest = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          const head = latest?.queuedMessages?.[0];
          if (
            !latest ||
            !head ||
            head.id !== next.id ||
            !(
              canDispatchQueuedHead(latest) ||
              (monoForSession(latest.id) &&
                canSteerQueuedHead(latest) &&
                canSteerHarness(latest.harness) &&
                !consumeOperatorCommand(head.text).matched)
            )
          ) {
            queueDispatchingRef.current.delete(session.id);
            return;
          }
          const steering = latest.busy;
          if (steering)
            setSessions((prev) =>
              prev.map((entry) =>
                entry.id === session.id
                  ? { ...entry, sendingQueuedMessageId: head.id }
                  : entry,
              ),
            );
          try {
            const accepted = await depsRef.current.flows.submitSession(
              session.id,
              head.text,
              head.attachments,
              {
                queuedMessageId: head.id,
                followUpBehavior: steering ? "steer" : undefined,
                noteCard: head.noteCard,
                handoffCard: head.handoffCard,
                intent: head.intent,
                ...(head.monoSessionCompletion
                  ? {
                      monoSessionCompletion: head.monoSessionCompletion,
                      appRequestId: head.id,
                    }
                  : {}),
              },
            );
            // A preflight rejection must not repeatedly retry or hide the message.
            // Pause for every session, not just Monos: an active but undispatched
            // head would otherwise wait forever with no error and no new sweep.
            if (!accepted) {
              const current = sessionsRef.current.find(
                (entry) => entry.id === session.id,
              );
              if (
                current &&
                (steering
                  ? canSteerQueuedHead(current)
                  : canDispatchQueuedHead(current)) &&
                current.queuedMessages?.[0] === head
              ) {
                setSessions((prev) =>
                  prev.map((entry) =>
                    entry.id === session.id
                      ? {
                          ...entry,
                          queueStatus: "paused",
                          queuedMessages: entry.queuedMessages?.map(
                            (message) =>
                              message.id === head.id
                                ? {
                                    ...message,
                                    error: trNow("app.gate.delivery.unavailable"),
                                  }
                                : message,
                          ),
                        }
                      : entry,
                  ),
                );
              }
            }
            if (accepted || steering)
              setQueueDispatchVersion((value) => value + 1);
          } catch (error) {
            setSessions((prev) =>
              prev.map((entry) =>
                entry.id === session.id
                  ? {
                      ...entry,
                      queueStatus: "paused",
                      queuedMessages: entry.queuedMessages?.map((message) =>
                        message.id === head.id
                          ? {
                              ...message,
                              error:
                                error instanceof Error
                                  ? error.message
                                  : String(error),
                            }
                          : message,
                      ),
                    }
                  : entry,
              ),
            );
          } finally {
            queueDispatchingRef.current.delete(session.id);
            if (steering)
              setSessions((prev) =>
                prev.map((entry) =>
                  entry.id === session.id
                    ? { ...entry, sendingQueuedMessageId: undefined }
                    : entry,
                ),
              );
          }
        }, 0),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      for (const id of scheduled) queueDispatchingRef.current.delete(id);
    };
  }, [submitSession, sessions, queueDispatchVersion]);

  const onDeleteQueuedMessage = useCallback(
    (sessionId: string, messageId: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? dequeueQueuedMessage(session, messageId)
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onQueuedMessageEditingChange = useCallback(
    (sessionId: string, messageId?: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? { ...session, editingQueuedMessageId: messageId }
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onEditQueuedMessage = useCallback(
    (sessionId: string, messageId: string, text: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                queuedMessages: session.queuedMessages?.map((message) =>
                  message.id === messageId
                    ? { ...message, text, error: undefined }
                    : message,
                ),
                editingQueuedMessageId: undefined,
              }
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onSteerQueuedMessage = useCallback(
    (sessionId: string, messageId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      const message = session
        ? queuedMessageForSubmit(session, messageId, "steer")
        : undefined;
      if (!session || !message) return;
      if (message.intent === "orchestrate" && session.busy) {
        enqueueHarnessEvent(sessionId, {
          type: "status",
          text: trNow("app.orchestration_planning_queued"),
        });
        flushHarnessEvents();
        return;
      }
      submit(sessionId, message.text, message.attachments, {
        followUpBehavior: "steer",
        queuedMessageId: message.id,
        noteCard: message.noteCard,
        handoffCard: message.handoffCard,
        intent: message.intent,
      });
    },
    [submit, sessionsRef, enqueueHarnessEvent, flushHarnessEvents],
  );

  const onResumeQueue = useCallback(
    (sessionId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (
        !session ||
        (session.busy && !monoForSession(sessionId)) ||
        session.queueStatus !== "paused" ||
        !session.queuedMessages?.length
      ) {
        return;
      }
      if (monoForSession(sessionId)) {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === sessionId
              ? entry.usageLimit
                ? resumeMonoUsageLimit(entry)
                : {
                    ...entry,
                    queueStatus: "active",
                    queuedMessages: entry.queuedMessages?.map((message) => ({
                      ...message,
                      error: undefined,
                    })),
                  }
              : entry,
          ),
        );
        return;
      }
      setSessions((prev) =>
        prev.map((entry) =>
          entry.id === sessionId
            ? { ...entry, queueStatus: "resuming" }
            : entry,
        ),
      );
      submit(sessionId, continuePrompt(), [], {
        followUpBehavior: "steer",
      });
    },
    [submit, sessionsRef, setSessions],
  );

  return {
    onDeleteQueuedMessage,
    onQueuedMessageEditingChange,
    onEditQueuedMessage,
    onSteerQueuedMessage,
    onResumeQueue,
  };
}
