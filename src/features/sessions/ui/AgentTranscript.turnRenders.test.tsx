// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

const state = vi.hoisted(() => ({ renders: [] as string[] }));

vi.mock("./TranscriptBlock", () => ({
  TranscriptBlock: ({ block }: { block: Block }) => {
    state.renders.push(block.id);
    return null;
  },
}));
vi.mock("../hooks/useTranscriptLayout", () => ({
  useTranscriptLayout: () => "full",
}));
vi.mock("../hooks/useTranscriptAnchor", () => ({
  useTranscriptAnchor: () => false,
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("does not re-render every mounted historical turn on a live update", async () => {
  vi.useFakeTimers();
  const blocks: Block[] = Array.from({ length: 20 }, (_, index): Block[] => [
    { id: `u${index}`, role: "user", text: `Question ${index}` },
    { id: `a${index}`, role: "assistant", text: `Answer ${index}` },
  ]).flat();
  await act(async () =>
    root.render(
      createElement(AgentTranscript, {
        blocks,
        busy: true,
        visible: true,
        virtualize: false,
      }),
    ),
  );
  for (let index = 0; index < 20; index += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
  }
  state.renders.length = 0;

  const updated = blocks.slice();
  updated[updated.length - 1] = {
    ...updated[updated.length - 1],
    text: "Latest output",
  };
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks: updated,
        busy: true,
        visible: true,
        virtualize: false,
      }),
    ),
  );

  // The live turn and its immediate predecessor repaint; older turns do not.
  expect(state.renders.sort()).toEqual(["a18", "a19", "u18", "u19"]);
});
