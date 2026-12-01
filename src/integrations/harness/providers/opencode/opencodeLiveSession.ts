import type { RuntimeMode } from "../../../../features/sessions/model/session";
import type { HarnessSessionInput } from "../../core/types";
import {
  killChild,
  resolveOpenCodeBinary,
  unwatchChild,
} from "../../core/child";
import { logDebug } from "../../../../shared/lib/log";
import { OpenCodeClient } from "./opencodeClient";
import {
  buildOpenCodePermissionRules,
  isOpenCodeNotFound,
  sameDirectory,
} from "./opencodeProtocol";
import { resolveOpenCodeV2Service } from "./opencodeService";
import { OpenCodeV2InboxTracker } from "./opencodeV2Events";
import {
  finishActiveTurn,
  liveByThread,
  resumeByThread,
  stopTurnWatchdog,
  type Live,
  type Resume,
} from "./opencodeLive";
import {
  assertOpenCodeVersion,
  isEmptySessionFork,
  isHttpNotFound,
  repairUnsupportedFileTurn,
} from "./opencodeErrors";
import { isDescendantSession } from "./opencodeRouting";
import { handleEvent } from "./opencodeEvents";
import { stopOpenCodeSession } from "./opencodeLifecycle";

export async function ensureLive(input: HarnessSessionInput): Promise<Live> {
  const existing = liveByThread.get(input.sessionId);
  if (existing && existing.cwd === input.cwd) {
    existing.onEvent = input.onEvent;
    if (existing.runtimeMode !== input.runtimeMode) {
      await existing.client.updateSession(existing.openCodeSessionId, {
        permission: buildOpenCodePermissionRules(input.runtimeMode),
      });
    }
    existing.runtimeMode = input.runtimeMode;
    return existing;
  }
  if (existing) {
    resumeByThread.delete(input.sessionId);
    await stopOpenCodeSession(input.sessionId);
  }

  const resume = resumeByThread.get(input.sessionId);
  const canResume = resume != null && resume.cwd === input.cwd;
  if (resume && resume.cwd !== input.cwd) {
    resumeByThread.delete(input.sessionId);
  }

  const { path } = await resolveOpenCodeBinary();
  await assertOpenCodeVersion(path, input.cwd);

  const liveRef: { current: Live | null } = { current: null };
  const service = await resolveOpenCodeV2Service(path, input.cwd);
  const serverUrl = service?.url ?? "";

  try {
    const client = new OpenCodeClient(serverUrl, input.cwd);
    const openCodeSession = await resolveSession(client, {
      resume: canResume ? resume : undefined,
      runtimeMode: input.runtimeMode,
      cwd: input.cwd,
    });
    if (canResume) {
      await repairUnsupportedFileTurn(client, openCodeSession.id).catch(
        (error: unknown) =>
          logDebug("opencode attachment recovery", error),
      );
    }

    const live: Live = {
      threadId: input.sessionId,
      client,
      openCodeSessionId: openCodeSession.id,
      cwd: input.cwd,
      runtimeMode: input.runtimeMode,
      planning: input.intent === "plan",
      onEvent: input.onEvent,
      approvals: new Map(),
      questions: new Map(),
      visibleQuestionId: null,
      nextApprovalUiId: 1,
      sessionParentById: new Map(),
      subagentSessions: new Map(),
      subagentModels: new Map(),
      pendingSubagent: new Map(),
      runningShells: new Map(),
      lastEventAt: Date.now(),
      partById: new Map(),
      messageInfoById: new Map(),
      emittedTextByPartId: new Map(),
      messageRoleById: new Map(),
      turnMetricsByMessageId: new Map(),
      contextEpoch: 0,
      cancelled: false,
      muteUpdates: false,
      turns: Promise.resolve(),
      turnDone: null,
      turnFailed: null,
      turnEndPending: false,
      activeTurn: false,
      inbox: new OpenCodeV2InboxTracker(),
      awaitedInbox: null,
    };
    liveRef.current = live;
    liveByThread.set(input.sessionId, live);
    resumeByThread.set(input.sessionId, {
      sessionId: openCodeSession.id,
      cwd: input.cwd,
    });

    await client.subscribeEvents(
      input.sessionId,
      (event) => {
        if (live.muteUpdates) return;
        const turn = live.turnDone;
        void handleEvent(live, event).catch((error: unknown) => {
          if (live.muteUpdates || live.turnDone !== turn) return;
          // Failed ancestry lookups or replies must end the turn visibly;
          // otherwise a child can remain blocked on an unanswered request.
          live.onEvent({
            type: "session.error",
            message: `Could not route OpenCode event: ${error instanceof Error ? error.message : String(error)}`,
          });
          finishActiveTurn(live);
        });
      },
      (context) => {
        if (live.muteUpdates || live.cancelled) return;
        const message =
          context?.error?.trim() || "OpenCode event stream ended unexpectedly.";
        if (context?.dropped) {
          live.onEvent({
            type: "status",
            text: `OpenCode event stream dropped ${context.dropped} frame(s) before reconnecting.`,
          });
        }
        // The queued prompt only reports through the SSE stream. Reusing a
        // Live after this point accepts the next prompt but can never observe
        // it, which looks like a dead thread.
        liveByThread.delete(input.sessionId);
        const failed = live.turnFailed;
        stopTurnWatchdog(live);
        if (live.inboxGraceTimer !== undefined) {
          clearTimeout(live.inboxGraceTimer);
          live.inboxGraceTimer = undefined;
        }
        live.turnDone = null;
        live.turnFailed = null;
        live.muteUpdates = true;
        for (const pending of live.approvals.values()) pending.resolve("deny");
        live.approvals.clear();
        for (const pending of live.questions.values())
          pending.resolve({ kind: "skipped" });
        live.questions.clear();
        unwatchChild(input.sessionId);
        void killChild(input.sessionId)
          .catch(() => undefined)
          .then(() => {
            if (failed) {
              failed(new Error(message));
            } else {
              live.onEvent({ type: "session.error", message });
            }
          });
      },
      // A reconnect rebuilds the missed tail of the turn: pending prompts,
      // transcript parts and the terminal event that ended the execution
      // while no stream was attached.
      {
        sessionID: openCodeSession.id,
        turnPending: () =>
          Boolean(
            live.awaitedInbox &&
              (live.awaitedInbox.id || live.awaitedInbox.uncorrelated),
          ),
        awaitedInboxID: () => live.awaitedInbox?.id,
        ownsSession: (sessionID) => isDescendantSession(live, sessionID),
      },
    );

    live.onEvent({
      type: "session.providerBound",
      providerSessionId: openCodeSession.id,
    });
    live.onEvent({ type: "session.started" });
    return live;
  } catch (error) {
    await stopOpenCodeSession(input.sessionId);
    throw error;
  }
}

async function resolveSession(
  client: OpenCodeClient,
  input: {
    resume?: Resume;
    runtimeMode: RuntimeMode;
    cwd: string;
  },
) {
  const permission = buildOpenCodePermissionRules(input.runtimeMode);
  if (input.resume) {
    try {
      const adopted = await client.getSession(input.resume.sessionId);
      if (!adopted.directory || sameDirectory(adopted.directory, input.cwd)) {
        await client.updateSession(adopted.id, { permission });
        return adopted;
      }
      const forked = await client.forkSession(adopted.id, input.cwd);
      await client.updateSession(forked.id, { permission });
      return forked;
    } catch (error) {
      if (
        !isOpenCodeNotFound(error) &&
        !isHttpNotFound(error) &&
        !isEmptySessionFork(error)
      )
        throw error;
    }
  }
  return client.createSession({ permission });
}
