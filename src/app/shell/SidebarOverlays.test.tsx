// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ExplorerMenuItem } from "../../features/files/ui/ExplorerMenu";
import type { SessionSidebarFilters } from "../../features/sessions/model/sessionFilters";
import { SidebarOverlays } from "./SidebarOverlays";

vi.mock("../../features/inbox/ui/InboxNotificationMenu", () => ({
  InboxNotificationMenu: ({
    x,
    y,
    projectPaths,
    onClose,
  }: {
    x: number;
    y: number;
    projectPaths: string[];
    onClose: () => void;
  }) => (
    <button
      data-testid="inbox-menu"
      data-pos={`${x},${y}`}
      data-projects={projectPaths.join("|")}
      onClick={onClose}
    />
  ),
}));

vi.mock("../../features/files/ui/ExplorerMenu", () => ({
  ExplorerMenu: ({
    x,
    y,
    items,
    ariaLabel,
    header,
    onPick,
    onClose,
  }: {
    x: number;
    y: number;
    items: { id?: string }[];
    ariaLabel: string;
    header?: React.ReactNode;
    onPick: (id: string) => void;
    onClose: () => void;
  }) => (
    <div data-testid="explorer-menu" data-pos={`${x},${y}`} data-label={ariaLabel}>
      {header}
      {items.map(({ id }) =>
        id ? (
          <button
            key={id}
            data-testid={`pick-${id}`}
            onClick={() => onPick(id)}
          />
        ) : null,
      )}
      <button data-testid="close-menu" onClick={onClose} />
    </div>
  ),
}));

vi.mock("../../features/sessions/ui/SessionFiltersMenu", () => ({
  SessionFiltersMenu: ({
    harnesses,
    onClose,
  }: {
    harnesses: string[];
    onClose: () => void;
  }) => (
    <button
      data-testid="filter-menu"
      data-harnesses={harnesses.join(",")}
      onClick={onClose}
    />
  ),
}));

vi.mock("../../features/sessions/ui/LinkSessionWorkItemDialog", () => ({
  LinkSessionWorkItemDialog: ({
    sessionTitle,
    onSave,
    onClose,
  }: {
    sessionTitle: string;
    onSave: () => void;
    onClose: () => void;
  }) => (
    <div data-testid="link-dialog" data-title={sessionTitle}>
      <button data-testid="save-link" onClick={onSave} />
      <button data-testid="close-link" onClick={onClose} />
    </div>
  ),
}));

vi.mock("./SidebarFolders", () => ({
  FolderColorSwatches: ({ colorIndex }: { colorIndex?: number }) => (
    <span data-testid="swatches" data-color={colorIndex} />
  ),
}));

let root: Root;
let container: HTMLDivElement;

const filters: SessionSidebarFilters = {
  showArchived: false,
  time: "all",
  hiddenHarnesses: [],
  status: { working: true, needsApproval: true, done: true },
};

const items: ExplorerMenuItem[] = [
  { kind: "item", id: "rename", label: "Rename" },
];

function makeProps(
  overrides: Partial<Parameters<typeof SidebarOverlays>[0]> = {},
) {
  return {
    insetInboxMenu: null,
    inboxProjectPaths: [],
    onOpenNotificationSettings: vi.fn(),
    onCloseInboxMenu: vi.fn(),
    sessionMenu: null,
    sessionMenuItems: items,
    sessionMenuLabel: "Session actions",
    onSessionMenuPick: vi.fn(),
    onCloseSessionMenu: vi.fn(),
    folderMenu: null,
    folderMenuItems: items,
    folderMenuLabel: "Folder actions",
    folder: undefined,
    onFolderColorChange: vi.fn(),
    onFolderCustomColorChange: vi.fn(),
    onFolderMenuPick: vi.fn(),
    onCloseFolderMenu: vi.fn(),
    filterMenu: null,
    sessionHarnesses: ["opencode"],
    sessionFilters: filters,
    onSessionFiltersChange: vi.fn(),
    onCloseFilterMenu: vi.fn(),
    linkingSession: null,
    linkingSessionTitle: "",
    onSaveLinkedWorkItem: vi.fn(),
    onCloseLinkDialog: vi.fn(),
    ...overrides,
  } satisfies Parameters<typeof SidebarOverlays>[0];
}

function mount(overrides: Partial<Parameters<typeof SidebarOverlays>[0]> = {}) {
  const props = makeProps(overrides);
  act(() => root.render(<SidebarOverlays {...props} />));
  return props;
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

describe("SidebarOverlays", () => {
  it("renders nothing when every surface is closed", () => {
    mount();
    expect(container.textContent).toBe("");
  });

  it("forwards the inbox menu and closes it", () => {
    const props = mount({
      insetInboxMenu: { x: 10, y: 20 },
      inboxProjectPaths: ["/a", "/b"],
    });

    const menu = container.querySelector('[data-testid="inbox-menu"]')!;
    expect(menu.getAttribute("data-pos")).toBe("10,20");
    expect(menu.getAttribute("data-projects")).toBe("/a|/b");
    act(() => (menu as HTMLButtonElement).click());
    expect(props.onCloseInboxMenu).toHaveBeenCalledOnce();
  });

  it("routes the session menu label and pick", () => {
    const props = mount({ sessionMenu: { x: 1, y: 2 } });

    const menu = container.querySelector('[data-testid="explorer-menu"]')!;
    expect(menu.getAttribute("data-label")).toBe("Session actions");
    act(() =>
      (
        container.querySelector('[data-testid="pick-rename"]') as HTMLButtonElement
      ).click(),
    );
    expect(props.onSessionMenuPick).toHaveBeenCalledWith("rename");
  });

  it("hangs the swatches on the folder menu", () => {
    mount({
      folderMenu: { x: 3, y: 4 },
      folderMenuLabel: "Folder actions",
      folder: {
        id: "f1",
        name: "Work",
        sessionIds: [],
        collapsed: false,
        colorIndex: 2,
      },
    });

    const menu = container.querySelector('[data-testid="explorer-menu"]')!;
    expect(menu.getAttribute("data-label")).toBe("Folder actions");
    expect(
      container.querySelector('[data-testid="swatches"]')?.getAttribute("data-color"),
    ).toBe("2");
  });

  it("renders the filter menu with its harnesses", () => {
    mount({ filterMenu: { x: 5, y: 6 } });

    expect(
      container
        .querySelector('[data-testid="filter-menu"]')!
        .getAttribute("data-harnesses"),
    ).toBe("opencode");
  });

  it("saves and closes the link dialog", () => {
    const props = mount({
      linkingSession: { id: "s1" },
      linkingSessionTitle: "Fix bug",
    });

    expect(
      container.querySelector('[data-testid="link-dialog"]')!.getAttribute("data-title"),
    ).toBe("Fix bug");
    act(() =>
      (
        container.querySelector('[data-testid="save-link"]') as HTMLButtonElement
      ).click(),
    );
    expect(props.onSaveLinkedWorkItem).toHaveBeenCalledOnce();
    act(() =>
      (
        container.querySelector('[data-testid="close-link"]') as HTMLButtonElement
      ).click(),
    );
    expect(props.onCloseLinkDialog).toHaveBeenCalledOnce();
  });
});
