// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setActiveTurns } from "../../features/settings/data/power";
import { useSleepInhibitor } from "./useSleepInhibitor";

vi.mock("../../features/settings/data/power", () => ({
  setActiveTurns: vi.fn(async () => {}),
}));

type Session = { id: string; busy?: boolean };

let root: Root;
let container: HTMLDivElement;

function Probe({ sessions }: { sessions: readonly Session[] }) {
  useSleepInhibitor(sessions);
  return null;
}

function mount(sessions: readonly Session[]) {
  act(() => root.render(<Probe sessions={sessions} />));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(setActiveTurns).mockClear();
  vi.mocked(setActiveTurns).mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useSleepInhibitor", () => {
  it("sends the sorted busy ids", () => {
    mount([
      { id: "b", busy: true },
      { id: "a", busy: true },
      { id: "idle", busy: false },
    ]);

    expect(setActiveTurns).toHaveBeenCalledWith(["a", "b"]);
  });

  it("does not resend while the busy set is unchanged", () => {
    mount([{ id: "b", busy: true }, { id: "a", busy: true }]);
    mount([{ id: "a", busy: true }, { id: "b", busy: true }]);

    expect(setActiveTurns).toHaveBeenCalledTimes(1);
  });

  it("sends an empty set when every turn ends", () => {
    mount([{ id: "a", busy: true }]);
    mount([{ id: "a", busy: false }]);

    expect(setActiveTurns).toHaveBeenLastCalledWith([]);
  });

  it("re-syncs when the window becomes visible again", () => {
    mount([{ id: "a", busy: true }]);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(setActiveTurns).toHaveBeenCalledTimes(2);
  });

  it("logs a failed update once instead of throwing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(setActiveTurns).mockRejectedValue(new Error("host gone"));

    mount([{ id: "a", busy: true }]);
    await act(async () => {
      await Promise.resolve();
    });

    // The logger owns the prefix; the contract is one call with the message
    // and the error behind it.
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0].slice(1)).toEqual([
      "Could not update the sleep inhibitor:",
      expect.any(Error),
    ]);
  });
});
