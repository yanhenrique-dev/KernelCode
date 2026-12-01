import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import { isMonoSession } from "../../features/monos/model/mono";
import { resumeMonoUsageLimit } from "../../features/monos/model/monoUsageLimit";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import type { Session } from "../../features/sessions/model/session";
import {
  USAGE_LIMIT_RESUME_GRACE_MS,
  usageLimitResumeDue,
} from "../../features/sessions/model/usageLimit";
import { logError } from "../../shared/lib/log";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";

export type UsageLimitRecoveryDeps = {
  sessions: Session[];
  sessionsRef: MutableRefObject<Session[]>;
  setSessions: Dispatch<SetStateAction<Session[]>>;
  onSubmit: (sessionId: string, text: string) => SubmissionAcceptance;
};

/**
 * Resumes sessions stopped at a provider usage limit, either when the user
 * asks for it or once the reported reset time (plus a grace window) passes.
 */
export function useUsageLimitRecovery({
  sessions,
  sessionsRef,
  setSessions,
  onSubmit,
}: UsageLimitRecoveryDeps) {
  const usageResumingRef = useRef(new Set<string>());

  const onUsageLimitDismiss = useCallback(
    (sessionId: string) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && session.usageLimit
            ? { ...session, usageLimit: undefined }
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onUsageLimitResumeAtReset = useCallback(
    (sessionId: string, enabled: boolean) => {
      setSessions((prev) =>
        prev.map((session) =>
          session.id === sessionId && session.usageLimit
            ? {
                ...session,
                usageLimit: { ...session.usageLimit, resumeAtReset: enabled },
              }
            : session,
        ),
      );
    },
    [setSessions],
  );

  const onUsageLimitResume = useCallback(
    async (sessionId: string) => {
      const session = sessionsRef.current.find(
        (entry) => entry.id === sessionId,
      );
      if (!session?.usageLimit || session.busy) return;
      if (isMonoSession(sessionId)) {
        setSessions((prev) =>
          prev.map((entry) =>
            entry.id === sessionId ? resumeMonoUsageLimit(entry) : entry,
          ),
        );
        return;
      }
      try {
        // A rejected turn keeps the card (and its retry button) in place; an
        // accepted one already drops the limit in the optimistic turn.
        if (await onSubmit(sessionId, continuePrompt())) {
          onUsageLimitDismiss(sessionId);
        }
      } catch (error) {
        logError("Could not resume the usage-limited session:", error);
      }
    },
    [onSubmit, onUsageLimitDismiss, sessionsRef, setSessions],
  );

  const [usageLimitTick, setUsageLimitTick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const resuming = usageResumingRef.current;
    const timers: number[] = [];
    const scheduled = new Set<string>();
    let nextCheck = Number.POSITIVE_INFINITY;
    for (const session of sessions) {
      const limit = session.usageLimit;
      if (!limit?.resumeAtReset || limit.resetsAt == null) continue;
      if (!usageLimitResumeDue(session, now)) {
        nextCheck = Math.min(
          nextCheck,
          limit.resetsAt + USAGE_LIMIT_RESUME_GRACE_MS - now,
        );
        continue;
      }
      if (resuming.has(session.id)) continue;
      resuming.add(session.id);
      scheduled.add(session.id);
      timers.push(
        window.setTimeout(() => {
          resuming.delete(session.id);
          const latest = sessionsRef.current.find(
            (entry) => entry.id === session.id,
          );
          if (latest && usageLimitResumeDue(latest, Date.now())) {
            void onUsageLimitResume(session.id);
          }
        }, 0),
      );
    }
    if (Number.isFinite(nextCheck)) {
      // Re-check every minute at most: timers drift while the machine sleeps.
      timers.push(
        window.setTimeout(
          () => setUsageLimitTick((tick) => tick + 1),
          Math.max(1_000, Math.min(nextCheck, 60_000)),
        ),
      );
    }
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      for (const id of scheduled) resuming.delete(id);
    };
  }, [onUsageLimitResume, sessions, sessionsRef, usageLimitTick]);

  return {
    onUsageLimitDismiss,
    onUsageLimitResumeAtReset,
    onUsageLimitResume,
  };
}
