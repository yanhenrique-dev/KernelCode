// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({
  invoke: vi.fn(
    async (_command: string, _args?: Record<string, unknown>): Promise<unknown> =>
      undefined,
  ),
}));
vi.mock("@tauri-apps/api/core", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/core")>()),
  invoke: bridge.invoke,
}));

const openUrl = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../platform/tauri/opener", () => ({ openUrl }));

import { HtmlFilePreview } from "./HtmlFilePreview";

const TOKEN = "0123456789abcdef0123456789abcdef";
const PREVIEW_URL = `monofile://localhost/${TOKEN}/page.html`;
const PAGE = "<html><head></head><body><h1>Relatório</h1></body></html>";

let container: HTMLDivElement;
let root: Root;

function servePreviews() {
  bridge.invoke.mockImplementation(async (command) => {
    if (command === "file_preview_prepare") return { token: TOKEN, url: PREVIEW_URL };
    if (command === "file_preview_release") return undefined;
    throw new Error(`Unexpected command: ${command}`);
  });
}

function inlinePreviews() {
  bridge.invoke.mockImplementation(async (command) => {
    if (command === "file_preview_prepare") throw new Error("no preview");
    if (command === "file_preview_release") return undefined;
    throw new Error(`Unexpected command: ${command}`);
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Happy-dom cannot fetch a custom scheme; the frame stays unloaded in tests.
  const logError = console.error;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (args.some((argument) => String(argument).includes("monofile"))) return;
    logError(...args);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  servePreviews();
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  bridge.invoke.mockReset();
  openUrl.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function render(source: string, path = "/repo/page.html") {
  act(() => root.render(createElement(HtmlFilePreview, { path, source })));
  await vi.waitFor(async () => {
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector("iframe")).not.toBeNull();
  });
  return container.querySelector("iframe")!;
}

function sendFrom(frame: HTMLIFrameElement, data: unknown) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data, source: frame.contentWindow }),
    );
  });
}

describe("HtmlFilePreview", () => {
  it("loads a local file through the preview scheme", async () => {
    const frame = await render(PAGE);

    expect(frame.getAttribute("src")).toBe(PREVIEW_URL);
    expect(frame.getAttribute("srcdoc")).toBeNull();
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("title")).toBe("page.html");
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("falls back to an inline page when the scheme is unavailable", async () => {
    inlinePreviews();

    const frame = await render(PAGE);

    expect(frame.getAttribute("src")).toBeNull();
    const page = frame.getAttribute("srcdoc") ?? "";
    expect(page).toContain("Content-Security-Policy");
    expect(page).toContain("<h1>Relatório</h1>");
    expect(page).toContain("color-scheme:dark");
  });

  it("keeps a file on a connected machine inline", async () => {
    const frame = await render(PAGE, "remote://laptop/repo/page.html");

    expect(frame.getAttribute("src")).toBeNull();
    expect(frame.getAttribute("srcdoc")).toContain("<h1>Relatório</h1>");
    expect(
      bridge.invoke.mock.calls.some(([command]) => command === "file_preview_prepare"),
    ).toBe(false);
  });

  it("releases the preview when the frame goes away", async () => {
    await render(PAGE);

    await act(async () => root.unmount());

    expect(bridge.invoke).toHaveBeenCalledWith("file_preview_release", {
      token: TOKEN,
    });
  });

  it("opens a link only from its own focused frame", async () => {
    inlinePreviews();
    const frame = await render(PAGE);
    frame.focus();

    sendFrom(frame, {
      type: "kernelcode:open-link",
      url: "https://example.com/x",
    });

    expect(openUrl).toHaveBeenCalledExactlyOnceWith("https://example.com/x");
  });

  it("ignores a link message while the frame is not focused", async () => {
    inlinePreviews();
    const frame = await render(PAGE);
    (document.activeElement as HTMLElement | null)?.blur();

    sendFrom(frame, {
      type: "kernelcode:open-link",
      url: "https://example.com/x",
    });

    expect(openUrl).not.toHaveBeenCalled();
  });

  it("ignores a message from a different source", async () => {
    inlinePreviews();
    const frame = await render(PAGE);
    frame.focus();

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "kernelcode:open-link", url: "https://example.com/x" },
          source: window,
        }),
      );
    });

    expect(openUrl).not.toHaveBeenCalled();
  });
});
