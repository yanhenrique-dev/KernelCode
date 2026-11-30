// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarRails } from "./SidebarRails";

vi.mock("./SidebarProjectRail", () => ({
  CompactProjectRail: ({
    cwd,
    busy,
    monoViewActive,
  }: {
    cwd: string;
    busy: boolean;
    monoViewActive?: boolean;
  }) => (
    <div
      data-testid="compact-rail"
      data-cwd={cwd}
      data-busy={busy ? "true" : "false"}
      data-mono={monoViewActive ? "true" : "false"}
    />
  ),
}));

vi.mock("./ProjectRail", () => ({
  ProjectRail: ({
    cwd,
    visible,
    headerless,
    sharedWidth,
  }: {
    cwd: string;
    visible: boolean;
    headerless?: boolean;
    sharedWidth?: { width: number };
  }) => (
    <div
      data-testid="project-rail"
      data-cwd={cwd}
      data-visible={visible ? "true" : "false"}
      data-headerless={headerless ? "true" : "false"}
      data-width={sharedWidth?.width}
    />
  ),
}));

let root: Root;
let container: HTMLDivElement;

const baseProps: Parameters<typeof SidebarRails>[0] = {
  compactVisible: false,
  projectMounted: false,
  projectVisible: false,
  inset: false,
  sharedWidth: undefined,
  cwd: "/project",
  recents: [],
  busyProjectPaths: new Set(["/project"]),
  visibleTabs: ["sessions", "files"],
  tab: "sessions",
  panelOpen: true,
  changesLabel: "Changes",
  changeAdditions: 0,
  changeDeletions: 0,
  hasChanges: false,
  hasUnseenFinished: false,
  inboxUnseen: false,
  onSelectProject: vi.fn(),
  onOpenProject: vi.fn(),
  onRemoveProject: vi.fn(),
  onCompactTabPick: vi.fn(),
  onSearch: vi.fn(),
  searchActive: false,
  onOpenInbox: vi.fn(),
  inboxActive: false,
  onOpenNotificationSettings: vi.fn(),
  notesEnabled: true,
  onOpenNotes: vi.fn(),
  notesActive: false,
  onOpenAutomations: vi.fn(),
  automationsActive: false,
  onOpenSettings: vi.fn(),
  onToggleProjectRail: vi.fn(),
  onGoBack: vi.fn(),
  onGoForward: vi.fn(),
  canGoBack: false,
  canGoForward: false,
  titleBarAbove: false,
  railMonos: undefined,
  monoViewActive: false,
  liveAgents: [],
  activeSessionId: undefined,
  onSelectAgent: vi.fn(),
  settingsOpen: false,
  settingsSection: "general",
  onSelectSettingsSection: vi.fn(),
  onCloseSettings: vi.fn(),
  updateNotice: null,
  onOpenWhatsNew: vi.fn(),
  onDismissUpdate: vi.fn(),
};

function mount(overrides: Partial<typeof baseProps> = {}) {
  act(() => root.render(<SidebarRails {...baseProps} {...overrides} />));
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

describe("SidebarRails", () => {
  it("renders the compact rail with its project busy state", () => {
    mount({ compactVisible: true });

    const compact = container.querySelector('[data-testid="compact-rail"]')!;
    expect(compact.getAttribute("data-cwd")).toBe("/project");
    expect(compact.getAttribute("data-busy")).toBe("true");
    expect(container.querySelector('[data-testid="project-rail"]')).toBeNull();
  });

  it("renders the project rail only when mounted and navigable", () => {
    mount({ projectMounted: true, projectVisible: true });
    expect(
      container.querySelector('[data-testid="project-rail"]'),
    ).not.toBeNull();

    mount({ projectMounted: true, onSelectProject: undefined });
    expect(container.querySelector('[data-testid="project-rail"]')).toBeNull();
  });

  it("passes the shared width to the project rail only when inset", () => {
    mount({
      projectMounted: true,
      inset: true,
      sharedWidth: {
        width: 280,
        min: 260,
        max: () => 560,
        onCommit: () => {},
      },
    });
    expect(
      container
        .querySelector('[data-testid="project-rail"]')!
        .getAttribute("data-width"),
    ).toBe("280");

    mount({
      projectMounted: true,
      inset: false,
      sharedWidth: {
        width: 280,
        min: 260,
        max: () => 560,
        onCommit: () => {},
      },
    });
    expect(
      container
        .querySelector('[data-testid="project-rail"]')!
        .getAttribute("data-width"),
    ).toBeNull();
  });
});
