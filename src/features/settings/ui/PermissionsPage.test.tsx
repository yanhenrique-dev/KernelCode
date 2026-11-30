// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PermissionsPage } from "./PermissionsPage";
import type { ProviderConfigEntry } from "../../../integrations/harness/core/types";
import {
  listHarnessConfig,
  listHarnessSavedPermissions,
  removeHarnessSavedPermission,
} from "../../../integrations/harness/core/registry";
import { revealPath } from "../../../platform/tauri/fs";

vi.mock("../../../integrations/harness/core/registry", () => ({
  listHarnessSavedPermissions: vi.fn(),
  listHarnessConfig: vi.fn(),
  removeHarnessSavedPermission: vi.fn(),
}));
vi.mock("../../../platform/tauri/fs", () => ({
  revealPath: vi.fn(async () => undefined),
}));

const configWithoutPolicies: ProviderConfigEntry[] = [
  { type: "directory", path: "/home/ana/.config/opencode" },
  {
    type: "document",
    path: "/repo/opencode.json",
    info: { providers: {} },
  },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(listHarnessSavedPermissions).mockResolvedValue([]);
  vi.mocked(listHarnessConfig).mockResolvedValue(configWithoutPolicies);
  vi.mocked(removeHarnessSavedPermission).mockResolvedValue(undefined);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function render(): Promise<void> {
  await act(async () =>
    root.render(createElement(PermissionsPage, { cwd: "/repo" })),
  );
}

it("explains both empty sections instead of showing blank boxes", async () => {
  await render();

  expect(container.textContent).toContain("Saved rules");
  expect(container.textContent).toContain("No saved rules");
  expect(container.textContent).toContain("Always allow");
  expect(container.textContent).toContain("Workspace policies");
  expect(container.textContent).toContain("No workspace policies");
  expect(container.textContent).toContain("OpenCode defaults apply");
});

it("shows saved rules and policies, then removes a rule", async () => {
  vi.mocked(listHarnessSavedPermissions).mockResolvedValue([
    {
      id: "perm_1",
      action: "external_directory",
      resource: "/home/ana/*",
    },
  ]);
  vi.mocked(listHarnessConfig).mockResolvedValue([
    {
      type: "document",
      path: "/repo/opencode.json",
      info: {
        policies: [
          { action: "tool.use", resource: "bash", effect: "deny" },
          { action: "skill.use", resource: "*", effect: "allow" },
        ],
      },
    },
  ]);

  await render();

  expect(container.textContent).toContain("external_directory");
  expect(container.textContent).toContain("/home/ana/*");
  expect(container.textContent).toContain("opencode.json");
  expect(container.textContent).toContain("tool.use");
  expect(container.textContent).toContain("bash");
  expect(container.textContent).toContain("deny");
  expect(container.textContent).toContain("allow");

  const reveal = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Reveal opencode.json"]',
  );
  expect(reveal).not.toBeNull();
  await act(async () => reveal?.click());
  expect(revealPath).toHaveBeenCalledWith("/repo/opencode.json");

  const remove = container.querySelector<HTMLButtonElement>(
    'button[aria-label*="external_directory"]',
  );
  expect(remove).not.toBeNull();
  await act(async () => remove?.click());
  expect(removeHarnessSavedPermission).toHaveBeenCalledWith("opencode", {
    cwd: "/repo",
    id: "perm_1",
  });
  expect(container.textContent).not.toContain("external_directory");
});

it("shows both service errors without hiding the other section", async () => {
  vi.mocked(listHarnessSavedPermissions).mockRejectedValue(
    new Error("permission service down"),
  );
  vi.mocked(listHarnessConfig).mockRejectedValue(
    new Error("configuration service down"),
  );

  await render();

  expect(container.textContent).toContain("permission service down");
  expect(container.textContent).toContain("configuration service down");
  expect(container.textContent).toContain("Saved rules");
  expect(container.textContent).toContain("Workspace policies");
});
