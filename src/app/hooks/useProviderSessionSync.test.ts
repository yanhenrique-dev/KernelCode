// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import { newSession, type Session } from "../../features/sessions/model/session";
import { useProviderSessionSync } from "./useProviderSessionSync";

const mocks = vi.hoisted(() => ({
  archive: vi.fn(),
  purge: vi.fn(),
  message: vi.fn(),
}));

vi.mock("../../integrations/harness/core/registry", () => ({
  archiveHarnessProviderSession: mocks.archive,
  deleteHarnessProviderSession: mocks.purge,
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  message: mocks.message,
}));

type Sync = ReturnType<typeof useProviderSessionSync>;

function openSession(overrides: Partial<Session> = {}): Session {
  return {
    ...newSession("opencode", "/project"),
    id: "session-1",
    providerSessionId: "provider-1",
    title: "Open session",
    ...overrides,
  };
}

function summary(
  overrides: Partial<SessionSummary> = {},
): SessionSummary {
  return {
    id: "session-1",
    harness: "opencode",
    title: "Saved session",
    cwd: "/project",
    updatedAt: 1,
    ...overrides,
  } as SessionSummary;
}

function renderHook(sessions: Session[], history: SessionSummary[]): Sync {
  let latest: Sync | undefined;
  const sessionsRef = { current: sessions };
  function Probe() {
    latest = useProviderSessionSync({ sessionsRef, history });
    return null;
  }
  act(() => root.render(createElement(Probe)));
  if (!latest) throw new Error("hook did not render");
  return latest;
}

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.archive.mockReset().mockResolvedValue(undefined);
  mocks.purge.mockReset().mockResolvedValue(undefined);
  mocks.message.mockReset().mockResolvedValue(undefined);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useProviderSessionSync", () => {
  it("deletes the open session on the provider", async () => {
    const hook = renderHook([openSession()], []);

    await hook.purgeProviderSession("session-1");

    expect(mocks.purge).toHaveBeenCalledWith("opencode", {
      sessionId: "session-1",
      providerSessionId: "provider-1",
      cwd: "/project",
    });
  });

  it("falls back to the saved summary for a closed session", async () => {
    const hook = renderHook(
      [],
      [summary({ providerSessionId: "provider-2" })],
    );

    await hook.purgeProviderSession("session-1");

    expect(mocks.purge).toHaveBeenCalledWith(
      "opencode",
      expect.objectContaining({ providerSessionId: "provider-2" }),
    );
  });

  it("does nothing for an unknown session", async () => {
    const hook = renderHook([], []);

    await hook.purgeProviderSession("missing");

    expect(mocks.purge).not.toHaveBeenCalled();
  });

  it("lets an interactive delete see the provider failure", async () => {
    const hook = renderHook([openSession()], []);
    mocks.purge.mockRejectedValue(new Error("offline"));

    await expect(hook.purgeProviderSession("session-1")).rejects.toThrow(
      "offline",
    );
  });

  it("warns instead of throwing when a background delete fails", async () => {
    const hook = renderHook([openSession()], []);
    mocks.purge.mockRejectedValue(new Error("offline"));

    await expect(
      hook.purgeProviderSessionQuietly("session-1"),
    ).resolves.toBeUndefined();
    expect(mocks.message).toHaveBeenCalledWith(
      expect.stringContaining("offline"),
      expect.objectContaining({ kind: "warning" }),
    );
  });

  it("mirrors the archive state only for a provider session", async () => {
    const hook = renderHook(
      [openSession(), openSession({ id: "local", providerSessionId: "" })],
      [],
    );

    await hook.archiveProviderSessionQuietly("session-1", true);
    await hook.archiveProviderSessionQuietly("local", true);

    expect(mocks.archive).toHaveBeenCalledTimes(1);
    expect(mocks.archive).toHaveBeenCalledWith("opencode", {
      sessionId: "session-1",
      providerSessionId: "provider-1",
      cwd: "/project",
      archived: true,
    });
  });

  it("warns when archiving on the provider fails", async () => {
    const hook = renderHook([openSession()], []);
    mocks.archive.mockRejectedValue(new Error("offline"));

    await hook.archiveProviderSessionQuietly("session-1", false);

    expect(mocks.message).toHaveBeenCalledWith(
      expect.stringContaining("offline"),
      expect.objectContaining({ kind: "warning" }),
    );
  });
});
