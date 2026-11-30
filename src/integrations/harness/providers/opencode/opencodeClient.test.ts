import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  harnessHttp: vi.fn(),
  openHarnessSse: vi.fn(),
  watchSse: vi.fn(),
}));

vi.mock("../../core/child", () => ({
  closeHarnessSse: vi.fn(),
  harnessHttp: mocks.harnessHttp,
  openHarnessSse: mocks.openHarnessSse,
  watchSse: mocks.watchSse,
}));

import { OpenCodeClient } from "./opencodeClient";

describe("OpenCodeClient config and plugins", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 200, body: "" });
  });

  it("reads the config chain in the order the server merges it", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify([
        { type: "directory", path: "/home/user/.config/opencode" },
        {
          type: "document",
          path: "/repo/opencode.json",
          info: { model: { providerID: "anthropic" } },
        },
      ]),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.getConfig()).resolves.toEqual([
      { type: "directory", path: "/home/user/.config/opencode" },
      {
        type: "document",
        path: "/repo/opencode.json",
        info: { model: { providerID: "anthropic" } },
      },
    ]);
  });

  it("reads the loaded plugins", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          {
            id: "opencode.config.worktree",
            source: { type: "builtin" },
            features: { server: true },
            state: { status: "active" },
          },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listPlugins()).resolves.toEqual([
      {
        id: "opencode.config.worktree",
        source: { type: "builtin" },
        features: { server: true },
        state: { status: "active" },
      },
    ]);
  });

  it("keeps the package update flags the server reports", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          {
            id: "@opencode/plugin-notify",
            source: {
              type: "package",
              target: "@opencode/plugin-notify",
              version: "1.0.8",
              outdated: true,
              updating: false,
            },
            features: {},
            state: { status: "active" },
          },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listPlugins()).resolves.toEqual([
      {
        id: "@opencode/plugin-notify",
        source: {
          type: "package",
          target: "@opencode/plugin-notify",
          version: "1.0.8",
          outdated: true,
          updating: undefined,
        },
        features: {},
        state: { status: "active", error: undefined, ref: undefined },
      },
    ]);
  });

  it("reads running shells, one shell, and its output", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          {
            id: "sh_1",
            status: "running",
            command: "pnpm vitest",
            time: { started: 1000 },
          },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await expect(client.listShells()).resolves.toEqual([
      {
        id: "sh_1",
        status: "running",
        command: "pnpm vitest",
        startedAt: 1000,
      },
    ]);

    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: {
          id: "sh_1",
          status: "exited",
          command: "pnpm vitest",
          exit: 0,
          time: { started: 1000, completed: 8000 },
        },
      }),
    });
    await expect(client.getShell("sh_1")).resolves.toEqual({
      id: "sh_1",
      status: "exited",
      command: "pnpm vitest",
      exit: 0,
      startedAt: 1000,
      completedAt: 8000,
    });

    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: { output: "ok\n", cursor: 3, size: 3, truncated: false },
      }),
    });
    await expect(
      client.shellOutput("sh_1", { cursor: 0, limit: 100 }),
    ).resolves.toEqual({ output: "ok\n", cursor: 3, truncated: false });
    expect(mocks.harnessHttp).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/shell/sh_1/output?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo&cursor=0&limit=100",
      }),
    );
  });

  it("reads the skills the server registered", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          {
            id: "opencode",
            name: "OpenCode",
            description: "About opencode",
            path: "/builtin/opencode.md",
            content: "# OpenCode",
          },
          {
            id: "37signals-way",
            name: "37signals-way",
            path: "/repo/.opencode/skills/37signals-way/SKILL.md",
            content: "# Build less",
          },
          { name: "missing id", path: "/repo/x/SKILL.md" },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listSkills()).resolves.toEqual([
      {
        id: "opencode",
        name: "OpenCode",
        description: "About opencode",
        path: "/builtin/opencode.md",
      },
      {
        id: "37signals-way",
        name: "37signals-way",
        description: "",
        path: "/repo/.opencode/skills/37signals-way/SKILL.md",
      },
    ]);
  });

  it("reads the MCP servers and their state", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          { name: "linear", status: { status: "connected" } },
          {
            name: "jira",
            status: { status: "failed", error: "ECONNREFUSED" },
          },
          { name: "figma", status: { status: "disabled" } },
          { name: "ghost", status: { status: "needs_auth", error: "login" } },
          { status: { status: "connected" } },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listMcp()).resolves.toEqual([
      { name: "linear", status: "connected" },
      { name: "jira", status: "failed", error: "ECONNREFUSED" },
      { name: "figma", status: "disabled" },
      { name: "ghost", status: "needs_auth", error: "login" },
    ]);
  });

  it("reads the commands the server resolves for the directory", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        location: { directory: "/repo" },
        data: [
          { name: "init", description: "guided AGENTS.md setup" },
          { name: "review", description: "review changes" },
          { name: "goal", description: "keep working until an objective is met" },
          { name: "" },
          { description: "missing a name" },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listCommands()).resolves.toEqual([
      { name: "init", description: "guided AGENTS.md setup" },
      { name: "review", description: "review changes" },
      { name: "goal", description: "keep working until an objective is met" },
    ]);
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/command?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
      }),
    );
  });

  it("checks for plugin updates and updates the named ones", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await client.checkPluginUpdates("some-plugin");
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/plugin/check?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        method: "POST",
        body: JSON.stringify({ target: "some-plugin" }),
      }),
    );

    await client.updatePlugins(["some-plugin"]);
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/plugin/update?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        method: "POST",
        body: JSON.stringify({ targets: ["some-plugin"] }),
      }),
    );
  });

  it("does not call the server without a plugin to update", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.updatePlugins([]);
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });
});

describe("OpenCodeClient saved permissions", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 200, body: "" });
  });

  it("reads the stored rules", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        data: [
          {
            id: "perm_1",
            projectID: "proj_1",
            action: "external_directory",
            resource: "/home/user/*",
            time: { created: 12, updated: 13 },
          },
          // A malformed row without an action cannot be shown or removed.
          { id: "perm_2", resource: "/tmp/*" },
        ],
      }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(client.listSavedPermissions()).resolves.toEqual([
      {
        id: "perm_1",
        projectID: "proj_1",
        action: "external_directory",
        resource: "/home/user/*",
        created: 12,
        updated: 13,
      },
    ]);
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/permission/saved?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        method: "GET",
      }),
    );
  });

  it("drops a stored rule", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.deleteSavedPermission("perm 1");
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/permission/saved/perm%201?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        method: "DELETE",
      }),
    );
  });
});

describe("OpenCodeClient.summarizeSession", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 200, body: "true" });
    mocks.openHarnessSse.mockReset();
    mocks.openHarnessSse.mockResolvedValue(undefined);
    mocks.watchSse.mockReset();
  });

  it("queues compaction after selecting the model", async () => {
    mocks.harnessHttp.mockImplementation(async (opts: { url: string }) =>
      opts.url.includes("/compact")
        ? { status: 200, body: JSON.stringify({ data: { id: "inbox-1" } }) }
        : { status: 200, body: "" },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(
      client.summarizeSession("session/a", {
        providerID: "openai",
        modelID: "gpt-5.4",
      }),
    ).resolves.toBe("inbox-1");

    expect(mocks.harnessHttp).toHaveBeenCalledWith({
      url: "http://127.0.0.1:4096/api/session/session%2Fa/model?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-opencode-directory": "%2Frepo",
      },
      body: JSON.stringify({
        model: { providerID: "openai", id: "gpt-5.4" },
      }),
      timeoutMs: undefined,
      opencodeAuth: true,
    });
    expect(mocks.harnessHttp).toHaveBeenCalledWith({
      url: "http://127.0.0.1:4096/api/session/session%2Fa/compact?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-opencode-directory": "%2Frepo",
      },
      body: JSON.stringify({ delivery: "queue" }),
      timeoutMs: undefined,
      opencodeAuth: true,
    });
  });
});

describe("OpenCodeClient.listActiveSessions", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
  });

  it("returns the running session ids the server reports", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        data: {
          ses_a: { type: "running" },
          ses_b: { type: "running" },
        },
      }),
    });

    await expect(
      new OpenCodeClient("http://127.0.0.1:4096", "/repo").listActiveSessions(),
    ).resolves.toEqual(["ses_a", "ses_b"]);

    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/session/active?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        opencodeAuth: true,
      }),
    );
  });

  it("answers none when no session runs", async () => {
    mocks.harnessHttp.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ data: {} }),
    });

    await expect(
      new OpenCodeClient("http://127.0.0.1:4096", "/repo").listActiveSessions(),
    ).resolves.toEqual([]);
  });
});

describe("OpenCodeClient v2", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 204, body: "" });
    mocks.openHarnessSse.mockReset();
    mocks.openHarnessSse.mockResolvedValue(undefined);
    mocks.watchSse.mockReset();
  });

  it("deletes throwaway sessions through the v2 API", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.deleteSession("ses_1");
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "DELETE",
        url: "http://127.0.0.1:4096/api/session/ses_1?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
      }),
    );
  });

  it("follows an external session move without replacing the client", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/old");
    client.setDirectory("/new");
    await client.deleteSession("ses_1");
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/session/ses_1?directory=%2Fnew&location%5Bdirectory%5D=%2Fnew",
      }),
    );
  });

  it("creates sessions with a location and v2 permission rules", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({ data: { id: "ses_1" } }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(
      client.createSession({
        permission: [{ permission: "*", pattern: "*", action: "ask" }],
      }),
    ).resolves.toEqual({ id: "ses_1" });
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        url: "http://127.0.0.1:4096/api/session?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        body: JSON.stringify({
          location: { directory: "/repo" },
          permissions: [{ action: "*", resource: "*", effect: "ask" }],
        }),
      }),
    );
  });

  it("treats a 204 session update as a completed write", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({ status: 204, body: "" });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(
      client.updateSession("ses_1", { title: "Renamed" }),
    ).resolves.toBeUndefined();
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "PATCH",
        url: "http://127.0.0.1:4096/api/session/ses_1?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        body: JSON.stringify({ title: "Renamed" }),
      }),
    );
  });

  it("flags background service requests for the Rust credential", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({ data: [] }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await client.listModels();

    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        opencodeAuth: true,
        headers: expect.not.objectContaining({
          Authorization: expect.any(String),
        }),
      }),
    );
  });

  it("can request the global v2 catalog without a directory context", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({ data: [] }),
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "");

    await client.listModels();

    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "http://127.0.0.1:4096/api/model",
        opencodeAuth: true,
        headers: {},
      }),
    );
  });

  it("sets model and agent before queueing a prompt", async () => {
    mocks.harnessHttp.mockImplementation(async (request) => {
      if (new URL(request.url).pathname === "/api/model") {
        return {
          status: 200,
          body: JSON.stringify([
            {
              providerID: "openai",
              id: "gpt-5.4",
              modelID: "gpt-5.4",
              variants: [{ id: "high" }, { id: "low" }],
            },
          ]),
        };
      }
      return { status: 200, body: "" };
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await client.promptAsync({
      sessionID: "ses_1",
      model: { providerID: "openai", modelID: "gpt-5.4" },
      agent: "build",
      variant: "high",
      parts: [
        { type: "text", text: "Fix it" },
        {
          type: "file",
          mime: "image/png",
          filename: "bug.png",
          url: "data:image/png;base64,YWJj",
        },
      ],
    });

    expect(
      mocks.harnessHttp.mock.calls.map(([request]) => ({
        path: new URL(request.url).pathname,
        body: request.body ? JSON.parse(request.body) : undefined,
      })),
    ).toEqual([
      {
        path: "/api/model",
        body: undefined,
      },
      {
        path: "/api/session/ses_1/agent",
        body: { agent: "build" },
      },
      {
        path: "/api/session/ses_1/model",
        body: {
          model: {
            providerID: "openai",
            id: "gpt-5.4",
            variant: "high",
          },
        },
      },
      {
        path: "/api/session/ses_1/prompt",
        body: {
          text: "Fix it",
          files: [{ uri: "data:image/png;base64,YWJj", name: "bug.png" }],
          delivery: "queue",
        },
      },
    ]);

    await client.promptAsync({
      sessionID: "ses_1",
      model: { providerID: "openai", modelID: "gpt-5.4" },
      agent: "build",
      variant: "high",
      parts: [{ type: "text", text: "Continue" }],
    });
    // Each prompt re-asserts model and agent: another client may have
    // changed the selection since the last turn.
    expect(mocks.harnessHttp).toHaveBeenCalledTimes(7);
    expect(
      mocks.harnessHttp.mock.calls.slice(4).map(
        ([request]) => new URL(request.url).pathname,
      ),
    ).toEqual([
      "/api/session/ses_1/agent",
      "/api/session/ses_1/model",
      "/api/session/ses_1/prompt",
    ]);
  });

  it("rejects a variant the server does not list before prompting", async () => {
    mocks.harnessHttp.mockImplementation(async (request) => {
      if (new URL(request.url).pathname === "/api/model") {
        return {
          status: 200,
          body: JSON.stringify([
            {
              providerID: "openai",
              id: "gpt-5.4",
              modelID: "gpt-5.4",
              variants: [{ id: "high" }, { id: "low" }],
            },
          ]),
        };
      }
      return { status: 200, body: "" };
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await expect(
      client.promptAsync({
        sessionID: "ses_1",
        model: { providerID: "openai", modelID: "gpt-5.4" },
        variant: "bogus",
        parts: [{ type: "text", text: "Fix it" }],
      }),
    ).rejects.toThrow(/bogus/);

    expect(
      mocks.harnessHttp.mock.calls.map(
        ([request]) => new URL(request.url).pathname,
      ),
    ).toEqual(["/api/model"]);
  });

  it("keeps the flat v2 prompt body the server accepts", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");

    await client.promptAsync({
      sessionID: "ses_1",
      model: { providerID: "openai", modelID: "gpt-5.4" },
      parts: [{ type: "text", text: "Fix it" }],
    });

    const prompt = mocks.harnessHttp.mock.calls.find(
      ([request]) => new URL(request.url).pathname === "/api/session/ses_1/prompt",
    );
    expect(prompt).toBeDefined();
    const body = JSON.parse(prompt![0].body) as Record<string, unknown>;
    expect(body).toMatchObject({ text: "Fix it", delivery: "queue" });
    expect(body).not.toHaveProperty("parts");
  });

  it("normalizes v2 permission events and routes replies through the session", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    const events: Record<string, unknown>[] = [];
    await client.subscribeEvents("thread", (event) => events.push(event));

    receive?.(
      JSON.stringify({
        id: "evt_1",
        type: "permission.asked",
        data: {
          id: "per_1",
          sessionID: "ses_1",
          action: "bash",
          resources: ["npm test"],
        },
      }),
    );
    expect(events[0]).toMatchObject({
      type: "permission.asked",
      properties: {
        id: "per_1",
        sessionID: "ses_1",
        permission: "bash",
        patterns: ["npm test"],
      },
    });

    await client.replyPermission("per_1", "once");
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        url: "http://127.0.0.1:4096/api/session/ses_1/permission/per_1/reply?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        body: JSON.stringify({ decision: "once" }),
      }),
    );
  });

  it("treats a reply settled by another client as a no-op", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.subscribeEvents("thread", () => {});

    receive?.(
      JSON.stringify({
        type: "permission.asked",
        data: { id: "per_race", sessionID: "ses_1", action: "bash" },
      }),
    );
    receive?.(
      JSON.stringify({
        type: "permission.replied",
        data: { requestID: "per_race", sessionID: "ses_1" },
      }),
    );

    await expect(
      client.replyPermission("per_race", "once"),
    ).resolves.toBeUndefined();
    expect(mocks.harnessHttp).not.toHaveBeenCalled();
  });

  it("maps v2 forms onto questions and sends keyed answers", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    const events: Record<string, unknown>[] = [];
    await client.subscribeEvents("thread", (event) => events.push(event));
    receive?.(
      JSON.stringify({
        type: "form.created",
        data: {
          form: {
            id: "frm_1",
            sessionID: "ses_1",
            fields: [
              {
                key: "strategy",
                type: "multiselect",
                prompt: "Choose strategies",
                options: [{ label: "Fast" }, { label: "Safe" }],
              },
            ],
          },
        },
      }),
    );

    expect(events[0]).toMatchObject({
      type: "question.asked",
      properties: {
        id: "frm_1",
        sessionID: "ses_1",
        questions: [
          {
            id: "strategy",
            question: "Choose strategies",
            multiple: true,
          },
        ],
      },
    });
    await client.replyQuestion("frm_1", [["Fast", "Safe"]]);
    expect(mocks.harnessHttp).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        url: "http://127.0.0.1:4096/api/session/ses_1/form/frm_1/reply?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
        body: JSON.stringify({
          answer: { strategy: ["Fast", "Safe"] },
        }),
      }),
    );
  });

  it("always answers multiselect fields with a list, even for zero or one choice", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.subscribeEvents("thread", () => undefined);
    const sendForm = (id: string) =>
      receive?.(
        JSON.stringify({
          type: "form.created",
          data: {
            form: {
              id,
              sessionID: "ses_1",
              fields: [
                {
                  key: "strategy",
                  type: "multiselect",
                  options: [
                    { label: "Fast", value: "fast" },
                    { label: "Safe", value: "safe" },
                  ],
                },
                {
                  key: "mode",
                  type: "select",
                  options: [{ label: "Quick" }, { label: "Deep" }],
                },
              ],
            },
          },
        }),
      );
    sendForm("frm_1");
    sendForm("frm_2");

    await client.replyQuestion("frm_1", [["Fast"], ["Quick"]]);
    await client.replyQuestion("frm_2", [[], ["Deep"]]);
    const bodies = mocks.harnessHttp.mock.calls.map(([input]) => input.body);
    expect(bodies.at(-2)).toBe(
      JSON.stringify({ answer: { strategy: ["fast"], mode: "Quick" } }),
    );
    expect(bodies.at(-1)).toBe(
      JSON.stringify({ answer: { strategy: [], mode: "Deep" } }),
    );
  });

  it("answers boolean form fields only on exact yes/true", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.subscribeEvents("thread", () => undefined);
    const sendForm = (id: string) =>
      receive?.(
        JSON.stringify({
          type: "form.created",
          data: {
            form: {
              id,
              sessionID: "ses_1",
              fields: [{ key: "confirm", type: "boolean" }],
            },
          },
        }),
      );
    sendForm("frm_1");
    sendForm("frm_2");
    sendForm("frm_3");

    await client.replyQuestion("frm_1", [["yesterday"]]);
    await client.replyQuestion("frm_2", [["not true"]]);
    await client.replyQuestion("frm_3", [[" yes "]]);
    const bodies = mocks.harnessHttp.mock.calls.map(([input]) => input.body);
    expect(bodies.at(-3)).toBe(JSON.stringify({ answer: { confirm: false } }));
    expect(bodies.at(-2)).toBe(JSON.stringify({ answer: { confirm: false } }));
    expect(bodies.at(-1)).toBe(JSON.stringify({ answer: { confirm: true } }));
  });

  it("leaves blank number fields unanswered and passes non-numbers through", async () => {
    let receive: ((data: string) => void) | undefined;
    mocks.watchSse.mockImplementation(
      (_id: string, callback: (data: string) => void) => {
        receive = callback;
      },
    );
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await client.subscribeEvents("thread", () => undefined);
    const sendForm = (id: string) =>
      receive?.(
        JSON.stringify({
          type: "form.created",
          data: {
            form: {
              id,
              sessionID: "ses_1",
              fields: [
                { key: "count", type: "integer" },
                { key: "ratio", type: "number" },
              ],
            },
          },
        }),
      );
    sendForm("frm_1");
    sendForm("frm_2");

    await client.replyQuestion("frm_1", [[" 3 "], []]);
    await client.replyQuestion("frm_2", [[""], ["~0.5"]]);
    const bodies = mocks.harnessHttp.mock.calls.map(([input]) => input.body);
    expect(bodies.at(-2)).toBe(JSON.stringify({ answer: { count: 3 } }));
    expect(bodies.at(-1)).toBe(JSON.stringify({ answer: { ratio: "~0.5" } }));
  });
});

describe("OpenCodeClient message timeline", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
  });

  it("reads every page oldest first and follows the cursor", async () => {
    mocks.harnessHttp
      .mockResolvedValueOnce({
        status: 200,
        body: JSON.stringify({
          data: [
            { id: "msg_1", type: "user", content: [] },
            { id: "msg_2", type: "assistant", content: [] },
          ],
          cursor: { previous: null, next: "cursor-2" },
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        body: JSON.stringify({
          data: [{ id: "msg_3", type: "assistant", content: [] }],
          cursor: { previous: "cursor-1", next: null },
        }),
      });

    const messages = await new OpenCodeClient(
      "http://127.0.0.1:4096",
      "/repo",
    ).getMessages("ses_1");

    expect(messages.map((message) => message.info?.id)).toEqual([
      "msg_1",
      "msg_2",
      "msg_3",
    ]);
    const [first, second] = mocks.harnessHttp.mock.calls.map(([request]) =>
      new URL(request.url),
    );
    expect(first?.searchParams.get("order")).toBe("asc");
    expect(first?.searchParams.get("limit")).toBe("200");
    expect(first?.searchParams.has("cursor")).toBe(false);
    // A cursor carries the order; sending order again is rejected by v2.
    expect(second?.searchParams.get("cursor")).toBe("cursor-2");
    expect(second?.searchParams.has("order")).toBe(false);
  });

  it("stops at the requested tail when reading newest first", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify({
        data: [
          { id: "msg_3", type: "assistant", content: [] },
          { id: "msg_2", type: "user", content: [] },
        ],
        cursor: { previous: null, next: "older" },
      }),
    });

    const messages = await new OpenCodeClient(
      "http://127.0.0.1:4096",
      "/repo",
    ).getMessages("ses_1", { order: "desc", maxMessages: 2 });

    expect(messages.map((message) => message.info?.id)).toEqual([
      "msg_3",
      "msg_2",
    ]);
    expect(mocks.harnessHttp).toHaveBeenCalledTimes(1);
    const url = new URL(mocks.harnessHttp.mock.calls[0]![0].url);
    expect(url.searchParams.get("order")).toBe("desc");
    expect(url.searchParams.get("limit")).toBe("2");
    expect(url.searchParams.has("cursor")).toBe(false);
  });

  it("keeps reading a 2.1.x bare message array", async () => {
    mocks.harnessHttp.mockResolvedValueOnce({
      status: 200,
      body: JSON.stringify([
        { id: "msg_1", type: "user", content: [] },
        { id: "msg_2", type: "assistant", content: [] },
      ]),
    });

    const messages = await new OpenCodeClient(
      "http://127.0.0.1:4096",
      "/repo",
    ).getMessages("ses_1");

    expect(messages.map((message) => message.info?.id)).toEqual([
      "msg_1",
      "msg_2",
    ]);
  });
});

describe("OpenCodeClient interruption failures", () => {
  beforeEach(() => {
    mocks.harnessHttp.mockReset();
    mocks.harnessHttp.mockResolvedValue({ status: 500, body: "unavailable" });
  });

  it("rejects when interrupt fails", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await expect(client.abortSession("ses_1")).rejects.toThrow();
  });

  it("rejects when a throwaway delete fails", async () => {
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    await expect(client.deleteSession("ses_1")).rejects.toThrow();
  });
});
