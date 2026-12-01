// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  projectFiles,
  loadProjectFiles,
  peekProjectFiles,
  rankProjectFiles,
  recentOpenedFiles,
  rememberOpenedFile,
} = vi.hoisted(() => {
  const projectFiles = [
    { path: "/repo/src/App.tsx", relative: "src/App.tsx", name: "App.tsx" },
    { path: "/repo/README.md", relative: "README.md", name: "README.md" },
  ];
  return {
    projectFiles,
    loadProjectFiles: vi.fn(() => new Promise(() => {})),
    peekProjectFiles: vi.fn(() => projectFiles),
    rankProjectFiles: vi.fn((files: typeof projectFiles) =>
      files.map((file) => ({ ...file, score: 1, positions: [] })),
    ),
    recentOpenedFiles: vi.fn(() => []),
    rememberOpenedFile: vi.fn(),
  };
});

vi.mock("../model/fileIndex", () => ({
  loadProjectFiles,
  peekProjectFiles,
  rankProjectFiles,
  recentOpenedFiles,
  rememberOpenedFile,
}));

vi.mock("../../projects/model/recents", () => ({
  looksLikeProject: (path: string) => path !== "~",
}));

import { FilePicker } from "./FilePicker";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  loadProjectFiles.mockClear();
  peekProjectFiles.mockReset().mockReturnValue(projectFiles);
  rankProjectFiles
    .mockReset()
    .mockImplementation((files: typeof projectFiles) =>
      files.map((file) => ({ ...file, score: 1, positions: [] })),
    );
  recentOpenedFiles.mockReset().mockReturnValue([]);
  rememberOpenedFile.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function renderPicker(cwd = "/repo", initialQuery = "") {
  const onOpenFile = vi.fn();
  const onRunAction = vi.fn();
  const onClose = vi.fn();
  act(() =>
    root.render(
      createElement(FilePicker, {
        open: true,
        cwd,
        initialQuery,
        onOpenFile,
        onRunAction,
        onClose,
      }),
    ),
  );
  const dialog = document.querySelector<HTMLElement>("[data-file-picker]")!;
  const input = dialog.querySelector<HTMLInputElement>("input")!;
  return { dialog, input, onOpenFile, onRunAction, onClose };
}

function press(input: HTMLInputElement, key: string) {
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  });
}

function inputText(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("file picker file mode", () => {
  it("renders the file rows and moves the highlight with the arrow keys", () => {
    const { dialog, input } = renderPicker();

    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Go to File");
    expect(input.getAttribute("aria-label")).toBe("Go to File");
    expect(input.placeholder).toBe("Go to File (type > for commands)");
    expect(loadProjectFiles).toHaveBeenCalledWith("/repo", true);

    const list = dialog.querySelector('[role="listbox"][aria-label="Files"]')!;
    const options = [...list.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    expect(options).toHaveLength(2);
    expect(options[0].getAttribute("aria-selected")).toBe("true");
    expect(options[1].getAttribute("aria-selected")).toBe("false");
    expect(options[0].textContent).toContain("App.tsx");
    expect(options[0].textContent).toContain("src");
    expect(options[1].textContent).toContain("README.md");

    press(input, "ArrowDown");
    expect(options[0].getAttribute("aria-selected")).toBe("false");
    expect(options[1].getAttribute("aria-selected")).toBe("true");
    press(input, "ArrowDown");
    expect(options[0].getAttribute("aria-selected")).toBe("true");
    press(input, "ArrowUp");
    expect(options[1].getAttribute("aria-selected")).toBe("true");
  });

  it("opens the active file with Enter and remembers it", () => {
    const { input, onOpenFile, onClose } = renderPicker();

    press(input, "ArrowDown");
    press(input, "Enter");

    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith(
      "/repo/README.md",
      undefined,
      { exact: true },
    );
    expect(rememberOpenedFile).toHaveBeenCalledExactlyOnceWith(
      "/repo",
      "/repo/README.md",
    );
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("opens a clicked row and leaves Tab to the dialog", () => {
    const { dialog, input, onOpenFile, onClose } = renderPicker();
    const first = dialog.querySelector<HTMLButtonElement>('[role="option"]')!;

    act(() => first.click());
    expect(onOpenFile).toHaveBeenCalledExactlyOnceWith(
      projectFiles[0].path,
      undefined,
      { exact: true },
    );
    expect(onClose).toHaveBeenCalledOnce();

    const tab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    act(() => input.dispatchEvent(tab));
    expect(tab.defaultPrevented).toBe(true);
  });

  it("closes on Escape without running a file", () => {
    const { input, onOpenFile, onClose } = renderPicker();

    press(input, "Escape");

    expect(onClose).toHaveBeenCalledOnce();
    expect(onOpenFile).not.toHaveBeenCalled();
  });
});

describe("file picker empty and error states", () => {
  it("asks for a project outside one", () => {
    const { dialog } = renderPicker("~");
    expect(dialog.textContent).toContain("Open a project to search files");
  });

  it("reports indexing while the first listing loads", () => {
    peekProjectFiles.mockReturnValue(
      null as unknown as typeof projectFiles,
    );
    const { dialog } = renderPicker();
    expect(dialog.textContent).toContain("Indexing files…");
  });

  it("reports a project with no files", () => {
    peekProjectFiles.mockReturnValue([]);
    rankProjectFiles.mockReturnValue([]);
    const { dialog } = renderPicker();
    expect(dialog.textContent).toContain("No files found");
  });

  it("distinguishes an empty search from an empty project", () => {
    rankProjectFiles.mockReturnValue([]);
    const { dialog, input } = renderPicker();
    expect(dialog.textContent).toContain("Type a file name to search");

    inputText(input, "nothing");
    expect(dialog.textContent).toContain("No matching files");
    expect(dialog.querySelector('[role="listbox"]')).toBeNull();
  });
});
