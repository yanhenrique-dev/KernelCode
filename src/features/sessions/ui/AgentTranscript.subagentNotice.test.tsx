// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

const backgroundNotice =
  "The subagent is working in the background (sessionID: ses_test). " +
  "You will receive a message when it goes idle, including after later rounds of work. " +
  "DO NOT sleep, poll, proactively check on its progress.";

function run(detail: string): Block[] {
  return [
    { id: "user", role: "user", text: "Locate the UI" },
    {
      id: "spawn",
      role: "tool",
      text: "Locate question and quota UI",
      tool: { callId: "spawn", kind: "agent", status: "completed", detail },
      agentRun: {
        name: "Locate question and quota UI",
        agentType: "Explore",
        steps: [{ id: "step-1", kind: "message", text: "Searching the code." }],
      },
    },
  ];
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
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
  localStorage.clear();
  localStorage.setItem("kernelcode.locale", "pt-BR");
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

it("shows the launch notice as a compact badge, not a report block", () => {
  act(() => root.render(createElement(AgentTranscript, { blocks: run(backgroundNotice) })));

  expect(container.textContent).toContain("em segundo plano");
  expect(container.textContent).not.toContain("DO NOT sleep, poll");
  expect(
    container.querySelector('[title*="subagent is working in the background"]'),
  ).not.toBeNull();
});

it("keeps a real report in the opened trail", () => {
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks: run("Here is the report: 3 findings."),
      }),
    ),
  );
  const header = container.querySelector<HTMLButtonElement>(
    "button[aria-expanded]",
  );
  expect(header).not.toBeNull();
  act(() => header!.click());

  expect(container.textContent).toContain("Here is the report: 3 findings.");
  expect(container.textContent).not.toContain("em segundo plano");
});
