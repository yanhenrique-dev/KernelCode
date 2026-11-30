// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFilePickerActions } from "./useFilePickerActions";

type Result = ReturnType<typeof useFilePickerActions>;
type Options = Parameters<typeof useFilePickerActions>[0];

let root: Root;
let container: HTMLDivElement;
let latest: Result | null = null;

function options(overrides: Partial<Options> = {}): Options {
  return {
    setSearchViewOpen: vi.fn(),
    setInboxViewOpen: vi.fn(),
    setNotesViewOpen: vi.fn(),
    setAutomationsViewOpen: vi.fn(),
    setSidebarTab: vi.fn(),
    openFilePicker: vi.fn(),
    openFilesSearch: vi.fn(),
    dirtyFilesRef: { current: new Set() },
    ...overrides,
  };
}

function Probe(props: Options) {
  latest = useFilePickerActions(props);
  return null;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  container.remove();
  latest = null;
});

describe("useFilePickerActions", () => {
  it("opens quick-open with an empty query after leaving app views", () => {
    const opts = options();
    act(() => root.render(createElement(Probe, opts)));
    act(() => latest?.onGoToFile());
    expect(opts.setSearchViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setInboxViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setNotesViewOpen).toHaveBeenCalledWith(false);
    expect(opts.setAutomationsViewOpen).toHaveBeenCalledWith(false);
    expect(opts.openFilePicker).toHaveBeenCalledWith("");
  });

  it("opens the command palette with its prefix", () => {
    const opts = options();
    act(() => root.render(createElement(Probe, opts)));
    act(() => latest?.onOpenCommandPalette());
    expect(opts.openFilePicker).toHaveBeenCalledWith(">");
  });

  it("opens the in-project file search on the files tab", () => {
    const opts = options();
    act(() => root.render(createElement(Probe, opts)));
    act(() => latest?.onFindInProject());
    expect(opts.setSidebarTab).toHaveBeenCalledWith("files");
    expect(opts.openFilesSearch).toHaveBeenCalledOnce();
  });
});
