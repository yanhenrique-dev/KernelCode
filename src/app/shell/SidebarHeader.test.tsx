// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarHeader } from "./SidebarHeader";

vi.mock("./SidebarTabs", () => ({
  SidebarTabs: ({ className }: { className?: string }) => (
    <div data-testid="tabs" data-class={className ?? "default"} />
  ),
}));

vi.mock("./SidebarProjectRail", () => ({
  SidebarProjectPicker: ({ cwd, busy }: { cwd: string; busy: boolean }) => (
    <div
      data-testid="picker"
      data-cwd={cwd}
      data-busy={busy ? "true" : "false"}
    />
  ),
}));

vi.mock("./titleBarControls", () => ({
  DevModeSlot: () => <span data-testid="dev-slot" />,
  TabVisitNav: ({
    canGoBack,
    onTogglePanel,
  }: {
    canGoBack: boolean;
    onTogglePanel?: () => void;
  }) => (
    <button
      data-testid="visit-nav"
      data-back={canGoBack ? "true" : "false"}
      data-toggle={onTogglePanel ? "true" : "false"}
    />
  ),
}));

let root: Root;
let container: HTMLDivElement;

const tabs = {
  tabs: ["sessions", "files", "changes"] as const,
  activeTab: "sessions" as const,
  sortable: {
    setItemRef: vi.fn(),
    onItemPointerDown: vi.fn(),
    consumeClick: vi.fn(() => false),
  },
  changesLabel: "Changes",
  hasChangeStats: false,
  changeAdditions: 0,
  changeDeletions: 0,
  onPick: vi.fn(),
};

const picker = {
  cwd: "/project",
  recents: [],
  busy: true,
  onSelectProject: vi.fn(),
};

function makeProps(
  overrides: Partial<Parameters<typeof SidebarHeader>[0]> = {},
) {
  return {
    railVisible: false,
    inset: false,
    titleBarAbove: false,
    compactRailVisible: false,
    compactProjectRail: false,
    workspaceHeader: <div data-testid="workspace-header" />,
    tabs: tabs as never,
    picker: picker as never,
    canGoBack: false,
    canGoForward: false,
    onGoBack: vi.fn(),
    onGoForward: vi.fn(),
    onToggleProjectRail: vi.fn(),
    ...overrides,
  } satisfies Parameters<typeof SidebarHeader>[0];
}

function mount(overrides: Partial<Parameters<typeof SidebarHeader>[0]> = {}) {
  act(() => root.render(<SidebarHeader {...makeProps(overrides)} />));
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

describe("SidebarHeader", () => {
  it("shows the rail header and tabs without the picker", () => {
    mount({ railVisible: true });

    expect(container.querySelector('[data-testid="workspace-header"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="picker"]')).toBeNull();
    expect(container.querySelector('[data-testid="visit-nav"]')).toBeNull();
  });

  it("keeps the header but drops the tabs in the inset layout", () => {
    mount({ railVisible: true, inset: true });

    expect(container.querySelector('[data-testid="workspace-header"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs"]')).toBeNull();
  });

  it("shows the drag strip and picker in the compact shell", () => {
    mount();

    expect(container.querySelector('[data-testid="visit-nav"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="picker"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs"]')).not.toBeNull();
    expect(
      container.querySelector('[data-testid="picker"]')!.getAttribute("data-busy"),
    ).toBe("true");
  });

  it("hides the drag strip when the title bar spans the window", () => {
    mount({ titleBarAbove: true });

    expect(container.querySelector('[data-testid="visit-nav"]')).toBeNull();
    expect(container.querySelector('[data-testid="picker"]')).not.toBeNull();
  });

  it("hands the panel toggle only to a non-compact rail", () => {
    mount();
    expect(
      container.querySelector('[data-testid="visit-nav"]')!.getAttribute("data-toggle"),
    ).toBe("true");

    mount({ compactProjectRail: true });
    expect(
      container.querySelector('[data-testid="visit-nav"]')!.getAttribute("data-toggle"),
    ).toBe("false");
  });

  it("uses the headerless compact layout when the rail is compact", () => {
    mount({ compactRailVisible: true });

    expect(container.querySelector('[data-testid="workspace-header"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="picker"]')).toBeNull();
    expect(container.querySelector('[data-testid="tabs"]')).toBeNull();
  });
});
