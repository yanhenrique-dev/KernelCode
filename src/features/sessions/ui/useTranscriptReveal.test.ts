// @vitest-environment happy-dom
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Block } from "../model/session";
import {
  requestRevealCommand,
  type RevealCommandTarget,
} from "../model/revealCommand";
import type { TranscriptWindowHandle } from "./TranscriptWindow";
import { useTranscriptReveal } from "./useTranscriptReveal";

const turns = [[{ id: "block-1" } as Block], [{ id: "block-2" } as Block]];

let root: Root;
let container: HTMLDivElement;

function mount(options: {
  virtual?: boolean;
  scroller?: HTMLDivElement | null;
  windowRef?: { current: TranscriptWindowHandle | null };
  visibleTurnCount?: number;
  onRevealReady?: (reveal: (blockId: string) => boolean) => void;
  onNavigateReady?: (
    navigate: (blockId: string | null, query?: string) => boolean,
  ) => void;
} = {}) {
  const calls = {
    prepare: vi.fn(),
    setVisibleTurnCount: vi.fn(),
    setOpenWork: vi.fn(),
    setSearchCurrent: vi.fn(),
    setSearchQuery: vi.fn(),
    rememberScroll: vi.fn(),
  };
  const scroller = { current: options.scroller ?? null };
  const turnsRef = { current: turns };
  const windowRef = options.windowRef ?? { current: null };
  const visibleTurnCount = { current: options.visibleTurnCount ?? 0 };
  let navigate: ((blockId: string | null, query?: string) => boolean) | null =
    null;
  let reveal: ((blockId: string) => boolean) | null = null;

  function Probe() {
    useEffect(() => {
      // Hooks below register through the same callbacks the component uses.
    }, []);
    ({
      revealBlock: reveal,
      navigateToBlock: navigate,
    } = useTranscriptReveal({
      virtual: options.virtual ?? true,
      scroller,
      turns: turnsRef,
      windowRef,
      visibleTurnCount,
      prepareToPrepend: calls.prepare,
      setVisibleTurnCount: calls.setVisibleTurnCount,
      setOpenWork: calls.setOpenWork,
      setSearchCurrent: calls.setSearchCurrent,
      setSearchQuery: calls.setSearchQuery,
      rememberScroll: calls.rememberScroll,
      onRevealReady: (value) => {
        reveal = value;
        options.onRevealReady?.(value);
      },
      onNavigateReady: (value) => {
        navigate = value;
        options.onNavigateReady?.(value);
      },
    }));
    return null;
  }

  act(() => root.render(createElement(Probe)));
  return {
    calls,
    reveal: () => reveal!,
    navigate: () => navigate!,
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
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

describe("useTranscriptReveal", () => {
  it("scrolls the virtual window to a known block", () => {
    const scrollToIndex = vi.fn();
    const get = mount({
      windowRef: { current: { scrollToIndex } as TranscriptWindowHandle },
    });
    expect(get.reveal()("block-2")).toBe(true);
    expect(scrollToIndex).toHaveBeenCalledWith(1, "start");
    expect(get.reveal()("missing")).toBe(false);
  });

  it("grows the window before revealing a row outside it", () => {
    const scroller = document.createElement("div");
    scroller.append(document.createElement("div"));
    const get = mount({
      virtual: false,
      scroller,
      visibleTurnCount: 1,
    });
    expect(get.reveal()("block-1")).toBe(true);
    expect(get.calls.prepare).toHaveBeenCalled();
    expect(get.calls.setVisibleTurnCount).toHaveBeenCalledWith(2);
  });

  it("clears the search when navigation has no block", () => {
    const get = mount();
    expect(get.navigate()(null)).toBe(true);
    expect(get.calls.setSearchCurrent).toHaveBeenCalledWith(null);
    expect(get.calls.setSearchQuery).toHaveBeenCalledWith("");
  });

  it("navigates to a block and marks it as the current search match", () => {
    const get = mount({ scroller: document.createElement("div") });
    expect(get.navigate()("block-1", "needle")).toBe(true);
    expect(get.calls.setOpenWork).toHaveBeenCalled();
    expect(get.calls.setSearchCurrent).toHaveBeenCalledWith("block-1");
    expect(get.calls.setSearchQuery).toHaveBeenCalledWith("needle");
  });

  it("opens the turn of a command reveal request", () => {
    const command = {
      id: "cmd-1",
      role: "tool",
      text: "echo hi",
      tool: { callId: "call-1" },
    } as Block;
    const scrollToIndex = vi.fn();
    const get = mount({
      windowRef: { current: { scrollToIndex } as TranscriptWindowHandle },
    });
    // Swap in a command block before the event is handled.
    turns.push([command]);
    act(() => {
      requestRevealCommand({
        callId: "call-1",
        command: "echo hi",
      } as RevealCommandTarget);
    });
    expect(scrollToIndex).toHaveBeenLastCalledWith(turns.length - 1, "start");
    expect(get.calls.setSearchCurrent).toHaveBeenCalledWith("cmd-1");
    turns.pop();
  });
});
