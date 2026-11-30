import { describe, expect, it } from "vitest";
import type { Translate } from "../../../shared/lib/locale";
import type { Block } from "./session";
import {
  deriveTranscriptTurn,
  isCompactFollowUpItem,
  isCurrentTurnItem,
  type TranscriptTurnViewInput,
} from "./transcriptTurnView";
import { TranscriptTurnCache } from "./transcriptTurnCache";

const t: Translate = (key) => key;

function settledTurn(): Block[] {
  return [
    {
      id: "u1",
      role: "user",
      text: "Do it",
      startedAt: 1_000,
      durationMs: 2_000,
      deliverables: [{ path: "/out/report.txt", name: "report.txt" }],
      turnModel: { harness: "opencode", id: "model-1", name: "Model X" },
    },
    {
      id: "t1",
      role: "tool",
      text: "Inspect",
      tool: { kind: "shell", status: "completed" },
    },
    {
      id: "a1",
      role: "assistant",
      text: "Done",
      artifactCards: [{ id: "artifact-1", kind: "document", title: "Plan" }],
    },
  ];
}

function viewOf(turn: Block[]): TranscriptTurnViewInput {
  return {
    props: {},
    t,
    turns: [turn],
    blocks: turn,
    activeTurnIndex: 0,
    turnCache: new TranscriptTurnCache(),
    undeliveredMessageIds: new Set(),
    openWork: {},
    visible: true,
    preparingHandoff: false,
    waitingForApproval: false,
    searchCurrent: null,
  };
}

describe("transcript turn view", () => {
  it("derives settled work, duration, results and fold placement", () => {
    const turn = settledTurn();
    const view = viewOf(turn);
    view.props.harness = "opencode";
    const model = deriveTranscriptTurn({
      turn,
      absoluteIndex: 0,
      view,
    });

    expect(model.settled).toBe(true);
    expect(model.isLastTurn).toBe(true);
    expect(model.userBlock?.id).toBe("u1");
    expect(model.durationMs).toBe(2_000);
    expect(model.completedAt).toBe(3_000);
    expect(model.durationLabel).toBeUndefined();
    expect(model.turnHarness).toBe("opencode");
    expect(model.turnModelName).toBe("Model X");
    expect(model.foldTitle).toEqual({
      kind: "duration",
      durationMs: 2_000,
      modelName: "Model X",
    });

    expect(model.items).toHaveLength(3);
    expect(model.fold).toEqual({ start: 1, end: 1 });
    expect(model.foldWork.map(({ entry }) => entry.type)).toEqual(["activity"]);
    expect(model.foldSubagents).toEqual([]);
    expect(model.summarizedWork.map((block) => block.id)).toEqual(["t1"]);
    expect(model.showFoldLine).toBe(true);
    expect(model.foldLineAt).toBe(1);
    expect(model.copyText).toBe("Done");
    expect(model.artifacts.map((card) => card.id)).toEqual(["artifact-1"]);
    expect(model.deliverables.map((file) => file.path)).toEqual([
      "/out/report.txt",
    ]);
    expect(model.launchCards.atEnd).toEqual([]);
    expect(model.background).toEqual([]);
    expect(model.workAnimating).toBe(true);
    expect(model.workStillRunning).toBe(false);
    expect(model.stampAt).toBeUndefined();
  });

  it("keeps a live turn's clock and running work", () => {
    const turn: Block[] = [
      { id: "u", role: "user", text: "Run", startedAt: 1_000 },
      {
        id: "t",
        role: "tool",
        text: "Working",
        tool: { kind: "shell", status: "pending" },
      },
    ];
    const view = viewOf(turn);
    view.props.busy = true;
    view.currentModelName = "Live Model";

    const model = deriveTranscriptTurn({
      turn,
      absoluteIndex: 0,
      view,
    });

    expect(model.settled).toBe(false);
    expect(model.live).toBe(true);
    expect(model.workStillRunning).toBe(true);
    expect(model.showFoldLine).toBe(true);
    expect(model.foldTitle).toEqual({
      kind: "live",
      startedAt: 1_000,
      paused: false,
      waitingLabel: undefined,
      background: [],
      modelName: "Live Model",
    });
  });

  it("keeps an open work fold and its search target", () => {
    const turn: Block[] = [
      { id: "u", role: "user", text: "Check" },
      { id: "tool", role: "tool", text: "Inspect", tool: { kind: "shell" } },
      { id: "answer", role: "assistant", text: "All clear" },
    ];
    const view = viewOf(turn);
    view.openWork = { u: true };
    view.searchCurrent = "tool";

    const model = deriveTranscriptTurn({
      turn,
      absoluteIndex: 0,
      view,
    });

    expect(model.workOpen).toBe(true);
    expect(model.searchCurrent).toBe("tool");
    expect(isCurrentTurnItem(model.items[1], "tool")).toBe(true);
    expect(isCurrentTurnItem(model.items[2], "tool")).toBe(false);
  });

  it("does not open a fold inherited through Object.prototype", () => {
    const turn = settledTurn();
    turn[0] = { ...turn[0], id: "__proto__" };
    const view = viewOf(turn);

    expect(
      deriveTranscriptTurn({ turn, absoluteIndex: 0, view }).workOpen,
    ).toBe(false);
  });

  it("treats a Mono user follow-up before another prompt as compact", () => {
    const first: Block = { id: "u1", role: "user", text: "One" };
    const second: Block = { id: "u2", role: "user", text: "Two" };
    const items = [
      { type: "block" as const, block: first },
      { type: "block" as const, block: second },
    ];

    expect(isCompactFollowUpItem(items[0], 0, items, true, false)).toBe(true);
    expect(isCompactFollowUpItem(items[1], 1, items, true, false)).toBe(false);
  });
});
