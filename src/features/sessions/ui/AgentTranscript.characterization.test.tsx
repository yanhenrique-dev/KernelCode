// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveLocale } from "../../../shared/lib/locale";
import type { Block } from "../model/session";
import { AgentTranscript } from "./AgentTranscript";

/** The facade's shell, turn list props and lead actions, without markdown. */
vi.mock("./TranscriptTurn", () => ({
  TranscriptTurn: ({
    turn,
    absoluteIndex,
  }: {
    turn: Block[];
    absoluteIndex: number;
  }) =>
    createElement("div", {
      "data-turn": turn.map((block) => block.id).join("+"),
      "data-index": absoluteIndex,
    }),
}));

let container: HTMLDivElement;
let root: Root;

const conversation: Block[] = [
  { id: "u1", role: "user", text: "Run the tests" },
  { id: "a1", role: "assistant", text: "All green" },
];

beforeEach(() => {
  localStorage.clear();
  saveLocale("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(props: Record<string, unknown>) {
  act(() =>
    root.render(
      createElement(AgentTranscript, {
        blocks: conversation,
        visible: true,
        virtualize: false,
        ...props,
      }),
    ),
  );
}

describe("AgentTranscript DOM characterization", () => {
  it("keeps the transcript shell and lead actions", () => {
    render({
      busy: true,
      hasEarlier: true,
      onReturnToLatest: () => {},
      onAddToChat: () => {},
      onSaveSelectionNote: () => {},
      sessionId: "session-1",
    });

    expect(container.innerHTML).toMatchInlineSnapshot(`"<div class="agent-transcript h-full overflow-y-auto overscroll-none [overflow-anchor:none] font-mono text-[13px] leading-5"><span class="sr-only" aria-live="polite" aria-atomic="true"></span><div data-transcript-column="" class="mx-auto w-full min-w-0 max-w-4xl overflow-clip"><div data-transcript-content="true" role="log" aria-label="Conversation" aria-relevant="additions" aria-busy="true" aria-live="polite" class="flex min-w-0 flex-col gap-1 pb-8"><div class="flex justify-center px-4 py-2"><button type="button" class="text-content/60 hover:text-content">Back to latest messages</button></div><div class="flex justify-center px-4 py-3"><button type="button" class="rounded-md bg-content/8 px-2.5 py-1.5 font-sans text-[12px] text-content/60 hover:bg-content/12 hover:text-content">Load earlier messages</button></div><div data-turn="u1+a1" data-index="0"></div></div></div></div>"`);
  });

  it("keeps the bottom-aligned shell", () => {
    render({
      busy: false,
      bottomAligned: true,
      loadEarlierOnScroll: true,
      hasEarlier: true,
      onLoadEarlier: async () => {},
    });

    expect(container.innerHTML).toMatchInlineSnapshot(`"<div class="agent-transcript h-full overflow-y-auto overscroll-none [overflow-anchor:none] font-mono text-[13px] leading-5 mono-transcript-fades scrollbar-none"><span class="sr-only" aria-live="polite" aria-atomic="true"></span><div data-transcript-column="" class="mx-auto flex min-h-full w-full min-w-0 max-w-4xl flex-col justify-end overflow-clip pb-8"><div data-transcript-content="true" role="log" aria-label="Conversation" aria-relevant="additions" aria-live="polite" class="flex min-w-0 shrink-0 flex-col gap-1"><div data-turn="u1+a1" data-index="0"></div></div></div></div>"`);
  });
});
