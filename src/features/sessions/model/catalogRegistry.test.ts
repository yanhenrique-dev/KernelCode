// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vitest";
import {
  refreshHarnessCatalogs,
  registerHarness,
  resetHarnessRegistryForTests,
  type HarnessAdapter,
} from "../../../integrations/harness/core/registry";
import {
  applyCatalogCache,
  catalogDefaultId,
  catalogModels,
  catalogStatus,
  clearCatalogCache,
  rememberCatalog,
  resetCatalog,
} from "./catalog";
import { defaultModelId, resetHarnessModelOverlays } from "./models";
import { CatalogError } from "../../../integrations/harness/core/catalogError";

function adapterWith(
  overrides: Partial<HarnessAdapter> = {},
): HarnessAdapter {
  return {
    id: "opencode",
    live: true,
    sendTurn: async () => undefined,
    steerTurn: async () => undefined,
    cancelTurn: async () => undefined,
    respondApproval: () => {},
    stopSession: async () => undefined,
    forgetSession: async () => undefined,
    bindSession: () => {},
    ...overrides,
  };
}

const catalog = {
  models: [
    {
      id: "opencode:openai/gpt-5.6",
      harness: "opencode" as const,
      name: "GPT-5.6",
      nativeId: "openai/gpt-5.6",
    },
  ],
};

afterEach(() => {
  resetHarnessRegistryForTests();
  resetCatalog();
  resetHarnessModelOverlays();
  clearCatalogCache();
});

it("does nothing when no harness is requested", async () => {
  const loadCatalog = vi.fn(async () => catalog);
  registerHarness(adapterWith({ loadCatalog }));

  await refreshHarnessCatalogs([]);

  expect(loadCatalog).not.toHaveBeenCalled();
});

it("re-probes a live catalog whose saved copy is stale", async () => {
  const loadCatalog = vi.fn(async () => catalog);
  registerHarness(adapterWith({ loadCatalog }));

  await refreshHarnessCatalogs(["opencode"], { force: true });
  const raw = JSON.parse(
    localStorage.getItem("kernelcode.harnessCatalogCache") ?? "{}",
  ) as { opencode: { savedAt: number } };
  raw.opencode.savedAt = Date.now() - 7 * 60 * 60 * 1000;
  localStorage.setItem("kernelcode.harnessCatalogCache", JSON.stringify(raw));

  await refreshHarnessCatalogs(["opencode"]);

  expect(loadCatalog).toHaveBeenCalledTimes(2);
});

it("maps a plain probe error to probe-failed", async () => {
  registerHarness(
    adapterWith({
      loadCatalog: async () => {
        throw new Error("service crashed");
      },
    }),
  );

  await refreshHarnessCatalogs(["opencode"], { force: true });

  expect(catalogStatus("opencode")).toMatchObject({
    state: "failed",
    reason: "probe-failed",
  });
});

it("publishes the adapter catalog and picks a launchable default", async () => {
  registerHarness(adapterWith({ loadCatalog: async () => catalog }));

  await refreshHarnessCatalogs(["opencode"], { force: true });

  expect(catalogModels("opencode")?.[0]?.id).toBe("opencode:openai/gpt-5.6");
  expect(catalogDefaultId("opencode")).toBe("opencode:openai/gpt-5.6");
  expect(defaultModelId("opencode")).toBe("opencode:openai/gpt-5.6");
});

it("ignores an adapter that cannot load a catalog", async () => {
  registerHarness(adapterWith());

  await refreshHarnessCatalogs(["opencode"], { force: true });

  expect(catalogStatus("opencode").state).toBe("idle");
  expect(catalogModels("opencode")).toBeNull();
});

it("skips a fresh live catalog unless the refresh is forced", async () => {
  const loadCatalog = vi.fn(async () => catalog);
  registerHarness(adapterWith({ loadCatalog }));

  await refreshHarnessCatalogs(["opencode"], { force: true });
  await refreshHarnessCatalogs(["opencode"]);
  expect(loadCatalog).toHaveBeenCalledTimes(1);

  await refreshHarnessCatalogs(["opencode"], { force: true });
  expect(loadCatalog).toHaveBeenCalledTimes(2);
});

it("records a failed probe without dropping the models", async () => {
  rememberCatalog("opencode", catalog.models);
  expect(applyCatalogCache()).toBe(1);
  registerHarness(
    adapterWith({
      loadCatalog: async () => {
        throw new CatalogError("no-binary", "opencode is missing");
      },
    }),
  );

  await refreshHarnessCatalogs(["opencode"], { force: true });

  expect(catalogStatus("opencode")).toMatchObject({
    state: "failed",
    reason: "no-binary",
  });
  expect(catalogModels("opencode")).toHaveLength(1);
});

it("treats an empty catalog as a failure", async () => {
  registerHarness(adapterWith({ loadCatalog: async () => ({ models: [] }) }));

  await refreshHarnessCatalogs(["opencode"], { force: true });

  expect(catalogStatus("opencode")).toMatchObject({
    state: "failed",
    reason: "models-empty",
  });
});

it("bounds a hung probe with the deadline", async () => {
  registerHarness(
    adapterWith({ loadCatalog: () => new Promise(() => undefined) }),
  );

  await refreshHarnessCatalogs(["opencode"], {
    force: true,
    timeoutMs: 10,
  });

  expect(catalogStatus("opencode")).toMatchObject({
    state: "failed",
    reason: "probe-failed",
  });
});

it("deduplicates overlapping probes", async () => {
  let release!: () => void;
  const loadCatalog = vi.fn(
    () =>
      new Promise<{ models: typeof catalog.models }>((resolve) => {
        release = () => resolve(catalog);
      }),
  );
  registerHarness(adapterWith({ loadCatalog }));

  const first = refreshHarnessCatalogs(["opencode"], { force: true });
  const second = refreshHarnessCatalogs(["opencode"], { force: true });
  await Promise.resolve();
  expect(loadCatalog).toHaveBeenCalledTimes(1);

  release();
  await Promise.all([first, second]);
  expect(catalogStatus("opencode").state).toBe("live");
});
