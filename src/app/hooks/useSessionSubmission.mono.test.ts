// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SendTurnInput } from "../../integrations/harness/core/types";
import {
  registerHarness,
  resetHarnessRegistryForTests,
} from "../../integrations/harness/core/registry";
import { saveLocale } from "../../shared/lib/locale";
import {
  adapter,
  makeDeps,
  mountSubmit,
  session,
  SESSION_ID,
} from "../../test/fixtures/sessionSubmission";
import { createMono, updateMono } from "../../features/monos/model/mono";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("../../platform/tauri/invoke", () => ({
  invoke: invokeMock,
  isTauri: () => false,
  convertFileSrc: (path: string) => path,
}));

let root: Root;
let container: HTMLDivElement;

async function waitFor(assertion: () => void): Promise<void> {
  await act(async () => {
    await vi.waitFor(assertion, { timeout: 2_000 });
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  saveLocale("en");
  resetHarnessRegistryForTests();
  invokeMock.mockReset();
  invokeMock.mockImplementation(async (command: string) => {
    if (command === "app_cli_path") return "/usr/bin/kernelcode";
    return undefined;
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetHarnessRegistryForTests();
  vi.unstubAllGlobals();
});

describe("useSessionSubmit Mono context characterization", () => {
  it("hands the Mono its identity and memory on the first turn", async () => {
    const mono = createMono([]);
    updateMono(mono.id, (current) => ({
      ...current,
      sessionId: SESSION_ID,
      name: "Scout",
    }));
    invokeMock.mockImplementation(async (command: string) => {
      if (command === "mono_load") {
        return {
          id: mono.id,
          dir: "/agents/scout",
          soul: "# Soul\n\nBe useful.",
          soulHash: "soul-hash",
          memory: "- The user prefers small diffs.",
          memoryHash: "memory-hash",
          memoryPath: "/agents/scout/MEMORY.md",
          topics: [],
        };
      }
      if (command === "app_cli_path") return "/usr/bin/kernelcode";
      return undefined;
    });
    let sent: SendTurnInput | undefined;
    const sendTurn = vi.fn(async (input: SendTurnInput) => {
      sent = input;
    });
    registerHarness(adapter({ sendTurn }));
    const mounted = makeDeps([session({ blocks: [] })]);
    const onSettled = vi.fn();
    const submit = mountSubmit(root, mounted.deps);

    await expect(
      submit.send(SESSION_ID, "hello", [], {
        projectLocationReady: true,
        onSettled,
      }),
    ).resolves.toBe(true);
    await waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));

    expect(sendTurn).toHaveBeenCalledTimes(1);
    expect(sent?.text).toContain("<kernelcode_context>");
    expect(sent?.text).toContain("<mono>");
    expect(sent?.text).toContain("You are Scout");
    expect(sent?.text).toContain("Be useful.");
    expect(sent?.text).toContain("The user prefers small diffs.");
    expect(sent?.text).toContain("app --help");
    expect(sent?.text.endsWith("hello")).toBe(true);
    expect(sent?.controlsAgents).toBe(true);
    expect(sent?.appAccess).toBe(true);
    expect(localStorage.getItem("kernelcode:mono-handed")).toContain(
      SESSION_ID,
    );
    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({ status: "completed" }),
    );
  });
});
