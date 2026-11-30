// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OpenCodeSettings } from "./OpenCodeSettings";
import type { ProviderConfigEntry } from "../../../integrations/harness/core/types";
import {
  checkHarnessPluginUpdates,
  listHarnessConfig,
  listHarnessPlugins,
  updateHarnessPlugins,
} from "../../../integrations/harness/core/registry";

vi.mock("../../../integrations/harness/core/registry", () => ({
  listHarnessPlugins: vi.fn(),
  listHarnessConfig: vi.fn(),
  checkHarnessPluginUpdates: vi.fn(),
  updateHarnessPlugins: vi.fn(),
}));

vi.mock("../../../platform/tauri/fs", async (importOriginal) => ({
  ...(await importOriginal()),
  revealPath: vi.fn(async () => undefined),
}));

const plugins = [
  {
    id: "opencode.config.worktree",
    source: { type: "builtin" },
    state: { status: "active" },
  },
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
  {
    id: "project-rules",
    source: { type: "local", path: ".opencode/plugins/rules.ts" },
    state: { status: "failed", error: "SyntaxError: line 14" },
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
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(listHarnessPlugins).mockResolvedValue(plugins);
  vi.mocked(listHarnessConfig).mockResolvedValue(config);
  vi.mocked(checkHarnessPluginUpdates).mockResolvedValue(plugins);
  vi.mocked(updateHarnessPlugins).mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function buttonWith(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>("button")];
  const match = found.find((button) => button.textContent?.trim() === label);
  if (!match) throw new Error(`no button ${label}`);
  return match;
}

it("lists the loaded plugins and the config files", async () => {
  await act(async () =>
    root.render(createElement(OpenCodeSettings, { cwd: "/repo" })),
  );

  expect(container.textContent).not.toContain("opencode.config.worktree");
  expect(container.textContent).toContain("Show built-in plugins (1)");
  expect(container.textContent).toContain("@opencode/plugin-notify");
  expect(container.textContent).toContain("1.0.8");
  expect(container.textContent).toContain("npm package");
  expect(container.textContent).toContain("Update available");
  expect(container.textContent).toContain("Failed to load");
  expect(container.textContent).toContain("SyntaxError: line 14");
  expect(container.textContent).toContain("opencode.json");
  expect(container.textContent).toContain("/home/ana/.config/opencode");
  expect(container.textContent).toContain("2 keys");

  await act(async () => buttonWith("Show built-in plugins (1)").click());
  expect(container.textContent).toContain("opencode.config.worktree");
  expect(container.textContent).toContain("Hide built-in plugins");
});

it("shows the empty state when only built-in plugins exist", async () => {
  vi.mocked(listHarnessPlugins).mockResolvedValue([
    {
      id: "opencode.config.worktree",
      source: { type: "builtin" },
      state: { status: "active" },
    },
  ]);

  await act(async () =>
    root.render(createElement(OpenCodeSettings, { cwd: "/repo" })),
  );

  expect(container.textContent).toContain("No plugins installed");
  expect(container.textContent).toContain("Show built-in plugins (1)");
});

it("checks for updates and updates every outdated plugin", async () => {
  await act(async () =>
    root.render(createElement(OpenCodeSettings, { cwd: "/repo" })),
  );

  await act(async () => buttonWith("Check for updates").click());
  expect(checkHarnessPluginUpdates).toHaveBeenCalledWith("opencode", {
    cwd: "/repo",
  });

  await act(async () => buttonWith("Update all").click());
  expect(updateHarnessPlugins).toHaveBeenCalledWith("opencode", {
    cwd: "/repo",
    targets: ["@opencode/plugin-notify"],
  });
  expect(listHarnessPlugins).toHaveBeenCalledTimes(2);
});

it("shows the error when the service cannot be read", async () => {
  vi.mocked(listHarnessPlugins).mockRejectedValue(new Error("service down"));

  await act(async () =>
    root.render(createElement(OpenCodeSettings, { cwd: "/repo" })),
  );

  expect(container.textContent).toContain("service down");
});
