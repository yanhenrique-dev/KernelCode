import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AgentTranscript } from "../../src/features/sessions/ui/AgentTranscript";
import type { Block } from "../../src/features/sessions/model/session";
import {
  saveTranscriptAnchor,
  saveTranscriptLayout,
} from "../../src/features/settings/model/appearance";
import "../../src/styles/index.css";

saveTranscriptAnchor(false);
saveTranscriptLayout("chat");

/**
 * Synthetic transcript sizes. The page is driven by Playwright, which passes
 * `?turns=` and reads the measurements exposed on `window.transcriptPerf`.
 */
const params = new URLSearchParams(location.search);
const virtualize = params.has("virtual");
const bottomAligned = params.has("bottom");
const paged = params.has("paged");
const requestedTurns = Number(params.get("turns") ?? "200");
const turnCount =
  Number.isFinite(requestedTurns) && requestedTurns > 0
    ? Math.min(requestedTurns, 20_000)
    : 200;

const paragraphs = (count: number, seed: number) =>
  Array.from(
    { length: count },
    (_, index) =>
      `Paragraph ${index + 1}. Settled answer ${seed} keeps enough text to exercise variable message heights and wrapping while the transcript scrolls.`,
  ).join("\n\n");

const bulletBlock = (seed: number) =>
  Array.from(
    { length: 4 + (seed % 5) },
    (_, index) =>
      `- **Checkpoint ${index + 1}.** Inspect the example page, read its description, and confirm the controls respond before moving on.`,
  ).join("\n");

const codeBlock = (seed: number) =>
  ["```typescript", `const step${seed} = { retries: 3, enabled: true };`, "```"].join(
    "\n",
  );

function assistantText(index: number): string {
  switch (index % 4) {
    case 0:
      return paragraphs(8 + (index % 5) * 3, index);
    case 1:
      return `${paragraphs(3, index)}\n\n${bulletBlock(index)}\n\n${paragraphs(2, index)}`;
    case 2:
      return `${paragraphs(2, index)}\n\n${codeBlock(index)}\n\n${paragraphs(4 + (index % 4), index)}`;
    default:
      return `${bulletBlock(index)}\n\n${paragraphs(2, index)}\n\n${codeBlock(index)}`;
  }
}

function buildBlocks(count: number): Block[] {
  const blocks: Block[] = [];
  for (let index = 0; index < count; index += 1) {
    blocks.push({
      id: `user-${index}`,
      role: "user",
      text: `Prompt ${index}: explain this behavior and preserve my place while reading.`,
    });
    blocks.push({
      id: `reply-${index}`,
      role: "assistant",
      text: assistantText(index),
    });
  }
  return blocks;
}

const blocks = buildBlocks(turnCount);

/** A page of older turns, prepended the way the Mono store pages history. */
function buildPage(page: number): Block[] {
  return buildBlocks(20).map((block) => ({
    ...block,
    id: `page${page}-${block.id}`,
    text:
      block.role === "user"
        ? `Older prompt ${page}-${block.id}`
        : `Older answer ${page}-${block.id}. ${block.text}`,
  }));
}

type Measurements = {
  openMs: number | null;
  frameGaps: number[];
  appending: boolean;
};

const measurements: Measurements = {
  openMs: null,
  frameGaps: [],
  appending: false,
};

let gapFrame = 0;
let lastFrame = 0;
function startFrameSampling() {
  if (gapFrame) return;
  measurements.frameGaps = [];
  lastFrame = performance.now();
  const sample = (now: number) => {
    measurements.frameGaps.push(now - lastFrame);
    lastFrame = now;
    gapFrame = requestAnimationFrame(sample);
  };
  gapFrame = requestAnimationFrame(sample);
}

function stopFrameSampling() {
  if (gapFrame) cancelAnimationFrame(gapFrame);
  gapFrame = 0;
  return measurements.frameGaps.slice();
}

/** The burst mirrors a provider flushing a large reply in one batch. */
const burst = Array.from(
  { length: 24 },
  (_, index) =>
    `Paragraph ${index}. A provider can deliver a large burst of text while other sessions are working.`,
).join("\n\n");

function Fixture() {
  const [history] = useState(blocks);
  const [conversation, setConversation] = useState(blocks);
  const [busy, setBusy] = useState(false);
  const [hasEarlier, setHasEarlier] = useState(paged);
  const pageCount = useRef(0);
  const revealRef = useRef<((blockId: string) => boolean) | null>(null);
  const conversationCount = useRef(conversation.length);
  conversationCount.current = conversation.length;
  const navigateRef = useRef<
    ((blockId: string | null, query?: string) => boolean) | null
  >(null);

  useEffect(() => {
    Object.assign(window, {
      transcriptPerf: {
        turns: turnCount,
        blocks: history.length,
        blockCount: () => conversationCount.current,
        openMs: () => measurements.openMs,
        reveal: (blockId: string) => revealRef.current?.(blockId) ?? false,
        navigate: (blockId: string, query = "") =>
          navigateRef.current?.(blockId, query) ?? false,
        domNodes: () =>
          document
            .querySelector(".agent-transcript")
            ?.querySelectorAll("*").length ?? 0,
        mountedTurns: () =>
          document.querySelectorAll("[data-transcript-turn]").length,
        startFrameSampling,
        stopFrameSampling,
        appendBurst: () => {
          setBusy(true);
          setConversation((current) => {
            const next = current.slice();
            const last = next[next.length - 1];
            next[next.length - 1] = {
              ...last,
              text: `${last.text}\n\n${burst}`,
              streaming: true,
            };
            return next;
          });
        },
        finishBurst: () => {
          setConversation((current) => {
            const next = current.slice();
            next[next.length - 1] = {
              ...next[next.length - 1],
              streaming: false,
            };
            return next;
          });
          setBusy(false);
        },
      },
    });
  }, [history]);

  return (
    <AgentTranscript
      blocks={conversation}
      busy={busy}
      visible
      initialTurns={20}
      virtualize={virtualize}
      bottomAligned={bottomAligned}
      loadEarlierOnScroll={paged}
      hasEarlier={hasEarlier}
      onLoadEarlier={
        paged
          ? async (beforePrepend) => {
              await new Promise((resolve) => setTimeout(resolve, 10));
              const page = pageCount.current;
              pageCount.current += 1;
              const older = buildPage(page);
              beforePrepend();
              setConversation((current) => [...older, ...current]);
              if (page >= 2) setHasEarlier(false);
            }
          : undefined
      }
      onRevealReady={(reveal) => {
        revealRef.current = reveal;
      }}
      onNavigateReady={(navigate) => {
        navigateRef.current = navigate;
      }}
    />
  );
}

const start = performance.now();
const root = createRoot(document.getElementById("root")!);
root.render(<Fixture />);
// Two frames give the browser a chance to lay out and paint the first window.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    measurements.openMs = performance.now() - start;
  }),
);
