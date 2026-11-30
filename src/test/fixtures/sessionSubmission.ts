import { act, createElement } from "react";
import type { Root } from "react-dom/client";
import { vi } from "vitest";
import type { SessionSubmitDeps } from "../../app/hooks/useSessionSubmission";
import { useSessionSubmit } from "../../app/hooks/useSessionSubmission";
import type { SubmitOptions } from "../../app/model/submission";
import type { SubmissionAcceptance } from "../../app/model/submissionAcceptance";
import { createEditedResendCoordinator } from "../../features/sessions/model/editLastTurn";
import {
  newSession,
  type Attachment,
  type Block,
  type Session,
} from "../../features/sessions/model/session";
import type { HarnessAdapter } from "../../integrations/harness/core/registry";
import type { HarnessEvent } from "../../integrations/harness/core/types";
import { applyHarnessEvents } from "../../integrations/harness/core/apply";

/** The active session id every fixture starts from. */
export const SESSION_ID = "s1";

/** A session in the default fixture project. */
export function session(overrides: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/project"),
    id: SESSION_ID,
    ...overrides,
  };
}

/** One transcript block; a user turn unless a test says otherwise. */
export function block(overrides: Partial<Block> = {}): Block {
  return {
    id: "b1",
    role: "user",
    text: "hello",
    ...overrides,
  };
}

/** A live harness adapter whose every side effect is a spy. */
export function adapter(overrides: Partial<HarnessAdapter> = {}): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    canSteer: true,
    sendTurn: vi.fn(async () => undefined),
    steerTurn: vi.fn(async () => undefined),
    cancelTurn: vi.fn(async () => undefined),
    respondApproval: vi.fn(),
    stopSession: vi.fn(async () => undefined),
    forgetSession: vi.fn(async () => undefined),
    bindSession: vi.fn(),
    ...overrides,
  };
}

/** A promise plus its resolve/reject controls, for ordering assertions. */
export type Deferred<T = void> = {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
};

export function deferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

/** Let the hook's awaited chains advance without waiting on real time. */
export async function flushPromises(rounds = 16): Promise<void> {
  for (let round = 0; round < rounds; round += 1) await Promise.resolve();
}

/**
 * A `setSessions` double that applies updaters to one ref and records the
 * array after every commit, so tests can assert what the UI saw, in order.
 */
export function captureSets(initial: Session[] = []) {
  const sessionsRef = { current: initial };
  const sets: Session[][] = [];
  const setSessions = vi.fn(
    (update: Session[] | ((current: Session[]) => Session[])) => {
      sessionsRef.current =
        typeof update === "function" ? update(sessionsRef.current) : update;
      sets.push(sessionsRef.current);
    },
  );
  return { sessionsRef, setSessions, sets };
}

/** The full dependency port set `useSessionSubmit` consumes. */
export function makeDeps(initial: Session[] = [session()]) {
  const captured = captureSets(initial);
  const editedResends = createEditedResendCoordinator();
  const workspaceNavigation = {
    isSwitching: vi.fn(() => false),
  };
  const enqueueHarnessEvent = vi.fn();
  const flushHarnessEvents = vi.fn();
  const dismissNoticesForContinuedSession = vi.fn();
  const deps: SessionSubmitDeps = {
    state: { sessionsRef: captured.sessionsRef, setSessions: captured.setSessions },
    refs: {
      activeSessionIdRef: { current: SESSION_ID },
      removingSessionIds: { current: new Set<string>() },
      removingWorktreePaths: { current: new Set<string>() },
      switchingWorktrees: { current: new Map<string, string>() },
      stopSettlingRef: { current: new Map() },
      turnGen: { current: new Map<string, number>() },
      projectLocationSyncs: { current: new Map() },
    },
    flows: {
      applyProjectLocationChange: vi.fn(async () => undefined),
      dismissNoticesForContinuedSession,
      enqueueHarnessEvent,
      flushHarnessEvents,
      submitAfterProjectSyncRef: { current: vi.fn(() => false) },
    },
    editing: { editedResends },
    workspace: {
      workspaceNavigation:
        workspaceNavigation as unknown as SessionSubmitDeps["workspace"]["workspaceNavigation"],
      workspacePins: { current: new Map() },
    },
    helpers: {
      trackSessionEdits: vi.fn(),
      nudgeWorkspace: vi.fn(),
      nudgeOpenEditors: vi.fn(),
    },
  };
  return {
    deps,
    ...captured,
    editedResends,
    workspaceNavigation,
    enqueueHarnessEvent,
    flushHarnessEvents,
    dismissNoticesForContinuedSession,
  };
}

/**
 * Wire the two harness-event ports together the way the app does: enqueue
 * records the event, flush applies queued events to the recorded sessions.
 * Tests that assert the final transcript need this; gate tests do not.
 */
export function connectHarnessEventQueue(mounted: ReturnType<typeof makeDeps>) {
  const queue: Array<{ sessionId: string; event: HarnessEvent }> = [];
  mounted.deps.flows.enqueueHarnessEvent = (sessionId, event) => {
    queue.push({ sessionId, event });
    mounted.enqueueHarnessEvent(sessionId, event);
  };
  mounted.deps.flows.flushHarnessEvents = () => {
    mounted.flushHarnessEvents();
    if (queue.length === 0) return;
    const pending = queue.splice(0);
    mounted.setSessions((prev) =>
      prev.map((entry) => {
        const events = pending
          .filter((item) => item.sessionId === entry.id)
          .map((item) => item.event);
        return events.length > 0 ? applyHarnessEvents(entry, events) : entry;
      }),
    );
  };
  return queue;
}

export type MountedSubmission = {
  send(
    sessionId: string,
    text: string,
    attachments?: Attachment[],
    options?: SubmitOptions,
  ): Promise<SubmissionAcceptance>;
};

/** Render the hook into `root` and return an act-wrapped submit. */
export function mountSubmit(
  root: Root,
  deps: SessionSubmitDeps,
): MountedSubmission {
  let submit: ReturnType<typeof useSessionSubmit>["submitSession"];
  function Probe() {
    submit = useSessionSubmit(deps).submitSession;
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return {
    async send(sessionId, text, attachments = [], options) {
      let result: SubmissionAcceptance = false;
      await act(async () => {
        result = await submit(sessionId, text, attachments, options);
      });
      return result;
    },
  };
}
