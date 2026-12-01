// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocale } from "../../shared/lib/locale";
import { projectKey } from "../../shared/lib/paths";
import {
  loadPinnedProjects,
  savePinnedProjects,
} from "../../features/projects/model/recents";
import {
  loadProjectGroupAssignments,
  loadProjectGroups,
  projectGroupIdForPath,
  saveProjectGroups,
} from "../../features/projects/model/projectGroups";
import { knownNotificationProject } from "../../features/notifications/model/notificationProjects";
import { loadNotificationPreferences } from "../../features/notifications/model/notificationPreferences";
import { useProjectMenu } from "./useProjectMenu";

const fs = vi.hoisted(() => ({
  listExternalEditors: vi.fn(),
  openInExternalEditor: vi.fn(),
  revealPath: vi.fn(),
}));

vi.mock("../../platform/tauri/fs", () => fs);

type MockItem = {
  id?: string;
  kind?: string;
  label?: string;
  disabled?: boolean;
  submenu?: MockItem[];
};

type MockMenuProps = {
  groupId: string;
  label: string;
  extraItems?: MockItem[];
  leadingAction?: { id: string; description?: string };
  footer?: ReactNode;
  onExtraPick?: (id: string) => void | boolean;
  onClose: () => void;
};

function extraPick(props: MockMenuProps, id: string) {
  if (props.onExtraPick?.(id) !== false) props.onClose();
}

function renderItems(props: MockMenuProps, items: MockItem[] | undefined) {
  return items?.map((item) => {
    if (!item.id) return null;
    return (
      <div key={item.id}>
        <button
          data-testid={`item-${item.id}`}
          disabled={item.disabled}
          onClick={() => extraPick(props, item.id!)}
        >
          {item.label ?? item.id}
        </button>
        {renderItems(props, item.submenu)}
      </div>
    );
  });
}

vi.mock("../../features/workspace/ui/TabGroupMenu", () => ({
  TabGroupMenu: (props: MockMenuProps) => (
    <div
      data-testid="tab-group-menu"
      data-group-id={props.groupId}
      data-label={props.label}
      data-leading={props.leadingAction?.id ?? ""}
    >
      <div data-testid="menu-footer">{props.footer}</div>
      {props.leadingAction ? (
        <button
          data-testid="leading-pick"
          onClick={() => extraPick(props, props.leadingAction!.id)}
        >
          {props.leadingAction.id}
        </button>
      ) : null}
      {renderItems(props, props.extraItems)}
      <button data-testid="menu-close" onClick={props.onClose} />
    </div>
  ),
}));

vi.mock("../../shared/ui/Popover", () => ({
  Popover: ({
    open,
    children,
    onDismiss,
  }: {
    open: boolean;
    children?: ReactNode;
    onDismiss?: () => void;
  }) =>
    open ? (
      <div data-testid="popover">
        <button data-testid="popover-dismiss" onClick={onDismiss} />
        {children}
      </div>
    ) : null,
}));

vi.mock("../../features/projects/ui/RemoveProjectDialog", () => ({
  RemoveProjectDialog: ({
    name,
    path,
    onConfirm,
    onCancel,
  }: {
    name: string;
    path: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) => (
    <div data-testid="remove-dialog" data-name={name} data-path={path}>
      <button data-testid="confirm-remove" onClick={onConfirm} />
      <button data-testid="cancel-remove" onClick={onCancel} />
    </div>
  ),
}));

vi.mock("../../features/projects/ui/ProjectBackgroundDialog", () => ({
  ProjectBackgroundDialog: ({
    project,
    name,
    onClose,
  }: {
    project: string;
    name: string;
    onClose: () => void;
  }) => (
    <div
      data-testid="background-dialog"
      data-project={project}
      data-name={name}
    >
      <button data-testid="close-background" onClick={onClose} />
    </div>
  ),
}));

vi.mock("../../features/notifications/ui/NotificationMuteDatePicker", () => ({
  NotificationMuteDatePicker: ({
    projectIds,
    onChanged,
    onCancel,
  }: {
    projectIds: string[];
    onChanged: () => void;
    onCancel: () => void;
  }) => (
    <div data-testid="mute-picker" data-projects={projectIds.join(",")}>
      <button data-testid="mute-changed" onClick={onChanged} />
      <button data-testid="mute-cancel" onClick={onCancel} />
    </div>
  ),
}));

const PATH = "/work/alpha";
const GROUP_ID = "group-1";

let container: HTMLDivElement;
let trigger: HTMLButtonElement;
let root: Root;
let options: Parameters<typeof useProjectMenu>[0];

function button(testId: string) {
  const element = container.querySelector<HTMLButtonElement>(
    `[data-testid="${testId}"]`,
  );
  if (!element) throw new Error(`missing ${testId}`);
  return element;
}

async function renderMenu() {
  let value!: ReturnType<typeof useProjectMenu>;
  function Probe() {
    value = useProjectMenu(options);
    return createElement("div", null, value.element);
  }
  await act(async () => {
    root.render(createElement(Probe));
  });
  await act(async () => {});
  return () => value;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  fs.listExternalEditors
    .mockReset()
    .mockResolvedValue([{ id: "code", name: "VS Code" }]);
  fs.openInExternalEditor.mockReset().mockResolvedValue(undefined);
  fs.revealPath.mockReset().mockResolvedValue(undefined);
  trigger = document.createElement("button");
  trigger.textContent = "trigger";
  document.body.append(trigger);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  options = {
    onRemoveProject: vi.fn(),
    onOpenNotificationSettings: vi.fn(),
    onOpen: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  trigger.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useProjectMenu", () => {
  it("opens at the click point and refocuses the trigger when closed", async () => {
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().open(PATH, 12, 34));

    expect(options.onOpen).toHaveBeenCalledTimes(1);
    expect(hook().isOpen).toBe(true);
    expect(hook().isActive).toBe(true);
    const menu = container.querySelector<HTMLElement>(
      '[data-testid="tab-group-menu"]',
    );
    expect(menu?.dataset.groupId).toBe(projectKey(PATH));
    expect(menu?.dataset.label).toBe("alpha");

    act(() => button("menu-close").click());

    expect(hook().isOpen).toBe(false);
    expect(hook().isActive).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("runs the project row actions and lets the menu close itself", async () => {
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-pin").click());
    expect(loadPinnedProjects()).toContain(PATH);
    expect(hook().isOpen).toBe(false);

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-reveal").click());
    expect(fs.revealPath).toHaveBeenCalledWith(PATH);

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-archive").click());
    expect(options.onRemoveProject).toHaveBeenCalledWith(PATH, {
      purgeData: false,
    });
  });

  it("opens an installed editor and closes after the write resolves", async () => {
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-external-editor:code").click());

    expect(fs.openInExternalEditor).toHaveBeenCalledWith("code", PATH);
    expect(hook().isOpen).toBe(true);

    await act(async () => {});

    expect(hook().isOpen).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("confirms project deletion through the dialog", async () => {
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-delete").click());

    const dialog = container.querySelector<HTMLElement>(
      '[data-testid="remove-dialog"]',
    );
    expect(dialog?.dataset.name).toBe("alpha");
    expect(dialog?.dataset.path).toBe(PATH);
    expect(hook().isActive).toBe(true);

    act(() => button("confirm-remove").click());

    expect(options.onRemoveProject).toHaveBeenCalledWith(PATH, {
      purgeData: true,
    });
    expect(hook().isActive).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("opens and closes the background dialog", async () => {
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-background").click());

    const dialog = container.querySelector<HTMLElement>(
      '[data-testid="background-dialog"]',
    );
    expect(dialog?.dataset.project).toBe(projectKey(PATH));
    expect(dialog?.dataset.name).toBe("alpha");

    act(() => button("close-background").click());

    expect(hook().isActive).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("opens the custom mute picker and closes it back to the trigger", async () => {
    const hook = await renderMenu();
    trigger.focus();
    const notificationProject = knownNotificationProject(PATH);
    expect(notificationProject).toBeDefined();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-mute:custom").click());

    expect(hook().isOpen).toBe(false);
    expect(hook().isActive).toBe(true);
    expect(
      container.querySelector<HTMLElement>('[data-testid="mute-picker"]')
        ?.dataset.projects,
    ).toBe(notificationProject?.id);

    act(() => button("mute-changed").click());

    expect(hook().isActive).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("writes a mute preference from the notification rows", async () => {
    const hook = await renderMenu();
    const notificationProject = knownNotificationProject(PATH);
    expect(notificationProject).toBeDefined();

    act(() => hook().open(PATH, 0, 0));
    act(() => button("item-mute:indefinite").click());

    expect(
      loadNotificationPreferences()[notificationProject!.id]?.mutedUntil,
    ).toBeNull();
    expect(hook().isOpen).toBe(false);
  });

  it("creates a group, assigns the project and opens its menu", async () => {
    const hook = await renderMenu();

    act(() => hook().createGroup(7, 8, PATH));

    const groups = loadProjectGroups();
    expect(groups).toHaveLength(1);
    expect(projectGroupIdForPath(PATH, loadProjectGroupAssignments())).toBe(
      groups[0].id,
    );
    const menu = container.querySelector<HTMLElement>(
      '[data-testid="tab-group-menu"]',
    );
    expect(menu?.dataset.groupId).toBe(groups[0].id);
    expect(menu?.dataset.label).toBe(groups[0].name);
  });

  it("opens a group menu and deletes the group from its row", async () => {
    saveProjectGroups([{ id: GROUP_ID, name: "Work", collapsed: false }]);
    const hook = await renderMenu();
    trigger.focus();

    act(() => hook().openGroupMenu(GROUP_ID, 5, 6));

    expect(options.onOpen).toHaveBeenCalledTimes(1);
    const menu = container.querySelector<HTMLElement>(
      '[data-testid="tab-group-menu"]',
    );
    expect(menu?.dataset.groupId).toBe(GROUP_ID);
    expect(menu?.dataset.label).toBe("Work");

    act(() => button("item-delete-project-group").click());

    expect(loadProjectGroups()).toEqual([]);
    expect(hook().isActive).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("dismisses every surface at once", async () => {
    saveProjectGroups([{ id: GROUP_ID, name: "Work", collapsed: false }]);
    const hook = await renderMenu();

    act(() => hook().openGroupMenu(GROUP_ID, 0, 0));
    act(() => hook().dismiss());

    expect(hook().isActive).toBe(false);
  });

  it("keeps a prior pin when the rail is off and still reveals", async () => {
    savePinnedProjects([PATH]);
    options.railOptions = false;
    const hook = await renderMenu();

    act(() => hook().open(PATH, 0, 0));

    expect(container.querySelector('[data-testid="item-pin"]')).toBeNull();
    expect(container.querySelector('[data-testid="item-unpin"]')).toBeNull();
    act(() => button("item-reveal").click());
    expect(fs.revealPath).toHaveBeenCalledWith(PATH);
  });
});
