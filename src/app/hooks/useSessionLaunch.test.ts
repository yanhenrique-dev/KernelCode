// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionLaunch } from "../../features/sessions/model/sessionLaunch";
import { newSession, type Session } from "../../features/sessions/model/session";
import { newTab, type WorkspaceTab } from "../../features/workspace/model/layout";
import { useSessionLaunch, type SessionLaunchDeps } from "./useSessionLaunch";

const mocks = vi.hoisted(() => ({
  accept: vi.fn(),
  submitWithSettlement: vi.fn(),
  submit: vi.fn(),
  saveDraft: vi.fn(),
}));

vi.mock("../model/sessionLaunch", () => ({
  acceptSessionLaunch: mocks.accept,
}));

vi.mock("../model/managedSubmission", () => ({
  submitWithSettlement: mocks.submitWithSettlement,
}));

type Ports = Parameters<typeof mocks.accept>[2];

function launch(overrides: Partial<SessionLaunch> = {}): SessionLaunch {
  return {
    harness: "opencode",
    cwd: "/project",
    prompt: "hello",
    title: "Launched",
    reveal: true,
    ...overrides,
  } as SessionLaunch;
}

function makeDeps(): {
  deps: SessionLaunchDeps;
  sessions: Session[];
  tabs: WorkspaceTab[];
} {
  const sessions = [
    { ...newSession("opencode", "/project"), id: "anchor" },
  ];
  const tabs = [newTab("anchor")];
  const sessionsRef = { current: sessions };
  const tabsRef = { current: tabs };
  const deps: SessionLaunchDeps = {
    session: { ref: sessionsRef, setSessions: vi.fn() },
    tabs: { ref: tabsRef, setTabs: vi.fn(), append: vi.fn() },
    project: { setCwd: vi.fn(), setRecents: vi.fn() },
    view: {
      setActiveTabId: vi.fn(),
      setComposerFocused: vi.fn(),
      setSidebarTab: vi.fn(),
      closeSearch: vi.fn(),
      closeInbox: vi.fn(),
      closeNotes: vi.fn(),
      closeAutomations: vi.fn(),
    },
    submit: { submit: mocks.submit as never, saveDraft: mocks.saveDraft as never },
  };
  return { deps, sessions, tabs };
}

function renderHook(deps: SessionLaunchDeps) {
  let launchSession: ReturnType<typeof useSessionLaunch>["launchSession"];
  function Probe() {
    const value = useSessionLaunch(deps);
    launchSession = value.launchSession;
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return {
    launch: (...args: Parameters<typeof launchSession>) => {
      if (!launchSession) throw new Error("hook did not render");
      return launchSession(...args);
    },
    ports: () => mocks.accept.mock.calls.at(-1)?.[2] as Ports,
  };
}

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  mocks.accept.mockReset().mockReturnValue(true);
  mocks.submitWithSettlement.mockReset().mockResolvedValue(true);
  mocks.submit.mockReset().mockReturnValue(true);
  mocks.saveDraft.mockReset().mockReturnValue(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useSessionLaunch", () => {
  it("forwards the launch, delivery id, placement and tab choice", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    const placement = { direction: "right" as const, besideSessionId: "anchor" };

    hook.launch(launch(), "delivery-1", placement, undefined, false);

    expect(mocks.accept).toHaveBeenCalledWith(
      expect.objectContaining({ harness: "opencode" }),
      "delivery-1",
      expect.any(Object),
      placement,
      false,
    );
  });

  it("reads and writes sessions through the session port", () => {
    const { deps, sessions } = makeDeps();
    const hook = renderHook(deps);

    hook.launch(launch(), "delivery-1");
    const ports = hook.ports();
    expect(ports.getSessions()).toBe(sessions);

    ports.updateSessions((current: Session[]) => [...current]);
    expect(deps.session.ref.current).toHaveLength(1);
    expect(deps.session.setSessions).toHaveBeenCalled();
  });

  it("places the launched session beside its anchor", () => {
    const { deps, tabs } = makeDeps();
    const hook = renderHook(deps);
    const anchorTab = tabs[0];

    hook.launch(launch(), "delivery-1");
    const tabId = hook.ports().placeSession("new-session", {
      besideSessionId: "anchor",
      direction: "right",
    }, "/project");

    expect(tabId).toBe(anchorTab.id);
    const placed = deps.tabs.ref.current[0];
    expect(placed.focusedId).toBe("new-session");
    expect(deps.tabs.setTabs).toHaveBeenCalled();
  });

  it("refuses to place a session in another project", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    hook.launch(launch(), "delivery-1");

    expect(() =>
      hook.ports().placeSession(
        "new-session",
        { besideSessionId: "anchor", direction: "right" },
        "/elsewhere",
      ),
    ).toThrow();
  });

  it("reveals the tab and closes the covering surfaces", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    hook.launch(launch(), "delivery-1");

    hook.ports().revealTab("tab-2", "/project");

    expect(deps.view.setActiveTabId).toHaveBeenCalledWith("tab-2");
    expect(deps.view.setComposerFocused).toHaveBeenCalledWith(false);
    expect(deps.view.closeSearch).toHaveBeenCalled();
    expect(deps.view.closeInbox).toHaveBeenCalled();
    expect(deps.view.closeNotes).toHaveBeenCalled();
    expect(deps.view.closeAutomations).toHaveBeenCalled();
    expect(deps.view.setSidebarTab).toHaveBeenCalledWith("sessions", "/project");
  });

  it("submits without settlement when no callback was given", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    hook.launch(launch(), "delivery-1");

    const result = hook.ports().submit("session-1", "text", [], undefined);

    expect(result).toBe(true);
    expect(mocks.submit).toHaveBeenCalledWith("session-1", "text", [], undefined);
    expect(mocks.submitWithSettlement).not.toHaveBeenCalled();
  });

  it("wraps a monitored submit with settlement", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    const onSettled = vi.fn();
    hook.launch(launch(), "delivery-1", undefined, onSettled);

    hook.ports().submit("session-1", "text", [], { managed: true });

    expect(mocks.submitWithSettlement).toHaveBeenCalledWith(
      expect.objectContaining({ onSettled }),
    );
    const options = mocks.submitWithSettlement.mock.calls[0][0];
    options.submit(vi.fn());
    expect(mocks.submit).toHaveBeenCalledWith(
      "session-1",
      "text",
      [],
      expect.objectContaining({ managed: true, appRequestId: "delivery-1" }),
    );
  });

  it("saves a draft through the draft port", () => {
    const { deps } = makeDeps();
    const hook = renderHook(deps);
    hook.launch(launch(), "delivery-1");

    hook.ports().saveDraft("session-1", "draft", [], "request-1");

    expect(mocks.saveDraft).toHaveBeenCalledWith(
      "session-1",
      "draft",
      [],
      "request-1",
    );
  });
});
