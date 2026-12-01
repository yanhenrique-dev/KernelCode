// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FilePaneTab } from "../model/layout";
import {
  newAgentTab,
  newFileTab,
  newPlanTab,
  newTerminalFile,
} from "../model/layout";
import { SurfaceTabs, surfaceTabPresentation } from "./SurfaceTabs";

const actions = vi.hoisted(() => ({
  copyText: vi.fn(async () => {}),
  openPathWithDefaultApp: vi.fn(async () => {}),
  revealPath: vi.fn(async () => {}),
}));

vi.mock("../../../platform/tauri/clipboard", () => ({
  copyText: actions.copyText,
}));

vi.mock("../../../platform/tauri/fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../platform/tauri/fs")>()),
  openPathWithDefaultApp: actions.openPathWithDefaultApp,
  revealPath: actions.revealPath,
}));

vi.mock("../../files/ui/FileTypeIcon", () => ({
  FileTypeIcon: ({ name }: { name: string }) =>
    createElement("span", { "data-icon": name }),
}));

let container: HTMLDivElement;
let root: Root;
let props: ComponentProps<typeof SurfaceTabs>;

const files: FilePaneTab[] = [
  { id: "first", path: "/repo/README.md", cwd: "/repo" },
  { id: "second", path: "/repo/src/app.ts", cwd: "/repo" },
];

function render() {
  act(() => root.render(createElement(SurfaceTabs, props)));
}

function pointerDown(target: Element, button = 0) {
  const event = new PointerEvent("pointerdown", {
    bubbles: true,
    cancelable: true,
    button,
  });
  act(() => target.dispatchEvent(event));
  return event;
}

async function pick(label: string) {
  const tab = container.querySelector<HTMLButtonElement>(
    '[role="tab"][title="/repo/src/app.ts"]',
  )!;
  act(() => {
    tab.parentElement!.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: 100,
        clientY: 80,
      }),
    );
  });
  const menu = document.querySelector<HTMLElement>(
    '[role="menu"][aria-label="File tab actions"]',
  )!;
  const item = Array.from(
    menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ).find((button) => button.textContent === label)!;
  await act(async () => item.click());
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(
    () => {},
  );
  props = {
    files,
    activeFileId: "first",
    dirtyFileIds: new Set(),
    fileErrorCounts: new Map(),
    onSelectFile: vi.fn(),
    onCloseFile: vi.fn(),
    onCloseOtherFiles: vi.fn(),
    onPinFile: vi.fn(),
    onReorder: vi.fn(),
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  render();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("surface tab presentation edge cases", () => {
  it("labels plans, terminals, agents, review files, and plain files", () => {
    expect(
      surfaceTabPresentation(newPlanTab("session", "block", "", "/repo")),
    ).toEqual({
      name: "Plan",
      label: "Plan",
      iconName: "plan.md",
      tooltip: "Plan",
    });
    expect(
      surfaceTabPresentation(newTerminalFile("/repo", "vite")),
    ).toEqual({
      name: "vite",
      label: "vite",
      iconName: "vite",
      tooltip: "vite — /repo",
    });
    expect(
      surfaceTabPresentation(
        newAgentTab("Worker", "/repo", {
          sessionId: "session",
          leadId: "lead",
          harness: "opencode",
        }),
      ),
    ).toEqual({
      name: "Worker",
      label: "Worker",
      iconName: "AGENT",
      tooltip: "Worker — orchestration agent",
    });
    expect(
      surfaceTabPresentation(newFileTab("/repo/src/app.ts", "/repo", true)),
    ).toEqual({
      name: "app.ts",
      label: "app.ts (Working Tree)",
      iconName: "app.ts",
      tooltip: "/repo/src/app.ts (Working Tree)",
    });
    expect(
      surfaceTabPresentation(newFileTab("/repo/src/app.ts", "/repo")),
    ).toEqual({
      name: "app.ts",
      label: "app.ts",
      iconName: "app.ts",
      tooltip: "/repo/src/app.ts",
    });
  });
});

describe("surface tab DOM invariants", () => {
  it("keeps the tablist label and places trailing content after it", () => {
    props = {
      ...props,
      label: "Open editors",
      trailing: createElement("span", { "data-trailing": "true" }, "tail"),
    };
    render();
    const tablist = container.querySelector('[role="tablist"]')!;
    expect(tablist.getAttribute("aria-label")).toBe("Open editors");
    const rootChildren = Array.from(container.firstElementChild!.children);
    const trail = rootChildren.find((child) =>
      child.hasAttribute("data-trailing"),
    )!;
    expect(rootChildren.indexOf(tablist)).toBeLessThan(
      rootChildren.indexOf(trail),
    );
  });

  it("exposes a pane drag handle and drop zone when pane dragging is enabled", () => {
    const onPaneDragStart = vi.fn();
    props = { ...props, onPaneDragStart };
    render();
    const handle = container.querySelector<HTMLElement>(
      '[role="button"][aria-label="Drag to reorder pane"]',
    )!;
    const event = pointerDown(handle);
    expect(event.defaultPrevented).toBe(true);
    expect(onPaneDragStart).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
    );

    act(() => onPaneDragStart.mockClear());
    pointerDown(handle, 2);
    expect(onPaneDragStart).not.toHaveBeenCalled();
    const tablist = container.querySelector('[role="tablist"]')!;
    expect(tablist.querySelectorAll(".cursor-grab")).toHaveLength(2);
  });

  it("shows preview, problem, dirty, and pin state on the tab", () => {
    props = {
      ...props,
      files: [{ ...files[0]!, preview: true }, files[1]!],
      dirtyFileIds: new Set(["first"]),
      fileErrorCounts: new Map([["first", 2]]),
    };
    render();
    const tab = container.querySelector<HTMLButtonElement>(
      '[role="tab"][title="/repo/README.md — 2 problems"]',
    )!;
    expect(tab).not.toBeNull();
    const label = tab.querySelector(".tab-label")!;
    expect(label.className).toContain("italic");
    expect(label.className).toContain("text-red-400");

    const dirty = tab.querySelector('[title="Unsaved changes"]')!;
    expect(dirty.getAttribute("aria-label")).toBe("Unsaved changes");

    act(() => tab.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(props.onPinFile).toHaveBeenCalledExactlyOnceWith("first");
  });

  it("reports a failed file action with the action error message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    actions.copyText.mockRejectedValueOnce("clipboard denied");

    await pick("Copy Path");

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Could not complete the file action: clipboard denied",
    );
  });
});
