// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getExternalPaneDrop,
  setExternalPaneDrop,
} from "../../workspace/model/paneDrop";
import type { OrchestrationSummary } from "../../orchestration/model/orchestrationSummary";
import type { SessionSummary } from "../data/sessionStore";
import { resolveModel } from "../model/models";
import { SessionCard } from "./SessionCard";

type CardProps = ComponentProps<typeof SessionCard>;

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  act(() => setExternalPaneDrop(null));
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function summary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: "s1",
    cwd: "/project",
    harness: "opencode",
    model: "gpt-5",
    runtimeMode: "supervised",
    title: "Fix the parser",
    createdAt: 1_000,
    updatedAt: 2_000,
    ...overrides,
  };
}

function baseProps(overrides: Partial<CardProps> = {}): CardProps {
  return {
    session: summary(),
    isActive: false,
    isSelected: false,
    busy: false,
    done: false,
    linkedUpdate: false,
    needsApproval: false,
    now: 10_000,
    onSelect: vi.fn(),
    ...overrides,
  };
}

function render(overrides: Partial<CardProps> = {}): CardProps {
  const props = baseProps(overrides);
  act(() => root.render(createElement(SessionCard, props)));
  return props;
}

function card(): HTMLElement {
  return container.querySelector<HTMLElement>("[data-session-card]")!;
}

function selectTarget(): HTMLElement {
  return container.querySelector<HTMLElement>("[data-session-select]")!;
}

function pointer(target: EventTarget, type: string, clientX = 0, clientY = 0) {
  act(() =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: 1,
        pointerType: "mouse",
        clientX,
        clientY,
      }),
    ),
  );
}

function hover(target: Element, type: "pointerover" | "pointerout") {
  act(() =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerType: "mouse",
        relatedTarget: type === "pointerout" ? document.body : null,
      }),
    ),
  );
}

function keydown(target: EventTarget, key: string): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => target.dispatchEvent(event));
  return event;
}

function click(target: EventTarget, init: MouseEventInit = {}): MouseEvent {
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => target.dispatchEvent(event));
  return event;
}

function advance(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

function makeDraggable(element: HTMLElement) {
  const captured = new Set<number>();
  element.setPointerCapture = (id) => void captured.add(id);
  element.hasPointerCapture = (id) => captured.has(id);
  element.releasePointerCapture = (id) => void captured.delete(id);
  return captured;
}

const preview = () =>
  document.querySelector<HTMLElement>('[data-session-preview="s1"]');

const orchestration = (): OrchestrationSummary => ({
  status: "active",
  live: true,
  tasks: [
    {
      sessionId: "t1",
      title: "Agent one",
      harness: "opencode",
      model: "gpt-5",
      status: "completed",
    },
    {
      sessionId: "t2",
      title: "Agent two",
      harness: "opencode",
      model: "gpt-5",
      status: "running",
    },
  ],
});

describe("session card selection", () => {
  it("marks the card and its select target with the session id", () => {
    render();
    const surface = card();
    const target = selectTarget();

    expect(surface.dataset.sessionCard).toBe("s1");
    expect(surface.getAttribute("data-tauri-drag-region")).toBe("false");
    expect(target.dataset.sessionSelect).toBe("s1");
    expect(target.getAttribute("role")).toBe("button");
    expect(target.tabIndex).toBe(0);
    expect(target.getAttribute("aria-pressed")).toBe("false");
    expect(target.getAttribute("aria-current")).toBeNull();
    expect(surface.textContent).toContain("Fix the parser");
    expect(surface.getAttribute("title")).toBe("Fix the parser");
  });

  it("reflects active and selected state", () => {
    render({ isActive: true, isSelected: true });
    expect(card().dataset.sessionSelected).toBe("true");
    expect(selectTarget().getAttribute("aria-current")).toBe("true");
    expect(selectTarget().getAttribute("aria-pressed")).toBe("true");
  });

  it("passes the original click event to onSelect", () => {
    const onSelect = vi.fn();
    render({ onSelect });
    const target = selectTarget();
    const event = click(target, { shiftKey: true, ctrlKey: false });

    expect(onSelect).toHaveBeenCalledTimes(1);
    const [id, selectionEvent] = onSelect.mock.calls[0];
    expect(id).toBe("s1");
    expect(selectionEvent).toMatchObject({
      shiftKey: true,
      ctrlKey: false,
      metaKey: false,
    });
    expect(selectionEvent.target).toBe(target);
    expect(selectionEvent.nativeEvent).toBe(event);
  });

  it("selects with Enter and Space, preventing the default action", () => {
    const onSelect = vi.fn();
    render({ onSelect });
    const target = selectTarget();

    const enter = keydown(target, "Enter");
    const space = keydown(target, " ");

    expect(enter.defaultPrevented).toBe(true);
    expect(space.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect.mock.calls[1][0]).toBe("s1");
    expect(onSelect.mock.calls[1][1].key).toBe(" ");
  });

  it("ignores keys aimed at a child of the select target", () => {
    const onSelect = vi.fn();
    render({ onSelect });
    const child = selectTarget().querySelector("span")!;
    keydown(child, "Enter");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("renames on F2 and deletes on Delete or Backspace", () => {
    const onRename = vi.fn();
    const onDelete = vi.fn();
    render({ onRename, onDelete });

    const f2 = keydown(selectTarget(), "F2");
    keydown(selectTarget(), "Delete");
    keydown(selectTarget(), "Backspace");

    expect(f2.defaultPrevented).toBe(true);
    expect(onRename).toHaveBeenCalledExactlyOnceWith("s1");
    expect(onDelete).toHaveBeenCalledTimes(2);
    expect(onDelete).toHaveBeenNthCalledWith(1, "s1");
    expect(onDelete).toHaveBeenNthCalledWith(2, "s1");
  });

  it("does not consume F2 or Delete when the action is absent", () => {
    render();
    const f2 = keydown(selectTarget(), "F2");
    const del = keydown(selectTarget(), "Delete");
    expect(f2.defaultPrevented).toBe(false);
    expect(del.defaultPrevented).toBe(false);
  });
});

describe("session card status and badges", () => {
  it("shows the busy status", () => {
    render({ busy: true });
    expect(container.textContent).toContain("Working...");
  });

  it("gives needs-approval priority over every other status", () => {
    render({
      needsApproval: true,
      busy: true,
      done: true,
      statusLabel: "Idle",
    });
    expect(container.textContent).toContain("Needs approval");
    expect(container.textContent).not.toContain("Working...");
    expect(container.textContent).not.toContain("Idle");
  });

  it("reads needs-input for an orchestrated approval", () => {
    render({
      session: summary({ orchestration: orchestration() }),
      needsApproval: true,
    });
    expect(container.textContent).toContain("Needs input");
  });

  it("falls back to the status label, then the relative time", () => {
    render({ dense: true, statusLabel: "Opening" });
    expect(container.textContent).toContain("Opening");
  });

  it("shows the orchestration and operator mode badges in dense rows", () => {
    render({
      dense: true,
      session: summary({ orchestration: orchestration() }),
    });
    const agentBadge = container.querySelector(
      '[data-session-mode="orchestrator"]',
    );
    expect(agentBadge?.getAttribute("title")).toBe("Orchestrator, 2 agents");

    act(() =>
      root.render(
        createElement(
          SessionCard,
          baseProps({
            dense: true,
            startedCount: 2,
          }),
        ),
      ),
    );
    const operatorBadge = container.querySelector(
      '[data-session-mode="operator"]',
    );
    expect(operatorBadge?.getAttribute("title")).toBe(
      "Operator, started 2 sessions",
    );
  });

  it("hides the mode badge when nested", () => {
    render({
      dense: true,
      nested: true,
      session: summary({ orchestration: orchestration() }),
    });
    expect(container.querySelector("[data-session-mode]")).toBeNull();
  });

  it("marks a linked work item update with a dot", () => {
    render({ linkedUpdate: true });
    expect(
      container.querySelector('[aria-label="Linked work item updated"]'),
    ).not.toBeNull();
  });

  it("opens a linked work item without selecting the card", () => {
    const onSelect = vi.fn();
    const onOpenWorkItem = vi.fn();
    const item = {
      kind: "pr" as const,
      repo: "kernel",
      number: 42,
      url: "https://example.test/pr/42",
    };
    render({
      onSelect,
      onOpenWorkItem,
      session: summary({ linkedWorkItem: item }),
    });
    const badge = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Open PR #42"]',
    )!;
    click(badge);
    expect(onOpenWorkItem).toHaveBeenCalledExactlyOnceWith(item, "s1");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("archives without selecting the card", () => {
    const onSelect = vi.fn();
    const onArchive = vi.fn();
    render({ onSelect, onArchive, dense: true });
    const archive = container.querySelector<HTMLButtonElement>(
      'button[title="Archive"]',
    )!;
    click(archive);
    expect(onArchive).toHaveBeenCalledExactlyOnceWith("s1", true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the automation mark", () => {
    render({ session: summary({ automationId: "automation-1" }) });
    const mark = container.querySelector("[data-automation-icon]");
    expect(mark?.getAttribute("title")).toBe("Started by an automation");
  });

  it("labels the project and git branch in the meta row", () => {
    render({
      project: "KernelCode",
      session: summary({ repo: "kernelcode", branch: "main" }),
    });
    expect(container.textContent).toContain("KernelCode · kernelcode/main");
  });

  it("collapses the model header in compact mode", () => {
    const model = resolveModel("opencode", "gpt-5").name;
    render({ compact: true });
    expect(container.textContent).not.toContain(model);

    act(() =>
      root.render(createElement(SessionCard, baseProps({ compact: false }))),
    );
    expect(container.textContent).toContain(model);
  });

  it("shows the model beside its mark in the footer", () => {
    const model = resolveModel("opencode", "gpt-5").name;
    render({ modelInFooter: true });
    expect(container.querySelector(`[title="${model}"]`)).not.toBeNull();
  });

  it("keeps a dense row to one line", () => {
    render({
      dense: true,
      project: "KernelCode",
      session: summary({ repo: "kernelcode", branch: "main" }),
    });
    expect(container.textContent).not.toContain("KernelCode");
    expect(container.textContent).not.toContain("kernelcode/main");
  });

  it("shrinks a nested dense row", () => {
    render({ dense: true });
    expect(selectTarget().firstElementChild?.className).toContain("h-6");

    act(() =>
      root.render(
        createElement(SessionCard, baseProps({ dense: true, nested: true })),
      ),
    );
    expect(selectTarget().firstElementChild?.className).toContain("h-5");
  });

  it("keeps the dense linked badge to its mark", () => {
    const item = {
      kind: "pr" as const,
      repo: "kernel",
      number: 42,
      url: "https://example.test/pr/42",
    };
    render({ dense: true, session: summary({ linkedWorkItem: item }) });
    expect(container.textContent).not.toContain("#42");
    expect(
      container.querySelector("[aria-label='Open PR #42']"),
    ).not.toBeNull();
  });

  it("archives from the meta row", () => {
    const onArchive = vi.fn();
    render({ onArchive });
    const archive = container.querySelector<HTMLButtonElement>(
      'button[title="Archive"]',
    )!;
    click(archive);
    expect(onArchive).toHaveBeenCalledExactlyOnceWith("s1", true);
  });

  it("paints the drop target over a neutral border", () => {
    render({ dropTarget: true });
    expect(card().className).toContain("border-transparent");
    expect(card().querySelector(".bg-accent\\/20")).not.toBeNull();
  });
});

describe("session card preview", () => {
  it("opens on hover in a dense row and closes after 120ms", () => {
    vi.useFakeTimers();
    render({ dense: true });
    hover(card(), "pointerover");
    expect(preview()).not.toBeNull();

    hover(card(), "pointerout");
    advance(119);
    expect(preview()).not.toBeNull();
    advance(1);
    expect(preview()).toBeNull();
  });

  it("does not open for a non-dense row", () => {
    render({ dense: false });
    hover(card(), "pointerover");
    expect(preview()).toBeNull();
  });

  it("closes at once when the pointer presses the card", () => {
    render({ dense: true });
    hover(card(), "pointerover");
    expect(preview()).not.toBeNull();

    pointer(card(), "pointerdown");
    expect(preview()).toBeNull();
  });
});

describe("session card prefetch", () => {
  it("prefetches after 120ms of hover", () => {
    vi.useFakeTimers();
    const onPrefetch = vi.fn();
    render({ onPrefetch });

    hover(card(), "pointerover");
    advance(119);
    expect(onPrefetch).not.toHaveBeenCalled();
    advance(1);
    expect(onPrefetch).toHaveBeenCalledExactlyOnceWith("s1");
  });

  it("cancels a scheduled prefetch when the pointer leaves", () => {
    vi.useFakeTimers();
    const onPrefetch = vi.fn();
    render({ onPrefetch });

    hover(card(), "pointerover");
    advance(100);
    hover(card(), "pointerout");
    advance(200);
    expect(onPrefetch).not.toHaveBeenCalled();
  });

  it("warms on press and does not fire the scheduled prefetch too", () => {
    vi.useFakeTimers();
    const onPrefetch = vi.fn();
    render({ onPrefetch });

    hover(card(), "pointerover");
    advance(100);
    pointer(card(), "pointerdown");
    expect(onPrefetch).toHaveBeenCalledExactlyOnceWith("s1");

    advance(200);
    expect(onPrefetch).toHaveBeenCalledTimes(1);
  });
});

describe("session card drag", () => {
  it("does not drag below 5px", () => {
    const onListDrop = vi.fn();
    const onListDropTargetChange = vi.fn();
    render({ onListDrop, onListDropTargetChange });
    const target = document.createElement("div");
    target.dataset.sessionCard = "s2";
    vi.spyOn(document, "elementFromPoint").mockReturnValue(target);
    const handle = card();
    makeDraggable(handle);

    pointer(handle, "pointerdown", 100, 100);
    pointer(window, "pointermove", 104, 100);
    expect(onListDropTargetChange).not.toHaveBeenCalled();
    expect(handle.className).not.toContain("opacity-40");

    pointer(window, "pointerup", 104, 100);
    expect(onListDrop).not.toHaveBeenCalled();
  });

  it("drops on a list target at the 5px threshold and suppresses the click", () => {
    const onSelect = vi.fn();
    const onListDrop = vi.fn();
    const onListDropTargetChange = vi.fn();
    const now = vi.spyOn(performance, "now").mockReturnValue(1_000);
    render({ onSelect, onListDrop, onListDropTargetChange });

    const target = document.createElement("div");
    target.dataset.sessionCard = "s2";
    vi.spyOn(document, "elementFromPoint").mockReturnValue(target);
    const handle = card();
    makeDraggable(handle);

    pointer(handle, "pointerdown", 100, 100);
    pointer(window, "pointermove", 105, 100);
    expect(handle.className).toContain("opacity-40");
    expect(onListDropTargetChange).toHaveBeenLastCalledWith({
      kind: "session",
      id: "s2",
    });

    pointer(window, "pointerup", 105, 100);
    expect(onListDrop).toHaveBeenCalledExactlyOnceWith("s1", {
      kind: "session",
      id: "s2",
    });
    expect(onListDropTargetChange).toHaveBeenLastCalledWith(null);
    expect(handle.className).not.toContain("opacity-40");

    now.mockReturnValue(1_399);
    click(selectTarget());
    expect(onSelect).not.toHaveBeenCalled();
    now.mockReturnValue(1_401);
    click(selectTarget());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("drops into a folder that contains the target card", () => {
    const onListDrop = vi.fn();
    render({ onListDrop });
    const folder = document.createElement("div");
    folder.dataset.sessionFolder = "folder-1";
    const target = document.createElement("div");
    target.dataset.sessionCard = "s2";
    folder.append(target);
    vi.spyOn(document, "elementFromPoint").mockReturnValue(target);
    const handle = card();
    makeDraggable(handle);

    pointer(handle, "pointerdown", 100, 100);
    pointer(window, "pointermove", 120, 100);
    pointer(window, "pointerup", 120, 100);

    expect(onListDrop).toHaveBeenCalledExactlyOnceWith("s1", {
      kind: "folder",
      id: "folder-1",
    });
  });

  it("tracks the pane under the pointer and places the session on drop", () => {
    setExternalPaneDrop(null);
    const onPlaceOnPane = vi.fn();
    render({ onPlaceOnPane });
    const pane = document.createElement("div");
    pane.dataset.paneId = "pane-1";
    pane.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    vi.spyOn(document, "elementFromPoint").mockReturnValue(pane);
    const handle = card();
    makeDraggable(handle);

    pointer(handle, "pointerdown", 200, 200);
    pointer(window, "pointermove", 90, 50);
    expect(getExternalPaneDrop()).toEqual({
      fromId: "s1",
      overId: "pane-1",
      edge: "right",
    });

    pointer(window, "pointerup", 90, 50);
    expect(onPlaceOnPane).toHaveBeenCalledExactlyOnceWith(
      "s1",
      "pane-1",
      "right",
    );
    expect(getExternalPaneDrop()).toBeNull();
  });

  it("cancels a drag with Escape and still suppresses the click", () => {
    const onSelect = vi.fn();
    const onPlaceOnPane = vi.fn();
    const now = vi.spyOn(performance, "now").mockReturnValue(2_000);
    render({ onSelect, onPlaceOnPane });
    const pane = document.createElement("div");
    pane.dataset.paneId = "pane-1";
    pane.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    vi.spyOn(document, "elementFromPoint").mockReturnValue(pane);
    const handle = card();
    makeDraggable(handle);

    pointer(handle, "pointerdown", 200, 200);
    pointer(window, "pointermove", 90, 50);
    const escape = keydown(window, "Escape");

    expect(escape.defaultPrevented).toBe(true);
    expect(onPlaceOnPane).not.toHaveBeenCalled();
    expect(getExternalPaneDrop()).toBeNull();
    expect(handle.className).not.toContain("opacity-40");

    now.mockReturnValue(2_399);
    click(selectTarget());
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("session card orchestration", () => {
  it("shows the tooltip with the agent list", () => {
    render({ session: summary({ orchestration: orchestration() }) });
    const trigger = container.querySelector<HTMLElement>(
      "[data-orchestration-icon]",
    )!;
    expect(trigger.getAttribute("aria-label")).toBe(
      "Orchestrator, 2 subagents, 1 done",
    );

    act(() =>
      trigger.parentElement!.dispatchEvent(
        new MouseEvent("mouseover", { bubbles: true }),
      ),
    );
    const tooltip = document.querySelector('[role="tooltip"]');
    expect(tooltip?.textContent).toContain("Subagents");
    expect(tooltip?.textContent).toContain("1/2 done");
    expect(tooltip?.textContent).toContain("Agent one");
    expect(tooltip?.textContent).toContain("Agent two");
  });

  it("selects from the orchestration trigger without opening the tooltip", () => {
    const onSelect = vi.fn();
    render({
      onSelect,
      session: summary({ orchestration: orchestration() }),
    });
    const trigger = container.querySelector<HTMLButtonElement>(
      "[data-orchestration-icon]",
    )!;
    click(trigger);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toBe("s1");
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("renders the agent rail under an expanded dense card", () => {
    render({
      dense: true,
      isActive: true,
      session: summary({ orchestration: orchestration() }),
    });
    expect(card().dataset.orchestrationCard).toBe("true");
    expect(
      document.querySelector('[data-orchestration-agent="t1"]'),
    ).not.toBeNull();
  });

  it("keeps the agent rail closed for a dense card that is not active", () => {
    render({
      dense: true,
      session: summary({ orchestration: orchestration() }),
    });
    expect(
      document.querySelector('[data-orchestration-agent="t1"]'),
    ).toBeNull();
  });
});
