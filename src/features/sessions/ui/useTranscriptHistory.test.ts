// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTranscriptHistory } from "./useTranscriptHistory";

type Api = ReturnType<typeof useTranscriptHistory>;
type Options = Parameters<typeof useTranscriptHistory>[0];

let root: Root;
let container: HTMLDivElement;

function makeOptions(overrides: Partial<Options> = {}) {
  return {
    visibleTurnCount: 20,
    setVisibleTurnCount: vi.fn(),
    visible: true,
    bottomAligned: false,
    initialTurns: 20,
    pageSize: 20,
    hasEarlier: true,
    loadEarlierOnScroll: false,
    onLoadEarlier: vi.fn(async (beforePrepend: () => void) => {
      beforePrepend();
    }),
    turnCount: 100,
    turnsRef: { current: new Array(100).fill(null) },
    virtual: true,
    scroller: { current: null },
    scrollerEl: null,
    stickToBottom: { current: true },
    pinTranscript: vi.fn(),
    rememberScroll: vi.fn(),
    distanceFromBottom: { current: 0 },
    searchQuery: "",
    trimHistoryRef: { current: () => {} },
    ...overrides,
  } satisfies Options;
}

function mount(options: Options) {
  let api!: Api;
  function Probe() {
    api = useTranscriptHistory(options);
    return null;
  }
  act(() => root.render(createElement(Probe)));
  return () => api;
}

function applyLastUpdate(
  setter: ReturnType<typeof vi.fn>,
  previous: number,
) {
  const value = setter.mock.calls.at(-1)?.[0];
  return typeof value === "function" ? value(previous) : value;
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("useTranscriptHistory", () => {
  it("arms a virtual prepend", () => {
    const options = makeOptions();
    const get = mount(options);

    act(() => get().prepareToPrepend());

    expect(get().prepending).toBe(true);
  });

  it("loads an earlier page and grows the visible window", async () => {
    const options = makeOptions();
    const get = mount(options);

    await act(async () => get().loadEarlier());

    expect(options.onLoadEarlier).toHaveBeenCalled();
    expect(get().prepending).toBe(true);
    expect(
      applyLastUpdate(
        options.setVisibleTurnCount as unknown as ReturnType<typeof vi.fn>,
        20,
      ),
    ).toBe(40);
    expect(get().loadingEarlier).toBe(false);
  });

  it("reports a failed page and leaves shift mode", async () => {
    const options = makeOptions({
      onLoadEarlier: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    const get = mount(options);

    await act(async () => get().loadEarlier());

    expect(get().loadEarlierError).toBe(true);
    expect(get().prepending).toBe(false);
    expect(options.setVisibleTurnCount).not.toHaveBeenCalled();
  });

  it("trims paged history when the transcript is hidden", () => {
    const options = makeOptions({ visible: false, visibleTurnCount: 40 });
    mount(options);

    expect(
      applyLastUpdate(
        options.setVisibleTurnCount as unknown as ReturnType<typeof vi.fn>,
        40,
      ),
    ).toBe(20);
  });

  it("resets the window when returning to the latest turn", () => {
    const options = makeOptions({ initialTurns: 12 });
    const get = mount(options);

    act(() => get().resetHistory());

    expect(options.stickToBottom.current).toBe(true);
    expect(options.setVisibleTurnCount).toHaveBeenCalledWith(12);
  });
});
