// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

let container: HTMLDivElement;
let root: Root;

const conversation: Block[] = [
  { id: "u1", role: "user", text: "Run the tests" },
  { id: "a1", role: "assistant", text: "All green" },
];

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function render(busy: boolean) {
  await act(async () =>
    root.render(
      createElement(AgentTranscript, {
        blocks: conversation,
        busy,
        visible: true,
      }),
    ),
  );
}

it("marks the transcript busy and announces when the turn finishes", async () => {
  await render(true);
  const log = container.querySelector('[role="log"]')!;
  expect(log.getAttribute("aria-busy")).toBe("true");
  const live = container.querySelector(
    '[aria-live="polite"][aria-atomic="true"]',
  )!;
  expect(live.textContent?.trim()).toBe("");

  await render(false);
  expect(log.getAttribute("aria-busy")).toBeNull();
  expect(live.textContent).toContain("replied at");
});
