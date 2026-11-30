// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openUrl } from "../../../platform/tauri/opener";
import { failCatalog, resetCatalog } from "../model/catalog";
import {
  resetHarnessModelOverlays,
  setHarnessModels,
} from "../model/models";
import { ProviderConnectionBanner } from "./ProviderConnectionBanner";

vi.mock("../../../platform/tauri/opener", () => ({
  openUrl: vi.fn(async () => undefined),
}));

let root: Root;
let container: HTMLElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  resetCatalog();
  resetHarnessModelOverlays();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetCatalog();
  resetHarnessModelOverlays();
  vi.unstubAllGlobals();
  vi.mocked(openUrl).mockClear();
});

function button(label: string) {
  return [...document.body.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes(label),
  )!;
}

function renderBanner(onOpenSettings?: () => void) {
  act(() =>
    root.render(
      createElement(ProviderConnectionBanner, {
        harness: "opencode",
        onOpenSettings,
      }),
    ),
  );
}

it("turns a missing CLI into install and settings actions", () => {
  failCatalog("opencode", "no-binary");
  const onOpenSettings = vi.fn();
  renderBanner(onOpenSettings);

  expect(document.body.textContent).toContain("OpenCode CLI not found.");
  expect(document.body.textContent).toContain("Install");
  expect(document.body.textContent).not.toContain("Retry");

  act(() => button("Install").click());
  expect(openUrl).toHaveBeenCalledWith("https://opencode.ai/docs/");
  act(() => button("Open settings").click());
  expect(onOpenSettings).toHaveBeenCalledOnce();
});

it("keeps retry for a catalog that failed for another reason", () => {
  failCatalog("opencode", "parse-error");
  renderBanner();

  expect(document.body.textContent).toContain("Could not refresh models.");
  expect(document.body.textContent).toContain("Retry");
  expect(document.body.textContent).not.toContain("Install");
});

it("stays out of the way when the catalog is live", () => {
  renderBanner();
  expect(document.body.textContent).toBe("");
});

it("still reports a failed probe behind a saved catalog", () => {
  setHarnessModels(
    "opencode",
    [{ id: "opencode:saved", harness: "opencode", name: "Saved Model" }],
    undefined,
    { fromCache: true },
  );
  failCatalog("opencode", "probe-failed");

  renderBanner();

  expect(document.body.textContent).toContain("Could not refresh models.");
  expect(document.body.textContent).toContain("Retry");
});
