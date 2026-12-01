// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OpenCodeSettings } from "./OpenCodeSettings";
import {
  checkHarnessPluginUpdates,
  listHarnessConfig,
  listHarnessPlugins,
  updateHarnessPlugins,
} from "../../../integrations/harness/core/registry";
import { loadOpenCodeSseFilter } from "../model/prefs";
import type { ProviderConfigEntry } from "../../../integrations/harness/core/types";

const fileSystem = vi.hoisted(() => ({
  revealPath: vi.fn(async () => undefined),
}));

vi.mock("../../../integrations/harness/core/registry", () => ({
  listHarnessPlugins: vi.fn(),
  listHarnessConfig: vi.fn(),
  checkHarnessPluginUpdates: vi.fn(),
  updateHarnessPlugins: vi.fn(),
}));

vi.mock("../../../platform/tauri/fs", async (importOriginal) => ({
  ...(await importOriginal()),
  revealPath: fileSystem.revealPath,
}));

vi.mock("../model/sounds", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../model/sounds")>()),
  playCue: vi.fn(() => true),
}));

const plugins = [
  {
    id: "@opencode/plugin-notify",
    source: {
      type: "package",
      target: "@opencode/plugin-notify",
      version: "1.0.8",
      outdated: true,
    },
    state: { status: "active" },
  },
];

const config: ProviderConfigEntry[] = [
  { type: "directory", path: "/home/ana/.config/opencode" },
  {
    type: "document",
    path: "/repo/opencode.json",
    info: { model: {}, mcp: {} },
  },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(listHarnessPlugins).mockResolvedValue(plugins);
  vi.mocked(listHarnessConfig).mockResolvedValue(config);
  vi.mocked(checkHarnessPluginUpdates).mockResolvedValue(plugins);
  vi.mocked(updateHarnessPlugins).mockResolvedValue(undefined);
  fileSystem.revealPath.mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function renderSettings() {
  await act(async () =>
    root.render(createElement(OpenCodeSettings, { cwd: "/repo" })),
  );
}

function buttonWith(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll<HTMLButtonElement>("button")];
  const match = found.find((button) => button.textContent?.trim() === label);
  if (!match) throw new Error(`no button ${label}`);
  return match;
}

it("persists the event stream filter through the preference store", async () => {
  await renderSettings();

  const toggle = container.querySelector<HTMLButtonElement>('[role="switch"]')!;
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(loadOpenCodeSseFilter()).toBe(false);

  await act(async () => toggle.click());
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(loadOpenCodeSseFilter()).toBe(true);
});

it("reveals a configuration file and reports a reveal failure", async () => {
  await renderSettings();

  await act(async () => buttonWith("Reveal").click());
  expect(fileSystem.revealPath).toHaveBeenCalledWith(
    "/home/ana/.config/opencode",
  );

  fileSystem.revealPath.mockRejectedValueOnce(new Error("no file manager"));
  await act(async () => buttonWith("Reveal").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "no file manager",
  );
});

it("updates a single outdated plugin and reloads the list", async () => {
  await renderSettings();

  await act(async () => buttonWith("Update").click());
  expect(updateHarnessPlugins).toHaveBeenCalledWith("opencode", {
    cwd: "/repo",
    targets: ["@opencode/plugin-notify"],
  });
  expect(listHarnessPlugins).toHaveBeenCalledTimes(2);
  expect(listHarnessConfig).toHaveBeenCalledTimes(2);
});

it("shows the configuration empty state", async () => {
  vi.mocked(listHarnessConfig).mockResolvedValue([]);

  await renderSettings();

  expect(container.textContent).toContain(
    "OpenCode reported no configuration files for this project.",
  );
});
