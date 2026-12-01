// @vitest-environment happy-dom
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { continuePrompt } from "../../features/sessions/model/inFlight";
import {
  newSession,
  type Session,
} from "../../features/sessions/model/session";
import { USAGE_LIMIT_RESUME_GRACE_MS } from "../../features/sessions/model/usageLimit";
import { logError } from "../../shared/lib/log";
import type { SubmissionAcceptance } from "../model/submissionAcceptance";
import { useUsageLimitRecovery } from "./useUsageLimitRecovery";

vi.mock("../../shared/lib/log", () => ({ logError: vi.fn() }));

type Recovery = ReturnType<typeof useUsageLimitRecovery>;

let root: Root;
let container: HTMLDivElement;
let recovery: Recovery | undefined;
let rendered: Session[];

function session(patch: Partial<Session> = {}): Session {
  return { ...newSession("opencode", "/project"), id: "session-1", ...patch };
}

function render(
  initial: Session[],
  onSubmit: (sessionId: string, text: string) => SubmissionAcceptance = () =>
    true,
): { onSubmit: ReturnType<typeof vi.fn>; hook: () => Recovery } {
  function Probe() {
    const [sessions, setSessions] = useState(initial);
    const sessionsRef = useRef(sessions);
    sessionsRef.current = sessions;
    rendered = sessions;
    recovery = useUsageLimitRecovery({
      sessions,
      sessionsRef,
      setSessions,
      onSubmit,
    });
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return {
    onSubmit: onSubmit as ReturnType<typeof vi.fn>,
    hook: () => {
      if (!recovery) throw new Error("hook did not render");
      return recovery;
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "Date"],
  });
  vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
  recovery = undefined;
  rendered = [];
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.mocked(logError).mockClear();
});

describe("useUsageLimitRecovery", () => {
  it("resumes automatically once the reset grace has passed", async () => {
    const now = Date.now();
    const onSubmit = vi.fn(() => true);
    render(
      [
        session({
          usageLimit: {
            resetsAt: now - USAGE_LIMIT_RESUME_GRACE_MS - 1,
            resumeAtReset: true,
          },
        }),
      ],
      onSubmit,
    );

    await act(async () => {
      vi.advanceTimersByTime(0);
    });

    expect(onSubmit).toHaveBeenCalledWith("session-1", continuePrompt());
    expect(rendered[0].usageLimit).toBeUndefined();
  });

  it("does not resume after resumeAtReset is cancelled", () => {
    const now = Date.now();
    const onSubmit = vi.fn(() => true);
    const hook = render(
      [
        session({
          usageLimit: { resetsAt: now + 10_000, resumeAtReset: true },
        }),
      ],
      onSubmit,
    );

    act(() => hook.hook().onUsageLimitResumeAtReset("session-1", false));

    expect(rendered[0].usageLimit?.resumeAtReset).toBe(false);

    act(() => vi.advanceTimersByTime(5 * 60_000));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("resumes an ordinary session manually with the continue prompt", async () => {
    const now = Date.now();
    const onSubmit = vi.fn(() => true);
    const hook = render(
      [session({ usageLimit: { resetsAt: now + 60 * 60_000 } })],
      onSubmit,
    );

    await act(async () => {
      await hook.hook().onUsageLimitResume("session-1");
    });

    expect(onSubmit).toHaveBeenCalledWith("session-1", continuePrompt());
    expect(rendered[0].usageLimit).toBeUndefined();
  });

  it("keeps the limit card when the resume turn is rejected", async () => {
    const now = Date.now();
    const usageLimit = { resetsAt: now + 60 * 60_000, resumeAtReset: true };
    const onSubmit = vi.fn(() => false);
    const hook = render([session({ usageLimit })], onSubmit);

    await act(async () => {
      await hook.hook().onUsageLimitResume("session-1");
    });

    expect(onSubmit).toHaveBeenCalledWith("session-1", continuePrompt());
    expect(rendered[0].usageLimit).toEqual(usageLimit);
    expect(rendered[0].busy).toBeFalsy();
    expect(rendered[0].blocks).toHaveLength(0);
  });

  it("keeps the limit card and logs when the resume turn rejects", async () => {
    const now = Date.now();
    const usageLimit = { resetsAt: now + 60 * 60_000, resumeAtReset: true };
    const error = new Error("handoff in progress");
    const onSubmit = vi.fn(() => Promise.reject(error));
    const hook = render([session({ usageLimit })], onSubmit);

    await act(async () => {
      await hook.hook().onUsageLimitResume("session-1");
    });

    expect(onSubmit).toHaveBeenCalledWith("session-1", continuePrompt());
    expect(rendered[0].usageLimit).toEqual(usageLimit);
    expect(rendered[0].busy).toBeFalsy();
    expect(rendered[0].blocks).toHaveLength(0);
    expect(logError).toHaveBeenCalledWith(
      "Could not resume the usage-limited session:",
      error,
    );
  });

  it("dismisses the limit card once the resume turn is accepted", async () => {
    const now = Date.now();
    const onSubmit = vi.fn(() => Promise.resolve(true));
    const hook = render(
      [session({ usageLimit: { resetsAt: now + 60 * 60_000 } })],
      onSubmit,
    );

    await act(async () => {
      await hook.hook().onUsageLimitResume("session-1");
    });

    expect(onSubmit).toHaveBeenCalledWith("session-1", continuePrompt());
    expect(rendered[0].usageLimit).toBeUndefined();
  });
});
