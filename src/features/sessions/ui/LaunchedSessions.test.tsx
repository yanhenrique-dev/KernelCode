// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MonoSpawnedSession } from "../model/session";
import { LaunchedSessions } from "./LaunchedSessions";

vi.mock("../../monos/ui/LaunchedSessionCard", () => ({
  LaunchedSessionCard: ({
    launch,
    open,
    view,
    onOpen,
  }: {
    launch: { sessionId: string };
    open: boolean;
    view?: { status: string };
    onOpen?: () => void;
  }) => (
    <button
      data-testid="launch"
      data-session={launch.sessionId}
      data-open={open ? "true" : "false"}
      data-status={view?.status}
      onClick={onOpen}
    />
  ),
}));

let root: Root;
let container: HTMLDivElement;

function launch(sessionId: string): MonoSpawnedSession {
  return {
    sessionId,
    title: sessionId,
    cwd: "/project",
    harness: "opencode",
    model: "model",
  } as MonoSpawnedSession;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("LaunchedSessions", () => {
  it("renders one card per launch with its live view", () => {
    act(() =>
      root.render(
        <LaunchedSessions
          launches={[launch("a"), launch("b")]}
          turnId="t1"
          turn={[]}
          launchedSessions={
            new Map([["a", { status: "running" } as never]])
          }
          openSessionId="b"
          spacing="pb-3"
        />,
      ),
    );

    const cards = container.querySelectorAll('[data-testid="launch"]');
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute("data-status")).toBe("running");
    expect(cards[0].getAttribute("data-open")).toBe("false");
    expect(cards[1].getAttribute("data-open")).toBe("true");
  });

  it("forwards the open action with the turn identity", () => {
    const onOpenSession = vi.fn();
    const turn = [{ id: "block" }] as never;
    act(() =>
      root.render(
        <LaunchedSessions
          launches={[launch("a")]}
          turnId="t1"
          turn={turn}
          onOpenSession={onOpenSession}
          spacing="pb-3"
        />,
      ),
    );

    act(() =>
      (container.querySelector('[data-testid="launch"]') as HTMLButtonElement).click(),
    );

    expect(onOpenSession).toHaveBeenCalledWith("t1", turn, "a");
  });

  it("leaves the card inert without an open handler", () => {
    act(() =>
      root.render(
        <LaunchedSessions
          launches={[launch("a")]}
          turnId="t1"
          turn={[]}
          spacing="pb-3"
        />,
      ),
    );

    const card = container.querySelector(
      '[data-testid="launch"]',
    ) as HTMLButtonElement;
    expect(card.onclick).toBeNull();
  });
});
