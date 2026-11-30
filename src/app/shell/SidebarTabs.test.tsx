// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarTabs } from "./SidebarTabs";

let root: Root;
let container: HTMLDivElement;

function sortable(consumeClick = false) {
  return {
    setItemRef: vi.fn(),
    onItemPointerDown: vi.fn(),
    consumeClick: vi.fn(() => consumeClick),
  };
}

function mount(props: Partial<Parameters<typeof SidebarTabs>[0]> = {}) {
  act(() =>
    root.render(
      <SidebarTabs
        tabs={["sessions", "files", "changes"]}
        activeTab="sessions"
        sortable={sortable()}
        changesLabel="Changes +2 -1"
        hasChangeStats={false}
        changeAdditions={2}
        changeDeletions={1}
        onPick={vi.fn()}
        {...props}
      />,
    ),
  );
}

function tab(container: HTMLElement, name: string) {
  return [...container.querySelectorAll('[role="tab"]')].find(
    (element) => element.textContent?.includes(name),
  ) as HTMLButtonElement;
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

describe("SidebarTabs", () => {
  it("marks the active tab and picks another on click", () => {
    const onPick = vi.fn();
    mount({ onPick });

    expect(tab(container, "Sessions").getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(tab(container, "Explorer").getAttribute("aria-selected")).toBe(
      "false",
    );

    act(() => tab(container, "Explorer").click());

    expect(onPick).toHaveBeenCalledWith("files");
  });

  it("swallows the click that ends a reorder drag", () => {
    const onPick = vi.fn();
    mount({ onPick, sortable: sortable(true) });

    act(() => tab(container, "Explorer").click());

    expect(onPick).not.toHaveBeenCalled();
  });

  it("shows the diff stat on the changes tab when there are changes", () => {
    mount({ hasChangeStats: true });

    const changes = tab(container, "+2");
    expect(changes.getAttribute("aria-label")).toBe("Changes +2 -1");
  });
});
