// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { UpdaterSnapshot } from "../../features/settings/data/updater";
import { UpdateDialogHost } from "./UpdateDialog";
import { closeUpdateDialog, openUpdateDialog } from "../../features/settings/model/updateDialog";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("localStorage", {
    getItem: () => "en",
    setItem: vi.fn(),
    removeItem: vi.fn(),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => closeUpdateDialog());
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function show(snapshot: UpdaterSnapshot) {
  act(() => root.render(createElement(UpdateDialogHost)));
  act(() => openUpdateDialog(snapshot));
}

it("explains an unconfigured build inside the app instead of a native dialog", () => {
  show({
    phase: "idle",
    currentVersion: "0.20.60",
    reason: "not_configured",
  });

  expect(document.body.textContent).toContain(
    "Automatic updates aren't configured for this build.",
  );
  expect(document.body.textContent).toContain("KernelCode 0.20.60");
});

it("offers the download for an available update", () => {
  show({
    phase: "available",
    currentVersion: "0.20.60",
    availableVersion: "0.20.61",
  });

  expect(document.body.textContent).toContain(
    "Version 0.20.61 is available.",
  );
  expect(document.body.textContent).toContain("Download");
});
