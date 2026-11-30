// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarFooter } from "./SidebarFooter";

vi.mock("../../features/sessions/ui/LiveAgentsPreview", () => ({
  LiveAgentsPreview: ({ bottomSpacing }: { bottomSpacing?: boolean }) => (
    <div data-testid="live-agents" data-spacing={bottomSpacing ? "true" : "false"} />
  ),
}));

vi.mock("./SidebarUpdate", () => ({
  SidebarUpdateFooter: () => <div data-testid="update-footer" />,
}));

vi.mock("./RailAction", () => ({
  RailAction: ({ label }: { label: string }) => (
    <button data-testid="settings-action" data-label={label} />
  ),
}));

vi.mock("./SidebarProjectSpaces", () => ({
  ProjectSpacesBar: ({ cwd }: { cwd: string }) => (
    <div data-testid="spaces" data-cwd={cwd} />
  ),
}));

let root: Root;
let container: HTMLDivElement;

function makeProps(
  overrides: Partial<Parameters<typeof SidebarFooter>[0]> = {},
) {
  return {
    show: true,
    liveAgents: [],
    activeSessionId: undefined,
    onSelectAgent: vi.fn(),
    compactRailVisible: false,
    updateNotice: null,
    onOpenWhatsNew: vi.fn(),
    onDismissUpdate: vi.fn(),
    inset: false,
    inProject: true,
    compactProjectRail: false,
    onOpenSettings: vi.fn(),
    spaces: null,
    ...overrides,
  } satisfies Parameters<typeof SidebarFooter>[0];
}

function mount(overrides: Partial<Parameters<typeof SidebarFooter>[0]> = {}) {
  act(() => root.render(<SidebarFooter {...makeProps(overrides)} />));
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

describe("SidebarFooter", () => {
  it("renders nothing when the footer is hidden", () => {
    mount({ show: false });
    expect(container.textContent).toBe("");
  });

  it("shows the live agents, update notice and settings", () => {
    mount();

    expect(container.querySelector('[data-testid="live-agents"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="update-footer"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="settings-action"]')).not.toBeNull();
    expect(
      container.querySelector('[data-testid="live-agents"]')!.getAttribute("data-spacing"),
    ).toBe("false");
  });

  it("hides settings when the compact rail carries it", () => {
    mount({ compactProjectRail: true });
    expect(container.querySelector('[data-testid="settings-action"]')).toBeNull();
  });

  it("hides settings in an inset project", () => {
    mount({ inset: true, inProject: true });
    expect(container.querySelector('[data-testid="settings-action"]')).toBeNull();

    mount({ inset: true, inProject: false });
    expect(container.querySelector('[data-testid="settings-action"]')).not.toBeNull();
  });

  it("shows the project spaces bar below the footer", () => {
    mount({
      spaces: {
        projects: [],
        cwd: "/project",
        busyProjectPaths: new Set(),
        onSelectProject: vi.fn(),
        onProjectContextMenu: vi.fn(),
      },
    });

    expect(
      container.querySelector('[data-testid="spaces"]')!.getAttribute("data-cwd"),
    ).toBe("/project");
  });
});
