// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../../../platform/tauri/fs", () => ({
  subscribeGitChanged: () => () => {},
  notifyGitChanged: vi.fn(),
  basename: (path: string) => path.split("/").pop() ?? path,
}));

import { saveLocale } from "../../../shared/lib/locale";
import { SessionReview } from "./SessionReview";

let container: HTMLDivElement;
let root: Root;

function mount() {
  act(() =>
    root.render(
      createElement(SessionReview, {
        sessionId: "session-stale",
        cwd: "/repo",
        onOpenDiff: vi.fn(),
      }),
    ),
  );
}

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  saveLocale("en");
  invoke.mockReset();
  invoke.mockResolvedValue({ files: [], stale: true });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SessionReview with a stale checkpoint", () => {
  it("explains the lost snapshot instead of printing git's error", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const text = container.textContent ?? "";
    expect(text).toContain("This checkpoint is no longer available");
    expect(text).not.toContain("fatal:");
  });

  it("recreates the checkpoint from the notice", async () => {
    mount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const button = Array.from(container.querySelectorAll("button")).find(
      (element) => element.textContent === "Recreate checkpoint",
    );
    expect(button).toBeTruthy();
    await act(async () => {
      button!.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    const commands = invoke.mock.calls.map(([command]) => command);
    expect(commands).toContain("session_checkpoint_forget");
    expect(commands).toContain("session_checkpoint_ensure");
  });
});
