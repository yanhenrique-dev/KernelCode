// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { McpSettings } from "./McpSettings";
import { clearMcpSettingsCache } from "../data/mcpSettingsCache";
import { revealPath } from "../../../platform/tauri/fs";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock("../../../integrations/harness/providers/opencode/opencode", () => ({
  listOpenCodeMcp: vi.fn(async () => {
    throw new Error("provider unavailable");
  }),
}));
vi.mock("../../../platform/tauri/fs", async (importOriginal) => ({
  ...(await importOriginal()),
  revealPath: vi.fn(async () => undefined),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  clearMcpSettingsCache();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  invoke.mockReset();
  vi.mocked(revealPath).mockReset().mockResolvedValue(undefined);
  invoke.mockImplementation(async (command: string) =>
    command === "mcp_discover"
      ? [
          {
            provider: "opencode",
            name: "sentry",
            scope: "user",
            configPath: "/home/.opencode/sentry.json",
            transport: "http",
          },
          {
            provider: "opencode",
            name: "docs",
            scope: "project",
            configPath: "/repo/.mcp.json",
            transport: "stdio",
          },
        ]
      : undefined,
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  clearMcpSettingsCache();
  container.remove();
  vi.unstubAllGlobals();
});

function typeInto(
  input: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  const proto = input instanceof HTMLTextAreaElement
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function buttonWith(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll<HTMLButtonElement>("button")];
  const match = found.find((button) => button.textContent?.trim() === label);
  if (!match) throw new Error(`no button ${label}`);
  return match;
}

it("lists discovered servers with their provider scope and status", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  expect(container.textContent).toContain("sentry");
  expect(container.textContent).toContain("OpenCode · User · Remote · Configured");
  expect(container.textContent).toContain("/home/.opencode/sentry.json");
  // stdio servers expose the config file instead of a browser sign-in.
  const docsRow = container.textContent!.includes("docs");
  expect(docsRow).toBe(true);
  expect(buttonWith("Sign in")).not.toBeNull();
  expect(buttonWith("Show config")).not.toBeNull();
});

it("shows a configured row while discovery is still loading", async () => {
  let discover!: (value: unknown) => void;
  invoke.mockImplementation(
    (command: string) =>
      new Promise((resolve) => {
        if (command === "mcp_discover") discover = resolve;
        else resolve(undefined);
      }),
  );
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  expect(container.textContent).toContain("Checking servers…");
  await act(async () => discover([]));
  expect(container.textContent).toContain(
    "No MCP servers configured for this provider.",
  );
});

it("surfaces discovery failures and clears them on retry", async () => {
  invoke.mockRejectedValueOnce(new Error("discovery boom"));
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  const alert = container.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("discovery boom");

  invoke.mockImplementation(async () => [
    {
      provider: "opencode",
      name: "docs",
      scope: "project",
      configPath: "/repo/.mcp.json",
      transport: "stdio",
    },
  ]);
  await act(async () => buttonWith("Refresh").click());
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent).toContain("docs");
});

it("shares one discovery request and refreshes on demand", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  expect(invoke).toHaveBeenCalledTimes(1);
  await act(async () => buttonWith("Refresh").click());
  expect(invoke).toHaveBeenCalledTimes(2);
});

it("adds a server through the modal with the fixed opencode provider", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add MCP server"]',
    )!.click(),
  );
  expect(document.body.textContent).toContain("Add MCP server");
  expect(document.body.textContent).toContain("Provider: OpenCode");

  await act(async () => typeInto(
    document.querySelector<HTMLInputElement>('input[placeholder="my-server"]')!,
    "weather",
  ));
  await act(async () => typeInto(
    document.querySelector<HTMLTextAreaElement>("textarea")!,
    '{"mcpServers":{"weather":{"command":"npx"}}}',
  ));
  await act(async () => buttonWith("Add server").click());

  expect(invoke).toHaveBeenCalledWith("mcp_add", {
    cwd: "/repo",
    provider: "opencode",
    scope: "project",
    name: "weather",
    config: '{"mcpServers":{"weather":{"command":"npx"}}}',
  });
  expect(document.body.textContent).not.toContain("Provider: OpenCode");
});

it("rejects a malformed configuration without invoking mcp_add", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add MCP server"]',
    )!.click(),
  );
  await act(async () =>
    typeInto(
      document.querySelector<HTMLTextAreaElement>("textarea")!,
      "[1,2,3]",
    ),
  );
  await act(async () => buttonWith("Add server").click());
  expect(document.body.querySelector('[role="alert"]')?.textContent).toContain(
    "must be a JSON object",
  );
  expect(
    invoke.mock.calls.some((call) => call[0] === "mcp_add"),
  ).toBe(false);
});

it("switches the target scope from the scope picker", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add MCP server"]',
    )!.click(),
  );
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>('button[aria-label="Scope: Project"]')!
      .click(),
  );
  const user = document.querySelector<HTMLButtonElement>(
    '[role="listbox"] button[role="option"]:nth-of-type(2)',
  )!;
  await act(async () => user.click());
  expect(
    document.querySelector<HTMLButtonElement>('button[aria-label="Scope: User"]'),
  ).not.toBeNull();
});

it("routes browser sign-in through mcp_provider_login", async () => {
  invoke.mockImplementation(async (command: string) =>
    command === "mcp_discover"
      ? [
          {
            provider: "opencode",
            name: "sentry",
            scope: "user",
            configPath: "/home/.opencode/sentry.json",
            transport: "http",
          },
        ]
      : undefined,
  );
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  expect(invoke).toHaveBeenCalledTimes(1);
  await act(async () => buttonWith("Sign in").click());
  expect(invoke).toHaveBeenCalledWith("mcp_provider_login", {
    cwd: "/repo",
    provider: "opencode",
    name: "sentry",
  });
  expect(invoke).toHaveBeenCalledTimes(3);
});

it("revalidates the cached list when remounted instead of pinning it", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () => root.unmount());
  root = createRoot(container);
  invoke.mockClear();
  invoke.mockImplementation(async () => []);
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  // A server may have connected or dropped while the page was closed, so
  // mount performs its own discovery.
  expect(invoke).toHaveBeenCalledTimes(1);
  await act(async () => buttonWith("Refresh").click());
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain(
    "No MCP servers configured for this provider.",
  );
});

it("warns about environment secrets in a project MCP config", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add MCP server"]',
    )!.click(),
  );
  await act(async () =>
    typeInto(
      document.querySelector<HTMLTextAreaElement>("textarea")!,
      '{"mcpServers":{"docs":{"command":"npx","environment":{"DOCS_TOKEN":"secret"}}}}',
    ),
  );
  expect(document.body.querySelector('[role="status"]')?.textContent).toContain(
    "Use User scope for secrets.",
  );

  await act(async () =>
    document
      .querySelector<HTMLButtonElement>('button[aria-label="Scope: Project"]')!
      .click(),
  );
  const user = document.querySelector<HTMLButtonElement>(
    '[role="listbox"] button[role="option"]:nth-of-type(2)',
  )!;
  await act(async () => user.click());
  expect(document.body.querySelector('[role="status"]')).toBeNull();
});

it("reveals a config file and surfaces a reveal failure", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () => buttonWith("Show config").click());
  expect(revealPath).toHaveBeenCalledWith("/repo/.mcp.json");

  vi.mocked(revealPath).mockRejectedValueOnce(new Error("reveal boom"));
  await act(async () => buttonWith("Show config").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "reveal boom",
  );
});

it("surfaces sign-in failures", async () => {
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_discover") {
      return [
        {
          provider: "opencode",
          name: "sentry",
          scope: "user",
          configPath: "/home/.opencode/sentry.json",
          transport: "http",
        },
      ];
    }
    if (command === "mcp_provider_login") throw new Error("login boom");
    return undefined;
  });
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () => buttonWith("Sign in").click());
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "login boom",
  );
  expect(buttonWith("Sign in").disabled).toBe(false);
});

it("warns about headers in a single project MCP server object", async () => {
  await act(async () =>
    root.render(createElement(McpSettings, { cwd: "/repo" })),
  );
  await act(async () =>
    container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add MCP server"]',
    )!.click(),
  );
  await act(async () =>
    typeInto(
      document.querySelector<HTMLTextAreaElement>("textarea")!,
      '{"url":"https://example.com/mcp","headers":{"Authorization":"Bearer secret"}}',
    ),
  );
  expect(document.body.querySelector('[role="status"]')?.textContent).toContain(
    "Use User scope for secrets.",
  );
});
