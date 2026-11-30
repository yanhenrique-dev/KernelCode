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
        sessionId: "session-interrupted",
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SessionReview with an interrupted turn", () => {
  it("shows the informational card instead of an error", async () => {
    invoke.mockResolvedValue({ files: [], interrupted: true });
    mount();
    await act(async () => {
      await Promise.resolve();
    });

    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toContain("The turn was interrupted");
    expect(container.textContent).not.toContain("Couldn’t record changes");
    expect(container.textContent).not.toContain("Turn interrupted when KernelCode quit.");
  });

  it("leaves a normal turn with no card", async () => {
    invoke.mockResolvedValue({ files: [], interrupted: false });
    act(() =>
      root.render(
        createElement(SessionReview, {
          sessionId: "session-normal",
          cwd: "/repo",
          onOpenDiff: vi.fn(),
        }),
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});
