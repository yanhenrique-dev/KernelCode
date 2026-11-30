// @vitest-environment happy-dom
/**
 * Contract checks against traffic captured from the installed OpenCode 2.4.2
 * service. The fixtures are real HTTP bodies and SSE frames, anonymized only
 * for ids and local paths; these tests prove the client still parses them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
import {
  flattenOpenCodeModels,
  parseV2Agents,
  parseV2Catalog,
} from "./opencodeCatalog";
import { parseMcpServers } from "./opencodeClientParsers";
import { parseOpenCodeV2Frame } from "./opencodeV2Events";

type CatalogFixture = {
  models: unknown[];
  providers: unknown[];
  agents: unknown[];
  defaultModel: Record<string, unknown>;
};
type MessagesFixture = { page1: unknown; page2: unknown };
type McpFixture = { response: unknown };

/** The single cast is the JSON boundary; fixtures stay precise after it. */
function fixture<T>(name: string): T {
  return JSON.parse(
    readFileSync(
      join(
        process.cwd(),
        "src/integrations/harness/providers/opencode/__fixtures__/2.4.2",
        name,
      ),
      "utf8",
    ),
  ) as T;
}

function respond(body: unknown) {
  return { status: 200, body: JSON.stringify(body) };
}

beforeEach(() => {
  mocks.harnessHttp.mockReset();
});

describe("OpenCode 2.4.2 live contract", () => {
  it("parses the captured model, provider, agent and default-model bodies", async () => {
    const catalog = fixture<CatalogFixture>("catalog.json");
    mocks.harnessHttp.mockImplementation(async ({ url }: { url: string }) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/model")) return respond(catalog.models);
      if (path.endsWith("/provider")) return respond(catalog.providers);
      if (path.endsWith("/agent")) return respond(catalog.agents);
      if (path.endsWith("/model/default")) return respond(catalog.defaultModel);
      throw new Error(`unexpected route ${path}`);
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    const [models, providers, agents, fallback] = await Promise.all([
      client.listModels(),
      client.listProviders(),
      client.listAgents(),
      client.getDefaultModel(),
    ]);
    const parsed = parseV2Catalog(models, providers);
    const flattened = flattenOpenCodeModels(
      parsed,
      parseV2Agents(agents),
    );
    expect(parsed.connected).toEqual(["opencode", "opencode-go"]);
    expect(flattened.length).toBe(catalog.models.length);
    const seaglass = flattened.find(
      (model) => model.nativeId === "opencode/seaglass-alpha-free",
    );
    expect(seaglass).toMatchObject({
      nativeId: "opencode/seaglass-alpha-free",
      contextWindow: 1048576,
    });
    expect(seaglass?.settings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "variant" }),
        expect.objectContaining({
          id: "agent",
          value: "build",
        }),
      ]),
    );
    expect(fallback).toEqual({
      providerID: "opencode",
      modelID: "seaglass-alpha-free",
      alias: "seaglass-alpha-free",
    });
  });

  it("walks the captured cursor-paginated message route", async () => {
    const pages = fixture<MessagesFixture>("messages.json");
    let page = 0;
    mocks.harnessHttp.mockImplementation(async ({ url }: { url: string }) => {
      const parsed = new URL(url);
      expect(parsed.pathname).toMatch(/\/session\/[^/]+\/message$/);
      page += 1;
      if (page === 1) return respond(pages.page1);
      if (page === 2) return respond(pages.page2);
      return respond({ data: [], cursor: { next: null } });
    });
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    const messages = await client.getMessages("ses_2422_1");
    expect(messages.map((message) => message.info?.id)).toEqual([
      "msg_2422_1",
      "msg_2422_2",
      "msg_2422_3",
      "msg_2422_4",
    ]);
    expect(mocks.harnessHttp).toHaveBeenCalledTimes(3);
    const assistant = messages[2];
    expect(assistant).toMatchObject({ info: { type: "assistant" } });
    expect(
      (assistant.parts ?? []).map(
        (part) => (part as { type?: string }).type,
      ),
    ).toEqual(["reasoning", "tool"]);
  });

  it("reads connected, failed and needs_auth MCP states", async () => {
    const { response } = fixture<McpFixture>("mcp.json");
    mocks.harnessHttp.mockResolvedValue(respond(response));
    const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
    const servers = await client.listMcp();
    expect(parseMcpServers(response)).toEqual(servers);
    expect(servers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "kc-broken", status: "failed" }),
        expect.objectContaining({
          name: "kc-oauth",
          status: "needs_auth",
          error: "Unauthorized",
        }),
        expect.objectContaining({ name: "rbx-native", status: "connected" }),
      ]),
    );
  });

  it("reads a captured step.ended frame with its finish markers intact", () => {
    const lines = readFileSync(
      join(
        process.cwd(),
        "src/integrations/harness/providers/opencode/__fixtures__/2.4.2",
        "01-session-turn.jsonl",
      ),
      "utf8",
    )
      .split("\n")
      .filter((line) => line.trim().length > 0);
    const ended = lines
      .map((line) => JSON.parse(line) as { data?: Record<string, unknown> })
      .map((frame) => parseOpenCodeV2Frame(frame.data ?? {}))
      .find((frame) => frame?.type === "session.step.ended");

    expect(ended?.properties).toMatchObject({
      sessionID: "ses_2421_1",
      assistantMessageID: "msg_2421_3",
      finish: "stop",
      rawFinish: "stop",
      tokens: expect.objectContaining({ input: 2633, output: 3 }),
    });
  });
});
