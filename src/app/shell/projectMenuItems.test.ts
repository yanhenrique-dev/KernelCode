// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { saveLocale } from "../../shared/lib/locale";
import type { ExternalEditor } from "../../platform/tauri/fs";
import { projectMenuExtraItems, trNow } from "./projectMenuItems";
import type { ProjectGroup } from "../../features/projects/model/projectGroups";

const groups: ProjectGroup[] = [
  { id: "g1", name: "Work", collapsed: false },
  { id: "g2", name: "Personal", collapsed: false },
];

const editors: ExternalEditor[] = [
  { id: "code", name: "VS Code" },
  { id: "zed", name: "Zed" },
];

const base = {
  pinned: false,
  canRemove: false,
  canConfigureNotifications: false,
  notificationReady: true,
  externalEditors: editors,
  projectGroups: [],
  currentProjectGroupId: undefined,
  railOptions: true,
};

function ids(items: ReturnType<typeof projectMenuExtraItems>) {
  return items.map((item) => item.id);
}

beforeEach(() => {
  localStorage.clear();
  saveLocale("en");
});

describe("project menu extra items", () => {
  it("keeps background and reveal ahead of the editing rows", () => {
    const items = projectMenuExtraItems(base);
    expect(ids(items)).toEqual([
      "background",
      "project-group",
      "pin",
      "reveal",
      "external-editor",
      "notifications-mute",
    ]);
    expect(items.find((item) => item.id === "reveal")?.label).toBe(
      "Open Containing Folder",
    );
    expect(items.find((item) => item.id === "pin")?.label).toBe("Pin project");
    expect(
      items.find((item) => item.id === "external-editor")?.submenu,
    ).toEqual([
      { kind: "item", id: "external-editor:code", label: "VS Code" },
      { kind: "item", id: "external-editor:zed", label: "Zed" },
    ]);
  });

  it("drops group and pin rows where the rail is absent", () => {
    const items = projectMenuExtraItems({ ...base, railOptions: false });
    expect(ids(items)).toEqual([
      "background",
      "reveal",
      "external-editor",
      "notifications-mute",
    ]);
  });

  it("swaps pin for unpin and checks the current group", () => {
    const items = projectMenuExtraItems({
      ...base,
      pinned: true,
      projectGroups: groups,
      currentProjectGroupId: "g2",
    });
    expect(ids(items)).toContain("unpin");
    expect(ids(items)).not.toContain("pin");
    expect(items.find((item) => item.id === "project-group")?.submenu).toEqual([
      { kind: "item", id: "project-group:new", label: "New group…" },
      { kind: "sep" },
      {
        kind: "item",
        id: "project-group:g1",
        label: "Work",
        checked: false,
      },
      {
        kind: "item",
        id: "project-group:g2",
        label: "Personal",
        checked: true,
      },
      { kind: "sep" },
      {
        kind: "item",
        id: "project-group:none",
        label: "Ungrouped",
        checked: false,
      },
    ]);
  });

  it("describes editors while loading and when none are installed", () => {
    const loading = projectMenuExtraItems({
      ...base,
      externalEditors: null,
    });
    const loadingEditor = loading.find((item) => item.id === "external-editor");
    expect(loadingEditor?.disabled).toBe(true);
    expect(loadingEditor?.submenu).toEqual([
      {
        kind: "item",
        id: "external-editor:loading",
        label: "Looking for editors…",
        disabled: true,
      },
    ]);

    const empty = projectMenuExtraItems({ ...base, externalEditors: [] });
    const emptyEditor = empty.find((item) => item.id === "external-editor");
    expect(emptyEditor?.disabled).toBe(false);
    expect(emptyEditor?.submenu).toEqual([
      {
        kind: "item",
        id: "external-editor:none",
        label: "No supported editors found",
        disabled: true,
      },
    ]);
  });

  it("adds settings and destructive rows only when the host supports them", () => {
    const items = projectMenuExtraItems({
      ...base,
      canConfigureNotifications: true,
      canRemove: true,
      notificationReady: false,
    });
    expect(ids(items)).toContain("notifications-settings");
    const archive = items.find((item) => item.id === "archive");
    const remove = items.find((item) => item.id === "delete");
    expect(archive).toMatchObject({ sepBefore: true, label: "Archive" });
    expect(remove).toMatchObject({ danger: true, label: "Delete" });
    expect(
      items.find((item) => item.id === "notifications-mute")?.disabled,
    ).toBe(true);
    expect(
      items.find((item) => item.id === "notifications-mute")?.submenu?.length,
    ).toBeGreaterThan(0);
  });
});

describe("project menu translation helper", () => {
  it("reads the current locale on every call", () => {
    expect(trNow("shell.project.pin")).toBe("Pin project");
    saveLocale("pt-BR");
    expect(trNow("shell.project.pin")).toBe("Fixar projeto");
    saveLocale("en");
  });
});
