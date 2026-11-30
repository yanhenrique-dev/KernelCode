// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

vi.mock("../../settings/model/sounds", () => ({ playCue: vi.fn() }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      "Date",
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
    ],
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLElement.prototype, "animate").mockImplementation(
    () => ({ cancel: vi.fn() }) as unknown as Animation,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const blocks: Block[] = [
  // A stamped duration is what a settled turn keeps for its fold line.
  { id: "user", role: "user", text: "Start the dev server", durationMs: 1200 },
  { id: "reply", role: "assistant", text: "Starting it." },
];

it("keeps the live line while a background command runs after the turn", () => {
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks,
        busy: false,
        backgroundTasks: ["pnpm dev"],
      }),
    ),
  );
  // The turn settled, but the shell outlives it: the fold line still names the
  // background work instead of collapsing into the finished summary.
  expect(container.textContent).toContain(
    "running a command in the background",
  );
});

it("names the background command only in the turn that left it running", () => {
  const twoTurns: Block[] = [
    { id: "u1", role: "user", text: "First", durationMs: 1000 },
    { id: "a1", role: "assistant", text: "First answer." },
    { id: "u2", role: "user", text: "Second", durationMs: 1000 },
    { id: "a2", role: "assistant", text: "Second answer." },
  ];
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks: twoTurns,
        busy: false,
        backgroundTasks: ["pnpm dev"],
      }),
    ),
  );
  // The session owns the commands; only its last turn can be waiting on them.
  const occurrences =
    container.textContent?.match(/running a command in the background/g) ?? [];
  expect(occurrences).toHaveLength(1);
});

it("returns to the finished summary once the shell exits", () => {
  const render = (tasks?: string[]) =>
    act(() =>
      root.render(
        createElement(AgentTranscript, {
          blocks,
          busy: false,
          backgroundTasks: tasks,
        }),
      ),
    );
  render(["pnpm dev"]);
  render([]);
  expect(container.textContent).not.toContain(
    "running a command in the background",
  );
});
