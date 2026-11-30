// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  DockSide,
  ProjectTerminalDock,
} from "../../features/projects/model/projectTerminal";
import type { FilePaneTab } from "../../features/workspace/model/layout";
import { useProjectTerminalDock } from "./useProjectTerminalDock";

vi.mock("../../features/projects/model/projectTerminal", () => ({
  findProjectTerminal: (docks: ProjectTerminalDock[], projectPath: string) =>
    docks.find((dock) => dock.projectPath === projectPath),
  mapProjectTerminal: (
    docks: ProjectTerminalDock[],
    projectPath: string,
    fn: (dock: ProjectTerminalDock) => ProjectTerminalDock,
  ) =>
    docks.map((dock) => (dock.projectPath === projectPath ? fn(dock) : dock)),
  createProjectTerminal: (
    projectPath: string,
    file: FilePaneTab,
    side: DockSide,
  ) => ({
    projectPath,
    side,
    open: true,
    pane: { files: [file], activeFileId: file.id },
  }),
  addTerminalToDock: (dock: ProjectTerminalDock, file: FilePaneTab) => ({
    ...dock,
    pane: { ...dock.pane, files: [...dock.pane.files, file] },
  }),
  nextDockTerminalTitle: () => "Terminal 2",
  withDockOpen: (dock: ProjectTerminalDock, open: boolean) => ({ ...dock, open }),
  withDockSide: (dock: ProjectTerminalDock, side: DockSide) => ({ ...dock, side }),
  withDockSize: (dock: ProjectTerminalDock, size: number) => ({ ...dock, size }),
  selectDockTerminal: (dock: ProjectTerminalDock, fileId: string) => ({
    ...dock,
    pane: { ...dock.pane, activeFileId: fileId },
  }),
  reorderDockTerminals: (dock: ProjectTerminalDock, files: FilePaneTab[]) => ({
    ...dock,
    pane: { ...dock.pane, files },
  }),
  closeTerminalInDock: (dock: ProjectTerminalDock, fileId: string) => ({
    ...dock,
    pane: {
      ...dock.pane,
      files: dock.pane.files.filter((file: FilePaneTab) => file.id !== fileId),
    },
  }),
}));

vi.mock("../../features/terminal/model/terminalClose", () => ({
  confirmCloseTerminal: vi.fn(() => Promise.resolve(true)),
  confirmCloseTerminals: vi.fn(() => Promise.resolve(true)),
}));

vi.mock("../../features/projects/model/recents", () => ({
  isLocalProject: () => true,
}));

vi.mock("../../features/workspace/model/layout", () => ({
  newTerminalFile: (cwd: string) => ({ id: `file:${cwd}` }),
}));

type Api = ReturnType<typeof useProjectTerminalDock>;
type Options = Parameters<typeof useProjectTerminalDock>[0];

let root: Root;
let container: HTMLDivElement;

function dock(overrides: Partial<ProjectTerminalDock> = {}) {
  return {
    projectPath: "/project",
    open: true,
    side: "bottom",
    pane: {
      files: [{ id: "file-1" }, { id: "file-2" }],
      activeFileId: "file-1",
    },
    ...overrides,
  } as unknown as ProjectTerminalDock;
}

function makeOptions(overrides: Partial<Options> = {}) {
  const projectTerminalsRef = { current: [] as ProjectTerminalDock[] };
  const defaults = {
    projectCwd: "/project",
    projectCwdRef: { current: "/project" },
    projectTerminalsRef,
    setProjectTerminals: vi.fn(),
    setProjectTerminalFocused: vi.fn(),
    setComposerFocused: vi.fn(),
    lastDockSideRef: { current: null },
    terminalCwd: "/terminal",
    setLastDockSide: vi.fn(),
    leaveCoveringMono: vi.fn(),
  } satisfies Options;
  return Object.assign(defaults, overrides);
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useProjectTerminalDock(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

/** Apply the last functional update `setProjectTerminals` received. */
function applyLastUpdate(
  setter: (...args: unknown[]) => unknown,
  previous: ProjectTerminalDock[],
) {
  const update = vi.mocked(setter).mock.calls.at(-1)?.[0] as (
    docks: ProjectTerminalDock[],
  ) => ProjectTerminalDock[];
  return update(previous);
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
  vi.clearAllMocks();
});

describe("useProjectTerminalDock", () => {
  it("creates a dock on the first open and focuses it", () => {
    const options = makeOptions();
    const get = mount(options);
    expect(get().openProjectTerminal("/work")).toBe(true);
    const docks = applyLastUpdate(options.setProjectTerminals, []);
    expect(docks[0]).toMatchObject({ projectPath: "/project", open: true });
    expect(options.setProjectTerminalFocused).toHaveBeenCalledWith(true);
    expect(options.setComposerFocused).toHaveBeenCalledWith(false);
  });

  it("toggles the dock and clears focus when closing", () => {
    const existing = dock({ open: true });
    const options = makeOptions({
      projectTerminalsRef: { current: [existing] },
    });
    const get = mount(options);
    get().onToggleProjectTerminal();
    const docks = applyLastUpdate(options.setProjectTerminals, [existing]);
    expect(docks[0].open).toBe(false);
    expect(options.setProjectTerminalFocused).toHaveBeenCalledWith(false);
    expect(options.leaveCoveringMono).toHaveBeenCalled();
  });

  it("selects and reorders terminals", () => {
    const existing = dock();
    const options = makeOptions({
      projectTerminalsRef: { current: [existing] },
    });
    const get = mount(options);
    get().onSelectProjectTerminal("file-2");
    let docks = applyLastUpdate(options.setProjectTerminals, [existing]);
    expect(docks[0].pane.activeFileId).toBe("file-2");
    expect(options.setProjectTerminalFocused).toHaveBeenCalledWith(true);

    get().onReorderProjectTerminals(["file-2", "file-1"]);
    docks = applyLastUpdate(options.setProjectTerminals, [existing]);
    expect(docks[0].pane.files.map((file) => file.id)).toEqual([
      "file-2",
      "file-1",
    ]);
  });

  it("closes one terminal after confirmation", async () => {
    const existing = dock();
    const options = makeOptions({
      projectTerminalsRef: { current: [existing] },
    });
    const get = mount(options);
    get().onCloseProjectTerminal("file-1");
    await act(async () => {});
    const docks = applyLastUpdate(options.setProjectTerminals, [existing]);
    expect(docks[0].pane.files.map((file) => file.id)).toEqual(["file-2"]);
  });

  it("closes the other terminals in the dock", async () => {
    const existing = dock();
    const options = makeOptions({
      projectTerminalsRef: { current: [existing] },
    });
    const get = mount(options);
    get().onCloseOtherProjectTerminals("file-1");
    await act(async () => {});
    const docks = applyLastUpdate(options.setProjectTerminals, [existing]);
    expect(docks[0].pane.files.map((file) => file.id)).toEqual(["file-1"]);
    expect(docks[0].pane.activeFileId).toBe("file-1");
  });
});
