// @vitest-environment happy-dom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const state = vi.hoisted(() => ({
  catalogModels: [] as unknown[],
  catalogProviders: [] as unknown[],
  catalogAgents: [] as unknown[],
  defaultModel: undefined as
    | { providerID: string; modelID: string; alias?: string }
    | undefined,
  binaryMissing: false,
  emptyFirstModelResponse: false,
  listModelsCalls: 0,
  sleeps: [] as number[],
  versionOutput: "opencode 2.5.0",
}));

vi.mock("./opencodeClient", () => ({
  OpenCodeClient: class {
    listModels() {
      state.listModelsCalls += 1;
      if (state.emptyFirstModelResponse) {
        state.emptyFirstModelResponse = false;
        return Promise.resolve([]);
      }
      return Promise.resolve(state.catalogModels);
    }
    listProviders() {
      return Promise.resolve(state.catalogProviders);
    }
    listAgents() {
      return Promise.resolve(state.catalogAgents);
    }
    getDefaultModel() {
      return Promise.resolve(state.defaultModel);
    }
  },
}));

vi.mock("./opencodeService", () => ({
  resolveOpenCodeV2Service: async () => ({
    url: "http://127.0.0.1:4096",
  }),
}));

vi.mock("../../core/child", () => ({
  execChild: vi.fn(async () => state.versionOutput),
  resolveOpenCodeBinary: vi.fn(async () => {
    if (state.binaryMissing) {
      throw new Error("command not found: opencode");
    }
    return { path: "/fake/opencode" };
  }),
}));

vi.mock("../../../../platform/tauri/fs", () => ({
  homeDir: async () => "/home/fake",
}));

import {
  flattenOpenCodeModels,
  loadOpenCodeCatalog,
  parseModelsCliOutput,
  parseV2Catalog,
  setCatalogProbeSleep,
} from "./opencodeCatalog";
import { execChild } from "../../core/child";
import { parseOpenCodeModelSlug } from "./opencodeProtocol";
import { CatalogError, resetCatalog, setCatalog } from "../../../../features/sessions/model/catalog";
import {
  defaultModelId,
  nativeModelId,
  preferredModelId,
  resetHarnessModelOverlays,
  resolveModel,
  saveDefaultModel,
} from "../../../../features/sessions/model/models";

const stubModel = {
  id: "openai/gpt-5.6",
  modelID: "gpt-5.6",
  providerID: "openai",
  name: "GPT-5.6",
  limit: { context: 200000 },
};

beforeEach(() => {
  resetCatalog();
  resetHarnessModelOverlays();
  localStorage.clear();
  state.binaryMissing = false;
  state.emptyFirstModelResponse = false;
  state.listModelsCalls = 0;
  state.sleeps = [];
  setCatalogProbeSleep(async (ms) => {
    state.sleeps.push(ms);
  });
  state.versionOutput = "opencode 2.5.0";
  state.catalogModels = [stubModel];
  state.catalogProviders = [{ id: "openai", name: "OpenAI" }];
  state.catalogAgents = [];
  state.defaultModel = undefined;
});

afterEach(() => {
  resetCatalog();
  resetHarnessModelOverlays();
  localStorage.clear();
});

async function loaded() {
  const result = await loadOpenCodeCatalog();
  setCatalog("opencode", result.models, result.defaultId, "live");
  return result;
}

describe("OpenCode catalog discovery", () => {
  it("returns the models and their provider metadata", async () => {
    const result = await loadOpenCodeCatalog();

    expect(result.models[0]!.name).toBe("GPT-5.6");
    expect(result.models[0]!.provider).toEqual({
      id: "openai",
      name: "OpenAI",
    });
  });

  it("retries a transient empty catalog", async () => {
    state.emptyFirstModelResponse = true;

    const result = await loadOpenCodeCatalog();

    expect(result.models.map((model) => model.name)).toEqual(["GPT-5.6"]);
    expect(state.listModelsCalls).toBe(2);
    expect(state.sleeps).toEqual([500]);
  });

  it("throws models-empty after the retry budget", async () => {
    state.catalogModels = [];

    await expect(loadOpenCodeCatalog()).rejects.toMatchObject({
      reason: "models-empty",
    });
    expect(state.listModelsCalls).toBe(6);
    expect(state.sleeps).toEqual([500, 1_000, 2_000, 4_000, 8_000]);
  });

  it("throws no-binary when the CLI is missing", async () => {
    state.binaryMissing = true;

    await expect(loadOpenCodeCatalog()).rejects.toBeInstanceOf(CatalogError);
    await expect(loadOpenCodeCatalog()).rejects.toMatchObject({
      reason: "no-binary",
    });
  });

  it("throws probe-failed when the version probe cannot run", async () => {
    vi.mocked(execChild).mockRejectedValueOnce(new Error("spawn failed"));

    await expect(loadOpenCodeCatalog()).rejects.toMatchObject({
      reason: "probe-failed",
    });
  });

  it("throws unsupported-version for an old CLI", async () => {
    state.versionOutput = "opencode 2.0.1";

    await expect(loadOpenCodeCatalog()).rejects.toMatchObject({
      reason: "unsupported-version",
    });
  });

  it("throws parse-error for unreadable version output", async () => {
    state.versionOutput = "opencode version";

    await expect(loadOpenCodeCatalog()).rejects.toMatchObject({
      reason: "parse-error",
    });
  });

  it("resolves a legacy saved bare slug to the live provider id", async () => {
    saveDefaultModel("opencode", "opencode:glm-5");
    state.catalogModels = [
      { ...stubModel },
      {
        id: "zai-coding-plan/glm-5",
        modelID: "glm-5",
        providerID: "zai-coding-plan",
        name: "GLM 5",
        limit: { context: 200000 },
      },
    ];
    state.catalogProviders = [
      { id: "openai", name: "OpenAI" },
      { id: "zai-coding-plan", name: "Z.ai" },
    ];

    await loaded();

    const resolved = resolveModel("opencode", preferredModelId("opencode"));
    expect(parseOpenCodeModelSlug(nativeModelId(resolved))).toEqual({
      providerID: "zai-coding-plan",
      modelID: "glm-5",
    });
  });

  it("prefers the server default model for a new session", async () => {
    state.defaultModel = {
      providerID: "openai",
      modelID: "gpt-5.6",
      alias: "gpt-5.6",
    };

    await loaded();

    expect(defaultModelId("opencode")).toBe("opencode:openai/gpt-5.6");
    expect(preferredModelId("opencode")).toBe("opencode:openai/gpt-5.6");
  });
});

describe("OpenCode CLI model parsing", () => {
  it("skips JSON that is not a model object instead of crashing", () => {
    const output = ["openai/gpt-5", "null", "openai/gpt-6", "[]"].join("\n");

    expect(() => parseModelsCliOutput(output)).not.toThrow();
    expect(parseModelsCliOutput(output).providers.size).toBe(0);
  });

  it("keeps a prototype-shaped model id as an ordinary entry", () => {
    const output = [
      "openai/__proto__",
      '{"id":"__proto__","name":"Odd"}',
    ].join("\n");

    const { providers } = parseModelsCliOutput(output);
    expect(Object.keys(providers.get("openai")?.models ?? {})).toEqual([
      "__proto__",
    ]);
  });
});

describe("OpenCode catalog limits", () => {
  it("keeps a valid context window and drops unusable ones", () => {
    const { providers, connected } = parseV2Catalog(
      [
        {
          providerID: "openai",
          id: "good",
          name: "Good",
          limit: { context: 200000, input: 150000, output: 50000 },
        },
        {
          providerID: "openai",
          id: "infinite",
          limit: {
            context: Number.POSITIVE_INFINITY,
            input: Number.NaN,
            output: -1,
          },
        },
        { providerID: "openai", id: "negative", limit: { context: -1 } },
        { providerID: "openai", id: "zero", limit: { context: 0 } },
        { providerID: "openai", id: "missing" },
      ],
      [{ id: "openai", name: "OpenAI" }],
    );

    const models = flattenOpenCodeModels({ providers, connected }, []);
    const windowByNativeId = new Map(
      models.map((model) => [model.nativeId, model.contextWindow]),
    );

    expect(models).toHaveLength(5);
    expect(windowByNativeId.get("openai/good")).toBe(200000);
    expect(windowByNativeId.get("openai/infinite")).toBeUndefined();
    expect(windowByNativeId.get("openai/negative")).toBeUndefined();
    expect(windowByNativeId.get("openai/zero")).toBeUndefined();
    expect(windowByNativeId.get("openai/missing")).toBeUndefined();
  });
});
