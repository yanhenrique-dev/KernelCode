// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newEditorPane, newFileTab } from "../../workspace/model/layout";
import { FilePane } from "./FilePane";

const PAGE = "<!doctype html><html><head><title>Relatório</title></head><body><h1>Receita</h1></body></html>";
const TOKEN = "0123456789abcdef0123456789abcdef";
const PREVIEW_URL = `monofile://localhost/${TOKEN}/page.html`;

const invoke = vi.hoisted(() =>
  vi.fn(async (command: string, _args?: Record<string, unknown>) => {
    if (command === "read_text_file") return PAGE;
    if (command === "file_preview_prepare") return { token: TOKEN, url: PREVIEW_URL };
    if (command === "file_preview_release") return undefined;
    if (command === "git_diff_files") return { files: [] };
    if (command === "git_file_diff")
      return {
        original: "",
        current: PAGE,
        binary: false,
        tooLarge: false,
      };
    if (command === "stat_files") return [];
    throw new Error(`Unexpected command: ${command}`);
  }),
);
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  invoke,
}));

describe("HTML preview in the file pane", () => {
  let storage: Map<string, string>;
  let mounted: { root: Root; container: HTMLDivElement }[];

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Happy-dom cannot fetch a custom scheme; the frame stays unloaded in tests.
  const logError = console.error;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (args.some((argument) => String(argument).includes("monofile"))) return;
    logError(...args);
  });
    storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
    });
    invoke.mockClear();
    mounted = [];
  });

  afterEach(async () => {
    for (const { root, container } of mounted) {
      await act(async () => root.unmount());
      container.remove();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function paneElement(
    pane: ReturnType<typeof newEditorPane>,
    path: string,
    options: { review?: boolean; line?: number },
  ) {
    return createElement(FilePane, {
      pane,
      focused: true,
      dirtyFileIds: new Set<string>(),
      fileErrorCounts: new Map<string, number>(),
      sessions: [],
      onFocus: () => {},
      onSelectFile: () => {},
      onCloseFile: () => {},
      onCloseOtherFiles: () => {},
      onDirtyChange: () => {},
      onErrorCountChange: () => {},
      onReorderFiles: () => {},
      onOpenFile: () => {},
      onUpdatePlan: () => {},
      onBuildPlan: () => {},
      editorNavigation:
        options.line === undefined
          ? null
          : { path, line: options.line, column: 1, token: 1 },
    });
  }

  async function open(
    path: string,
    options: { review?: boolean; line?: number } = {},
  ) {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    mounted.push({ root, container });
    const pane = newEditorPane(newFileTab(path, "/repo", options.review));
    await act(async () => root.render(paneElement(pane, path, options)));
    await vi.waitFor(
      async () => {
        await act(async () => {
          await vi.dynamicImportSettled();
        });
        expect(container.querySelector(".cm-editor")).not.toBeNull();
      },
      { timeout: 5000 },
    );
    const tab = (label: "Preview" | "Source") =>
      [
        ...container.querySelectorAll<HTMLButtonElement>(
          '[aria-label="HTML view"] [role="tab"]',
        ),
      ].find((button) => button.textContent === label);
    return {
      container,
      preview: () =>
        container.querySelector<HTMLIFrameElement>("[data-html-preview]"),
      viewToggle: () => container.querySelector('[aria-label="HTML view"]'),
      selected: () =>
        container.querySelector(
          '[aria-label="HTML view"] [role="tab"][aria-selected="true"]',
        )?.textContent,
      choose: (label: "Preview" | "Source") =>
        act(async () => tab(label)?.click()),
      rerender: () =>
        act(async () => root.render(paneElement(pane, path, options))),
    };
  }

  it("opens an HTML file rendered, in a sandboxed frame", async () => {
    const file = await open("/repo/page.html");

    expect(file.selected()).toBe("Preview");
    const frame = file.preview();
    expect(frame).not.toBeNull();
    expect(frame!.getAttribute("sandbox")).toBe("allow-scripts");
    // The served page reads its relative assets from the file's folder.
    await vi.waitFor(() =>
      expect(frame!.getAttribute("src")).toBe(PREVIEW_URL),
    );
  });

  it("unmounts the frame when the reader chooses the source view", async () => {
    const file = await open("/repo/page.html");

    await file.choose("Source");

    expect(file.selected()).toBe("Source");
    expect(file.preview()).toBeNull();
  });

  it("opens as text when the preview setting is off", async () => {
    storage.set("kernelcode.htmlPreview", "0");

    const file = await open("/repo/page.html");

    expect(file.viewToggle()).toBeNull();
    expect(file.preview()).toBeNull();
    expect(file.container.querySelector(".cm-editor")).not.toBeNull();
  });

  it("keeps the Markdown view choice out of the HTML file", async () => {
    const page = await open("/repo/page.html");
    await page.choose("Source");

    const markdown = await open("/repo/notes.md");

    expect(
      markdown.container.querySelector(
        '[aria-label="Markdown view"] [role="tab"][aria-selected="true"]',
      )?.textContent,
    ).toBe("Preview");
  });

  it("names an SVG preview so the image is not announced as unnamed", async () => {
    const file = await open("/repo/logo.svg");

    const image = await vi.waitFor(() => {
      const found = file.container.querySelector<HTMLImageElement>("img[alt]");
      expect(found).not.toBeNull();
      return found as HTMLImageElement;
    });
    expect(image.getAttribute("alt")).toBe("logo.svg");
  });

  it("opens a review tab as source without mounting the page", async () => {
    const file = await open("/repo/changed.html", { review: true });

    expect(file.viewToggle()).toBeNull();
    expect(file.preview()).toBeNull();
  });

  it("opens at the source line when navigation targets the file", async () => {
    const linked = await open("/repo/page.html", { line: 2 });

    await vi.waitFor(() => expect(linked.selected()).toBe("Source"));
    expect(linked.preview()).toBeNull();
  });
});
