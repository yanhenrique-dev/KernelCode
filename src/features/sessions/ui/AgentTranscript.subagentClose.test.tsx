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
  { id: "user", role: "user", text: "Map the backend" },
  {
    id: "spawn",
    role: "tool",
    text: "Map backend",
    tool: { callId: "spawn", kind: "agent", status: "completed" },
    agentRun: {
      name: "Map backend",
      agentType: "general",
      steps: [{ id: "step-1", kind: "message", text: "Inspecting files." }],
    },
  },
];

it("keeps a subagent trail mounted while it collapses", () => {
  act(() => root.render(createElement(AgentTranscript, { blocks })));
  const button = container.querySelector(
    "button[aria-expanded]",
  ) as HTMLButtonElement | null;
  expect(button).not.toBeNull();

  act(() => button!.click());
  expect(container.textContent).toContain("Inspecting files.");

  act(() => button!.click());
  // Immediately after closing the steps are still mounted: the grid animates
  // instead of losing its children in the same frame.
  expect(container.textContent).toContain("Inspecting files.");

  act(() => vi.advanceTimersByTime(400));
  expect(container.textContent).not.toContain("Inspecting files.");
});
