// @vitest-environment happy-dom
import { act, createElement, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionSummary } from "../../features/sessions/data/sessionStore";
import type { SessionFolder } from "../../features/sessions/model/sessionFolders";

vi.mock("../../features/sessions/model/sessionFolders", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../features/sessions/model/sessionFolders")
    >();
  return {
    ...actual,
    loadSessionFolders: vi.fn(),
    saveSessionFolders: vi.fn(),
    subscribeSessionFolders: vi.fn(() => () => undefined),
    loadPinnedSessionsCollapsed: vi.fn(() => false),
    loadReminderSessionsCollapsed: vi.fn(() => false),
  };
});

import {
  loadSessionFolders,
  saveSessionFolders,
} from "../../features/sessions/model/sessionFolders";
import { useSidebarSessionFolders } from "./useSidebarSessionFolders";

const folder = (id: string, sessionIds: string[]): SessionFolder => ({
  id,
  name: id,
  sessionIds,
  collapsed: false,
});

const summary = (id: string): SessionSummary =>
  ({ id }) as unknown as SessionSummary;

const FOLDERS: Record<string, SessionFolder[]> = {
  "/a": [folder("a-only", ["a-1"])],
  "/b": [folder("b-only", ["b-1"])],
  "/c": [folder("c-live", ["c-1"]), folder("c-stale", ["gone"])],
};

const noop = () => undefined;

function Harness({
  cwd,
  sessions,
}: {
  cwd: string;
  sessions: SessionSummary[];
}) {
  const [folders, setFolders] = useState<SessionFolder[]>(() =>
    loadSessionFolders(cwd),
  );
  const pendingFolderSessionIds = useRef(new Set<string>());
  useSidebarSessionFolders({
    cwd,
    projectSessions: sessions,
    openSessions: [],
    pending: false,
    status: "ready",
    remoteProject: false,
    remoteLoaded: true,
    sessionFolders: folders,
    setSessionFolders: setFolders,
    setPinnedSessionsCollapsed: noop,
    setReminderSessionsCollapsed: noop,
    setRenamingFolderId: noop,
    setFolderMenu: noop,
    setSessionDrop: noop,
    pendingFolderSessionIds,
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;

function mount(props: { cwd: string; sessions: SessionSummary[] }) {
  act(() => root.render(createElement(Harness, props)));
  return (next: { cwd: string; sessions: SessionSummary[] }) =>
    act(() => root.render(createElement(Harness, next)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(loadSessionFolders).mockImplementation(
    (cwd: string) => FOLDERS[cwd] ?? [],
  );
  vi.mocked(saveSessionFolders).mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useSidebarSessionFolders", () => {
  it("does not persist the previous project's folders under the new cwd", () => {
    const rerender = mount({ cwd: "/a", sessions: [summary("a-1")] });
    expect(saveSessionFolders).not.toHaveBeenCalled();

    // Same commit as a project switch: cwd already moved, the folder state
    // still belongs to the previous project.
    rerender({ cwd: "/b", sessions: [summary("b-1")] });

    expect(saveSessionFolders).not.toHaveBeenCalled();
  });

  it("still prunes folders whose sessions left the project", () => {
    mount({ cwd: "/c", sessions: [summary("c-1")] });

    expect(saveSessionFolders).toHaveBeenCalledWith("/c", [
      folder("c-live", ["c-1"]),
    ]);
  });
});
