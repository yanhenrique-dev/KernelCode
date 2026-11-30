import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("../../../integrations/harness/core/availability", () => ({
  isHarnessAvailable: vi.fn((id: string) => id === "opencode"),
  probeHarnessAvailability: vi.fn(async () => {}),
}));
vi.mock("../../../integrations/harness/core/registry", () => ({
  refreshHarnessCatalogs: vi.fn(async () => {}),
}));
import { discoverOrchestrationSettings } from "./orchestrationCatalog";
import {
  isHarnessAvailable,
  probeHarnessAvailability,
} from "../../../integrations/harness/core/availability";
import { refreshHarnessCatalogs } from "../../../integrations/harness/core/registry";
import { resetHarnessModelOverlays, setHarnessModels } from "../../sessions/model/models";

afterEach(() => {
  resetHarnessModelOverlays();
  vi.clearAllMocks();
  vi.mocked(isHarnessAvailable).mockImplementation(
    (id) => id === "opencode",
  );
});

describe("automatic orchestration catalog", () => {
  it("discovers every installed harness and reads its refreshed models without a user-selected pool", async () => {
    vi.mocked(refreshHarnessCatalogs).mockImplementationOnce(async () => {
      setHarnessModels("opencode", [
        { id: "opencode:live", harness: "opencode", name: "Live OpenCode" },
      ]);
    });
    const settings = await discoverOrchestrationSettings();
    expect(probeHarnessAvailability).toHaveBeenCalledOnce();
    expect(refreshHarnessCatalogs).toHaveBeenCalledWith(["opencode"]);
    expect(settings.choices).toContainEqual({
      harness: "opencode",
      model: "opencode:live",
      name: "Live OpenCode",
    });
    expect(settings.maxWorkers).toBe(2);
  });
  it("does not truncate catalogs at the former manual-selection limit", async () => {
    setHarnessModels(
      "opencode",
      Array.from({ length: 80 }, (_, i) => ({
        id: `opencode:${i}`,
        harness: "opencode",
        name: `Model ${i}`,
      })),
    );
    const settings = await discoverOrchestrationSettings();
    expect(
      settings.choices.filter((choice) => choice.harness === "opencode"),
    ).toHaveLength(80);
  });
  it("fails planning clearly when no harness is available", async () => {
    vi.mocked(isHarnessAvailable).mockReturnValue(false);
    await expect(discoverOrchestrationSettings()).rejects.toThrow(
      "No worker models are available",
    );
  });
});
