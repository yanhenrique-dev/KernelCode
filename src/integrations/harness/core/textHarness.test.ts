import { afterEach, expect, it, vi } from "vitest";
import {
  registerHarness,
  resetHarnessRegistryForTests,
  type HarnessAdapter,
} from "./registry";
import { generateCommitMessage, pickTextHarness } from "./textHarness";

afterEach(() => {
  resetHarnessRegistryForTests();
});

function adapter(hooks: Partial<HarnessAdapter>): void {
  registerHarness({
    id: "opencode",
    live: true,
    sendTurn: async () => {},
    steerTurn: async () => {},
    cancelTurn: async () => {},
    respondApproval: () => {},
    stopSession: async () => {},
    forgetSession: async () => {},
    bindSession: () => {},
    ...hooks,
  });
}

it("picks the live OpenCode adapter for git text", () => {
  adapter({ generateCommitMessage: vi.fn(async () => "message") });
  expect(pickTextHarness("opencode")).toBe("opencode");
});

it("falls back to the preferred harness when no generator is registered", () => {
  adapter({});
  expect(pickTextHarness("opencode")).toBe("opencode");
});

it("routes commit generation to the registered generator", async () => {
  const generate = vi.fn(async () => "generated message");
  adapter({ generateCommitMessage: generate });
  await expect(generateCommitMessage("/repo", "opencode")).resolves.toBe(
    "generated message",
  );
  expect(generate).toHaveBeenCalledTimes(1);
});
