// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { ActivityPhases, SubagentStack } from "./TranscriptActivity";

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

function phaseBlocks(): Block[] {
  return [
    { id: "headline", role: "assistant", text: "Checking the theme provider." },
    {
      id: "read",
      role: "tool",
      text: "Read theme.ts",
      tool: { callId: "read", kind: "read", status: "completed" },
    },
  ];
}

function subagentBlock(status = "completed"): Block {
  return {
    id: "spawn",
    role: "tool",
    text: "Map backend",
    tool: { callId: "spawn", kind: "agent", status },
    agentRun: {
      name: "Map backend",
      agentType: "general",
      steps: [
        { id: "step-1", kind: "message", text: "Inspecting files." },
        {
          id: "step-2",
          kind: "tool",
          text: "Read session.ts",
          toolKind: "read",
          status: "completed",
        },
      ],
    },
  };
}

function headerButton(): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>(
    "button[aria-expanded]",
  )!;
}

describe("ActivityPhases", () => {
  it("keeps the live phase open with its steps visible", () => {
    act(() =>
      root.render(
        createElement(ActivityPhases, { blocks: phaseBlocks(), done: false }),
      ),
    );

    expect(headerButton().getAttribute("aria-expanded")).toBe("true");
    expect(headerButton().textContent).toContain(
      "Checking the theme provider.",
    );
    expect(container.textContent).toContain("Read theme.ts");
  });

  it("folds a settled phase and opens it on click", () => {
    act(() =>
      root.render(
        createElement(ActivityPhases, { blocks: phaseBlocks(), done: true }),
      ),
    );

    expect(headerButton().getAttribute("aria-expanded")).toBe("false");
    expect(container.textContent).not.toContain("Read theme.ts");

    act(() => headerButton().click());

    expect(headerButton().getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Read theme.ts");
  });
});

describe("SubagentStack", () => {
  it("opens a run's own trail through its nested phases", () => {
    act(() =>
      root.render(createElement(SubagentStack, { blocks: [subagentBlock()] })),
    );

    expect(container.textContent).toContain("Map backend");
    expect(headerButton().getAttribute("aria-expanded")).toBe("false");

    act(() => headerButton().click());

    expect(headerButton().getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Inspecting files.");

    const phaseHeader = container.querySelectorAll<HTMLButtonElement>(
      "button[aria-expanded]",
    )[1];
    expect(phaseHeader.getAttribute("aria-expanded")).toBe("false");
    act(() => phaseHeader.click());
    expect(container.textContent).toContain("Read session.ts");
  });

  it("opens a rejected run so its failure is not buried", () => {
    act(() =>
      root.render(
        createElement(SubagentStack, {
          blocks: [subagentBlock("failed")],
        }),
      ),
    );

    expect(headerButton().getAttribute("aria-expanded")).toBe("true");
    expect(container.textContent).toContain("Inspecting files.");
  });
});
