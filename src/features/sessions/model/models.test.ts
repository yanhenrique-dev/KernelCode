import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  defaultModelId,
  defaultModelSettings,
  defaultSessionChoice,
  findModel,
  hasLiveCatalog,
  hasProbedCatalog,
  loadDefaultModels,
  loadHiddenPickerProviders,
  loadLastModelSettings,
  matchModelSource,
  mergeModelSettings,
  nativeModelId,
  preferredModelId,
  preferredModelSettings,
  recentPickerModels,
  resetHarnessModelOverlays,
  resolveModel,
  saveDefaultModel,
  saveLastModelChoice,
  saveRecentModelChoice,
  setHarnessModels,
  type AgentModel,
} from "./models";

const store = new Map<string, string>();

beforeEach(() => {
  resetHarnessModelOverlays();
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("handles an explicit empty model and an unknown native id", () => {
  const empty = resolveModel("opencode", "");
  expect(empty.id).toBe("");
  expect(empty.nativeId).toBe("");

  expect(nativeModelId("unknown/model")).toBe("unknown/model");
});

it("builds default settings with and without model options", () => {
  const withSettings = {
    id: "opencode:settings",
    harness: "opencode" as const,
    name: "Settings",
    settings: [
      {
        id: "variant",
        label: "Variant",
        kind: "select" as const,
        value: "high",
        options: [{ value: "high", label: "High" }],
      },
    ],
  };
  expect(defaultModelSettings(withSettings)).toEqual({ variant: "high" });
  expect(
    defaultModelSettings({
      id: "opencode:plain",
      harness: "opencode",
      name: "Plain",
    }),
  ).toEqual({});
});

it("tolerates corrupt last settings and malformed hidden providers", () => {
  store.set("kernelcode.lastModelSettings", "{not json");
  expect(loadLastModelSettings()).toEqual({});

  store.set("kernelcode.hiddenPickerProviders", "null");
  expect(loadHiddenPickerProviders()).toEqual([]);
  store.set("kernelcode.hiddenPickerProviders", "{not json");
  expect(loadHiddenPickerProviders()).toEqual([]);
  store.set(
    "kernelcode.hiddenPickerProviders",
    JSON.stringify([1, "opencode", "unknown"]),
  );
  expect(loadHiddenPickerProviders()).toEqual(["opencode"]);
});

it("tolerates corrupt defaults and blocked default writes", () => {
  store.set("kernelcode.defaultModels", "null");
  expect(loadDefaultModels()).toEqual({});
  store.set("kernelcode.defaultModels", "{not json");
  expect(loadDefaultModels()).toEqual({});

  const set = vi.spyOn(store, "set").mockImplementation(() => {
    throw new Error("quota");
  });
  expect(() => saveDefaultModel("opencode", "opencode:saved")).not.toThrow();
  set.mockRestore();
});

it("keeps the native id of a bundled model", () => {
  expect(nativeModelId("opencode:glm-5")).toBe("glm-5");
});

it("prefers a saved default, then the last choice, then the catalog default", () => {
  expect(preferredModelId("opencode")).toBe(defaultModelId("opencode"));

  saveLastModelChoice("opencode", "opencode:last");
  expect(preferredModelId("opencode")).toBe("opencode:last");

  saveDefaultModel("opencode", "opencode:saved");
  expect(preferredModelId("opencode")).toBe("opencode:saved");
});

it("pins the current model into recent picks once and drops hidden ones", () => {
  const current = {
    id: "opencode:current",
    harness: "opencode" as const,
    name: "Current",
  };
  const other = {
    id: "opencode:other",
    harness: "opencode" as const,
    name: "Other",
  };
  const all = new Map([
    [current.id, current],
    [other.id, other],
  ]);
  const find = (id: string) => all.get(id);

  expect(
    recentPickerModels(
      current,
      [{ harness: "opencode", model: current.id }],
      find,
      ["opencode"],
    ),
  ).toEqual([current]);

  expect(
    recentPickerModels(
      current,
      [{ harness: "opencode", model: other.id }],
      find,
      ["opencode"],
    ),
  ).toEqual([other, current]);

  expect(
    recentPickerModels(
      current,
      [{ harness: "opencode", model: other.id }],
      find,
      [],
    ),
  ).toEqual([]);

  setHarnessModels("opencode", []);
});

it("handles ambiguous and empty native slugs", () => {
  setHarnessModels("opencode", [
    {
      id: "opencode:a/glm-5",
      harness: "opencode",
      name: "GLM A",
      nativeId: "a/glm-5",
    },
    {
      id: "opencode:b/glm-5",
      harness: "opencode",
      name: "GLM B",
      nativeId: "b/glm-5",
    },
  ]);

  expect(resolveModel("opencode", "opencode:glm-5").id).toBeDefined();
  expect(resolveModel("opencode", "opencode:").id).toBeDefined();
  expect(resolveModel("opencode", "opencode:-").id).toBeDefined();
});

it("merges model settings with and without a current choice", () => {
  const model: AgentModel = {
    id: "opencode:settings",
    harness: "opencode",
    name: "Settings",
    settings: [
      {
        id: "variant",
        label: "Variant",
        kind: "select",
        value: "high",
        options: [
          { value: "high", label: "High" },
          { value: "max", label: "Max" },
        ],
      },
    ],
  };

  expect(mergeModelSettings(model)).toEqual({ variant: "high" });
  expect(mergeModelSettings(model, { variant: "max" })).toEqual({
    variant: "max",
  });
  expect(mergeModelSettings(model, { variant: "unknown" })).toEqual({
    variant: "high",
  });
});

it("reads empty and filtered default maps", () => {
  store.clear();
  expect(loadLastModelSettings()).toEqual({});
  expect(loadHiddenPickerProviders()).toEqual([]);
  expect(loadDefaultModels()).toEqual({});

  store.set(
    "kernelcode.defaultModels",
    JSON.stringify({ opencode: "opencode:saved", bad: 1, other: "x" }),
  );
  expect(loadDefaultModels()).toEqual({ opencode: "opencode:saved" });
});

it("keeps a saved model instead of relabeling it as the harness default", () => {
  const model = resolveModel("opencode", "opencode:hy4-flash-free-high");

  expect(model.id).toBe("opencode:hy4-flash-free-high");
  expect(model.name).not.toBe("GLM 5");
});

it("still uses the harness default when no model is named", () => {
  expect(resolveModel("opencode").id).toBe("opencode:glm-5");
});

it("labels a saved model from its slug until the catalog arrives", () => {
  const model = resolveModel("opencode", "opencode:opencode-go/deepseek-v4.1-flash");

  expect(model.id).toBe("opencode:opencode-go/deepseek-v4.1-flash");
  expect(model.name).toBe("DeepSeek V4.1 Flash");
  expect(model.nativeId).toBe("opencode-go/deepseek-v4.1-flash");
});

it("drops the provider prefix from a stand-in model label", () => {
  const model = resolveModel("opencode", "opencode:openai/gpt-5.6");

  expect(model.name).toBe("GPT 5.6");
  expect(model.nativeId).toBe("openai/gpt-5.6");
});

it("tells a probed catalog apart from the saved copy", () => {
  const saved = {
    id: "opencode:saved",
    harness: "opencode" as const,
    name: "Saved",
  };

  expect(hasProbedCatalog("opencode")).toBe(false);
  setHarnessModels("opencode", [saved], undefined, { fromCache: true });
  expect(hasLiveCatalog("opencode")).toBe(true);
  expect(hasProbedCatalog("opencode")).toBe(false);

  setHarnessModels("opencode", [saved]);
  expect(hasProbedCatalog("opencode")).toBe(true);
});

it("keeps the default when a refreshed catalog lists a new model first", () => {
  const stable = { id: "opencode:stable", harness: "opencode" as const, name: "Stable" };
  const next = { id: "opencode:next", harness: "opencode" as const, name: "Next" };
  setHarnessModels("opencode", [stable, next]);
  expect(defaultModelId("opencode")).toBe(stable.id);

  const fresh = { id: "opencode:fresh", harness: "opencode" as const, name: "Fresh" };
  setHarnessModels("opencode", [fresh, stable, next]);
  expect(defaultModelId("opencode")).toBe(stable.id);
});

it("honors an explicit saved default over a new catalog favorite", () => {
  store.set(
    "kernelcode.defaultModels",
    JSON.stringify({ opencode: "opencode:picked" }),
  );
  setHarnessModels("opencode", [
    { id: "opencode:fresh", harness: "opencode", name: "Fresh" },
    { id: "opencode:picked", harness: "opencode", name: "Picked" },
  ]);
  expect(defaultModelId("opencode")).toBe("opencode:picked");
});

const effortModel: AgentModel = {
  id: "opencode:effort-test",
  harness: "opencode",
  name: "Effort test",
  settings: [
    {
      id: "variant",
      label: "Thinking",
      kind: "select",
      value: "high",
      options: [
        { value: "high", label: "High" },
        { value: "max", label: "Max" },
      ],
    },
  ],
};

it("keeps a session's explicit effort over the last global choice", () => {
  setHarnessModels("opencode", [effortModel]);
  store.set(
    "kernelcode.lastModelSettings",
    JSON.stringify({ variant: "high" }),
  );

  expect(
    preferredModelSettings(effortModel, { variant: "max" }),
  ).toEqual({ variant: "max" });
});

it("uses the last global effort when the session has no explicit one", () => {
  setHarnessModels("opencode", [effortModel]);
  store.set(
    "kernelcode.lastModelSettings",
    JSON.stringify({ variant: "max" }),
  );

  expect(preferredModelSettings(effortModel, {})).toEqual({ variant: "max" });
});

it("matches every model when the search needle is empty", () => {
  expect(matchModelSource(alphaModel(), "")).toBe(true);
});

it("matches a model by name", () => {
  expect(matchModelSource(alphaModel(), "alpha")).toBe(true);
});

it("matches a model by id", () => {
  expect(matchModelSource(alphaModel(), "provider:alpha")).toBe(true);
});

it("matches a model by provider name and id", () => {
  expect(matchModelSource(alphaModel(), "provider")).toBe(true);
  expect(matchModelSource(alphaModel(), "provider-id")).toBe(true);
});

it("matches a model by harness title", () => {
  expect(matchModelSource(alphaModel(), "opencode")).toBe(true);
});

it("matches a lowercased needle against a mixed-case name", () => {
  expect(matchModelSource({ ...alphaModel(), name: "ALPHA" }, "alpha")).toBe(true);
});

it("rejects a needle with no match", () => {
  expect(matchModelSource(alphaModel(), "missing")).toBe(false);
});

function alphaModel(): AgentModel {
  return {
    id: "provider:alpha",
    harness: "opencode",
    name: "Alpha",
    provider: { id: "provider-id", name: "Provider" },
  };
}

it("starts a new session with no model on first run", () => {
  setHarnessModels("opencode", [
    { id: "opencode:picked", harness: "opencode", name: "Picked" },
  ]);
  expect(defaultSessionChoice().model).toBe("");
});

it("keeps an explicit empty model empty", () => {
  expect(resolveModel("opencode", "").id).toBe("");
});

it("inherits the last model the user picked", () => {
  setHarnessModels("opencode", [
    { id: "opencode:picked", harness: "opencode", name: "Picked" },
  ]);
  saveRecentModelChoice("opencode", "opencode:picked");
  expect(defaultSessionChoice().model).toBe("opencode:picked");
  expect(store.get("kernelcode.lastModel")).toContain("opencode:picked");
});

it("leaves a new session without a model when the last pick left the catalog", () => {
  setHarnessModels("opencode", [
    { id: "opencode:current", harness: "opencode", name: "Current" },
  ]);
  saveRecentModelChoice("opencode", "opencode:retired");
  expect(defaultSessionChoice().model).toBe("");
});

it("does not pin a stand-in current model into RECENTES", () => {
  setHarnessModels("opencode", [
    { id: "opencode:current", harness: "opencode", name: "Current" },
  ]);
  const standIn = resolveModel("opencode", "missing-model");
  expect(
    recentPickerModels(standIn, [], findModel, ["opencode"]),
  ).toEqual([]);
});
