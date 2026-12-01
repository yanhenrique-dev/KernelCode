// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const openUrl = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../platform/tauri/opener", () => ({ openUrl }));
vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (id: string, protocol: string) =>
    `${protocol}://localhost/${id}`,
  invoke: vi.fn(),
  isTauri: () => true,
}));

import { HtmlArtifactFrame } from "./HtmlArtifactFrame";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Happy-dom cannot fetch the custom scheme; the frame stays unloaded.
  const logError = console.error;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    if (args.some((argument) => String(argument).includes("monoartifact")))
      return;
    logError(...args);
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  openUrl.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function render() {
  act(() =>
    root.render(
      createElement(HtmlArtifactFrame, {
        id: "artifact-1",
        title: "Artifact",
        version: 1,
      }),
    ),
  );
  return container.querySelector("iframe")!;
}

function sendFrom(frame: HTMLIFrameElement, data: unknown) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data, source: frame.contentWindow }),
    );
  });
}

describe("HtmlArtifactFrame", () => {
  it("ignores the removed open-link message even from its own focused frame", () => {
    const frame = render();
    frame.focus();

    sendFrom(frame, {
      type: "kernelcode:open-link",
      url: "https://example.com/x",
    });

    expect(openUrl).not.toHaveBeenCalled();
  });

  it("still fits the page from its own height message", () => {
    const frame = render();

    sendFrom(frame, { type: "kernelcode:height", height: 312.4 });

    expect(frame.style.height).toBe("313px");
  });
});
