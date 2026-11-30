import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refreshHarnessCatalogs: vi.fn(),
}));

vi.mock("../../integrations/harness/core/registry", () => ({
  refreshHarnessCatalogs: mocks.refreshHarnessCatalogs,
}));

import { prepareBootCatalogs } from "./bootCatalogs";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.refreshHarnessCatalogs.mockResolvedValue(undefined);
});

it("forces every installed harness catalog through the loader", async () => {
  const harnesses = await prepareBootCatalogs();

  expect(harnesses).toEqual(["opencode"]);
  expect(mocks.refreshHarnessCatalogs).toHaveBeenCalledWith(["opencode"], {
    force: true,
    timeoutMs: 10_000,
  });
});

it("passes a custom deadline through", async () => {
  await prepareBootCatalogs({ timeoutMs: 10 });

  expect(mocks.refreshHarnessCatalogs).toHaveBeenCalledWith(["opencode"], {
    force: true,
    timeoutMs: 10,
  });
});

it("never rejects the boot when a provider probe fails", async () => {
  mocks.refreshHarnessCatalogs.mockRejectedValue(new Error("CLI hung"));

  await expect(prepareBootCatalogs()).resolves.toEqual(["opencode"]);
});

it("waits for the live refresh before the boot continues", async () => {
  let release!: () => void;
  mocks.refreshHarnessCatalogs.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );

  let settled = false;
  const pending = prepareBootCatalogs().then(() => {
    settled = true;
  });
  await Promise.resolve();
  expect(settled).toBe(false);

  release();
  await pending;
  expect(settled).toBe(true);
});

it("does not load when no harness is installed", async () => {
  await expect(prepareBootCatalogs({ harnesses: [] })).resolves.toEqual([]);
  expect(mocks.refreshHarnessCatalogs).not.toHaveBeenCalled();
});
