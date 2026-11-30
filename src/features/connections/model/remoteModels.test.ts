import { afterEach, expect, it, vi } from "vitest";
import {
  carryModelSettings,
  findRemoteModel,
  remoteModelControls,
  sameModelSettings,
} from "./remoteModels";
import type { AgentModel } from "../../sessions/model/models";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const effort = {
  id: "effort",
  label: "Reasoning",
  kind: "select" as const,
  value: "high",
  options: ["low", "high", "xhigh"].map((value) => ({ value, label: value })),
};
const opus: AgentModel = {
  id: "claude:opus-4-6",
  harness: "opencode",
  name: "Opus",
  nativeId: "claude-opus-4-6",
  settings: [effort],
};

it("matches saved models across catalog id schemes, preferring exact ids", () => {
  expect(findRemoteModel([opus], "claude:opus-4.6")).toBe(opus);
  expect(findRemoteModel([opus], "claude-opus-4-6")).toBe(opus);
  const alias = { ...opus, id: "claude:opus-4.6", nativeId: "opus" };
  expect(findRemoteModel([opus, alias], "claude:opus-4.6")).toBe(alias);
  expect(findRemoteModel([opus], "claude:sonnet-4-6")).toBeUndefined();
});

it("uses only catalog settings for a newly chosen model", () => {
  const catalog = { models: { opencode: [opus] }, errors: {} };
  expect(
    remoteModelControls(catalog, "opencode", opus.id, { context: "1m" }),
  ).toEqual({ model: opus, settings: [effort] });
});

it("describes an opencode model from built-in metadata when the host cannot", () => {
  const controls = remoteModelControls(
    undefined,
    "opencode",
    "opencode:glm-5",
    { effort: "high" },
    "opencode:glm-5",
  );
  expect(controls.fallback).toBe("no-catalog");
  expect(controls.settings.map((setting) => setting.id)).toEqual([
    "variant",
    "effort",
  ]);
});

it("keeps saved settings whose controls the built-in metadata no longer knows", () => {
  const controls = remoteModelControls(
    undefined,
    "opencode",
    "opencode:custom-model",
    { profile: "fast" },
    "opencode:custom-model",
  );
  expect(controls.settings).toEqual([
    expect.objectContaining({ id: "variant" }),
    {
      id: "profile",
      label: "profile",
      kind: "select",
      value: "fast",
      options: [{ value: "fast", label: "fast" }],
    },
  ]);
});

it("carries compatible choices to another model and compares settings by value", () => {
  expect(
    carryModelSettings([effort], { effort: "xhigh", fast: "true" }),
  ).toEqual({ effort: "xhigh" });
  expect(carryModelSettings([effort], { effort: "max" })).toEqual({
    effort: "high",
  });
  expect(sameModelSettings({ a: "1", b: "2" }, { b: "2", a: "1" })).toBe(true);
  expect(sameModelSettings({ a: "1" }, { a: "1", b: "2" })).toBe(false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("resolves fallback labels when the locale changes", () => {
  const label = () =>
    remoteModelControls(
      undefined,
      "opencode",
      "opencode:glm-5",
      { effort: "high" },
      "opencode:glm-5",
    ).settings.find((setting) => setting.id === "effort")?.label;
  expect(label()).toBe("Reasoning");
  const store = new Map([["kernelcode.locale", "pt-BR"]]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
  expect(label()).toBe("Raciocínio");
});
