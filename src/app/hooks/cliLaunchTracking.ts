import { flushSync } from "react-dom";
import {
  dismissQueuedMonoSessionCompletion,
  monoSessionCompletionResult,
} from "../../features/monos/model/monoSessionCompletion";
import { isMonoSession } from "../../features/monos/model/mono";
import {
  isHabitRun,
  noteHabitRunLaunch,
} from "../../features/monos/model/monoHabits";
import { recordMonoSpawnedSession } from "../../features/monos/model/monoSpawnedSessions";
import type {
  MonoSpawnedSession,
  Session,
} from "../../features/sessions/model/session";
import type { ControlOutcome } from "../../features/orchestration/model/orchestration";
import type { CliLaunchPorts, CliLaunchTracking } from "./cliLaunchPorts";

/**
 * Per-request bookkeeping for the sessions a CLI turn starts: where they are
 * recorded (the Mono, a habit run's report, or nowhere) and which completion
 * batches wait for them. The request's source and turn are frozen here.
 */
export function createCliLaunchTracking(options: {
  source: Session;
  sessionPort: CliLaunchPorts["sessions"];
  completionBatches: CliLaunchPorts["mono"]["completionBatches"];
  turn: number;
  turnId: string | undefined;
}): CliLaunchTracking {
  const { source, sessionPort, completionBatches, turn, turnId } = options;

  const rememberSession = (entry: MonoSpawnedSession) => {
    // A habit run is thrown away when it ends; its launches go on the report
    // it posts to the Mono's chat instead.
    if (isHabitRun(source.id)) {
      noteHabitRunLaunch(source.id, entry);
      return;
    }
    if (!turnId) return;
    const next = sessionPort.ref.current.map((session) =>
      session.id === source.id
        ? recordMonoSpawnedSession(session, turnId, entry)
        : session,
    );
    if (
      next.every((session, index) => session === sessionPort.ref.current[index])
    )
      return;
    sessionPort.ref.current = next;
    sessionPort.set(next);
  };

  const monitorCompletion = (
    monoId: string,
    sessionId: string,
    requestId: string,
    project: string,
    prompt: string,
  ) => {
    const settle = completionBatches.current!.watch(
      { monoId, turn },
      requestId,
      sessionId,
      { awaitAcceptance: true },
    );
    return Object.assign(
      (outcome: ControlOutcome) =>
        settle(
          monoSessionCompletionResult({
            requestId,
            sessionId,
            project,
            prompt,
            outcome,
            session: sessionPort.ref.current.find(
              (session) => session.id === sessionId,
            ),
          }),
        ),
      { accept: settle.accept, discard: settle.discard },
    );
  };

  const dismissCompletion = (sessionId: string) => {
    if (!isMonoSession(source.id)) return;
    completionBatches.current!.dismissSession(source.id, sessionId);
    flushSync(() =>
      sessionPort.set((previous) =>
        previous.map((session) =>
          session.id === source.id
            ? dismissQueuedMonoSessionCompletion(session, sessionId)
            : session,
        ),
      ),
    );
  };

  return { rememberSession, monitorCompletion, dismissCompletion };
}
