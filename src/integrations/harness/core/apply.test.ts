import { expect, it } from "vitest";
import type {
  Block,
  QueuedMessage,
  Session,
} from "../../../features/sessions/model/session";
import { applyHarnessEvent, stopStreaming } from "./apply";

function session(blocks: Block[] = []): Session {
  return {
    id: "session-1",
    harness: "opencode",
    model: "opencode:deepseek-official/deepseek-chat",
    modelSettings: {},
    runtimeMode: "full-access",
    title: "Session",
    cwd: "/tmp/project",
    blocks,
  };
}

const first: Block = {
  id: "u1",
  role: "user",
  text: "write the report",
  providerTurnId: "1",
};
const second: Block = {
  id: "u2",
  role: "user",
  text: "and the chart",
  providerTurnId: "2",
};

it("keeps a one-shot approval from promising a persistent grant", () => {
  const tool: Block = {
    id: "tool-approval",
    role: "tool",
    text: "Run the probe",
    tool: {
      callId: "call-approval",
      title: "Run the probe",
      kind: "shell",
      status: "running",
    },
  };
  const next = applyHarnessEvent(session([tool]), {
    type: "approval.requested",
    requestId: 9,
    title: "Run the probe",
    callId: "call-approval",
    allowAlways: false,
  });
  expect(next.blocks[0].approval).toEqual({
    requestId: 9,
    allowAlways: false,
  });
});

it("attaches presented files to the turn that declared them", () => {
  const next = applyHarnessEvent(session([first, second]), {
    type: "deliverables.presented",
    turn: 1,
    files: [{ path: "docs/report.md" }],
  });
  expect(next.blocks[0].deliverables).toEqual([
    { path: "docs/report.md", name: "report.md" },
  ]);
  expect(next.blocks[1].deliverables).toBeUndefined();
});

it("keeps the files the user pinned and never repeats a path", () => {
  const pinned: Block = {
    ...first,
    deliverables: [{ path: "docs/report.md", name: "report.md" }],
  };
  const next = applyHarnessEvent(session([pinned]), {
    type: "deliverables.presented",
    turn: 1,
    files: [
      { path: "docs/report.md" },
      { path: "docs/chart.png" },
      { path: "docs/chart.png" },
    ],
  });
  expect(next.blocks[0].deliverables).toEqual([
    { path: "docs/report.md", name: "report.md" },
    { path: "docs/chart.png", name: "chart.png" },
  ]);
});

it("falls back to the last user turn when the provider gives no turn", () => {
  const next = applyHarnessEvent(session([first, second]), {
    type: "deliverables.presented",
    files: [{ path: "out/summary.txt" }],
  });
  expect(next.blocks[1].deliverables).toEqual([
    { path: "out/summary.txt", name: "summary.txt" },
  ]);
});

it("leaves the session untouched when there is no user turn to hold the files", () => {
  const empty = session();
  expect(
    applyHarnessEvent(empty, {
      type: "deliverables.presented",
      files: [{ path: "out/summary.txt" }],
    }),
  ).toBe(empty);
});

it("corrects the session model with the reported route", () => {
  const next = applyHarnessEvent(session(), {
    type: "model.selected",
    model: "opencode:pi-ai/glm-4.6",
    effort: "low",
  });
  expect(next.model).toBe("opencode:pi-ai/glm-4.6");
  expect(next.modelSettings).toEqual({ reasoning_effort: "low" });
});

it("does not copy the session when the selection already matches", () => {
  const current = session();
  expect(
    applyHarnessEvent(current, {
      type: "model.selected",
      model: current.model,
    }),
  ).toBe(current);
});

it("drops the previous context window when another client selects a model", () => {
  const current = {
    ...session(),
    model: "opencode:opencode-go/deepseek-v4.1-flash",
    context: { used: 100, window: 200 },
  };
  const next = applyHarnessEvent(current, {
    type: "session.configChanged",
    model: "opencode:opencode-go/other-model",
    modelSettings: { variant: "max" },
  });
  expect(next.model).toBe("opencode:opencode-go/other-model");
  expect(next.modelSettings).toEqual({ variant: "max" });
  expect(next.context).toBeUndefined();
});

it("keeps the context window when only the effort changes", () => {
  const current = {
    ...session(),
    model: "opencode:opencode-go/deepseek-v4.1-flash",
    context: { used: 100, window: 200 },
  };
  const next = applyHarnessEvent(current, {
    type: "session.configChanged",
    model: current.model,
    modelSettings: { variant: "max" },
  });
  expect(next.context).toEqual({ used: 100, window: 200 });
});

it("keeps the effort recorded when the route has no setting", () => {
  const current = {
    ...session(),
    modelSettings: { reasoning_effort: "high", other: "kept" },
  };
  const next = applyHarnessEvent(current, {
    type: "model.selected",
    model: "opencode:pi-ai/glm-4.6",
  });
  expect(next.modelSettings).toEqual({ reasoning_effort: "high", other: "kept" });
  expect(next.model).toBe("opencode:pi-ai/glm-4.6");
});

it("closes a cancelled question card", () => {
  const asking: Session = {
    ...session(),
    pendingQuestion: { requestId: 7, questions: [] },
  };
  const next = applyHarnessEvent(asking, {
    type: "question.resolved",
    requestId: 7,
    decision: "cancelled",
  });
  expect(next.pendingQuestion).toBeUndefined();
});

it("keeps the background commands after the turn settles", () => {
  const next = stopStreaming({
    ...session([first]),
    busy: true,
    backgroundTasks: ["pnpm dev"],
  });
  expect(next.busy).toBe(false);
  // The shell outlives the turn; the fold line keeps naming it until it exits.
  expect(next.backgroundTasks).toEqual(["pnpm dev"]);
});

const turnOneTasks: Block = {
  id: "tasks-1",
  role: "tasks",
  text: "",
  taskList: {
    key: "opencode:todos",
    turn: 1,
    settled: false,
    items: [{ text: "Audit the repo", status: "pending" }],
  },
};

it("settles the task list written by the turn that ended", () => {
  const next = applyHarnessEvent(session([first, turnOneTasks]), {
    type: "turn.ended",
    providerTurnId: "1",
    reason: "completed",
  });
  expect(next.blocks[1].taskList?.settled).toBe(true);
});

it("leaves a list written by another turn open", () => {
  const next = applyHarnessEvent(session([first, turnOneTasks]), {
    type: "turn.ended",
    providerTurnId: "2",
    reason: "completed",
  });
  expect(next.blocks[1].taskList?.settled).toBe(false);
});

it("settles an open list when the session stops", () => {
  const next = stopStreaming(session([turnOneTasks]));
  expect(next.blocks[0].taskList?.settled).toBe(true);
});

it("explains a turn that hit its output ceiling", () => {
  const next = applyHarnessEvent(session([first]), {
    type: "turn.ended",
    providerTurnId: "1",
    reason: "max-tokens",
  });
  expect(next.blocks.at(-1)).toMatchObject({
    role: "system",
    text: "The turn hit its output limit; the reply may be incomplete.",
  });
});

it("marks another client's cancellation as an interruption", () => {
  const next = applyHarnessEvent(session([first]), {
    type: "turn.ended",
    providerTurnId: "1",
    reason: "aborted",
  });
  expect(next.blocks.at(-1)).toMatchObject({
    role: "system",
    notice: "interrupt",
  });
});

function agentBlock(): Block {
  return {
    id: "spawn",
    role: "tool",
    text: "Map the backend",
    tool: { callId: "spawn", kind: "agent", status: "completed" },
    agentRun: { name: "Map backend", agentType: "explore", steps: [] },
  };
}

it("pairs parallel subagent starts with their spawn rows in order", () => {
  const firstAgent: Block = {
    ...agentBlock(),
    id: "spawn-a",
    text: "Map A",
    tool: { callId: "spawn-a", kind: "agent", status: "pending" },
  };
  const secondAgent: Block = {
    ...agentBlock(),
    id: "spawn-b",
    text: "Map B",
    tool: { callId: "spawn-b", kind: "agent", status: "pending" },
  };
  const startedA = applyHarnessEvent(session([firstAgent, secondAgent]), {
    type: "subagent.started",
    parentSessionId: "parent",
    childSessionId: "child-a",
  });
  expect(startedA.blocks[0].agentRun?.childSessionId).toBe("child-a");
  expect(startedA.blocks[1].agentRun?.childSessionId).toBeUndefined();

  const startedB = applyHarnessEvent(startedA, {
    type: "subagent.started",
    parentSessionId: "parent",
    childSessionId: "child-b",
  });
  expect(startedB.blocks[0].agentRun?.childSessionId).toBe("child-a");
  expect(startedB.blocks[1].agentRun?.childSessionId).toBe("child-b");
});

it("keeps a subagent run running after its spawn call settles", () => {
  const next = applyHarnessEvent(session([agentBlock()]), {
    type: "agent.step",
    callId: "spawn",
    stepId: "step-1",
    kind: "tool",
    text: "Read the scanner",
  });
  // The call is already "completed"; the run is what the row animates on.
  expect(next.blocks[0].tool?.status).toBe("completed");
  expect(next.blocks[0].agentRun?.status).toBe("running");
});

it("closes the run when the provider reports the child finished", () => {
  const running = applyHarnessEvent(session([agentBlock()]), {
    type: "agent.step",
    callId: "spawn",
    stepId: "step-1",
    kind: "tool",
    text: "Read the scanner",
  });
  const failed = applyHarnessEvent(running, {
    type: "subagent.finished",
    parentSessionId: "parent",
    childSessionId: "child",
    status: "error",
    callId: "spawn",
  });
  expect(failed.blocks[0].agentRun?.status).toBe("failed");
});

it("closes a run from the child session it started", () => {
  const started = applyHarnessEvent(session([agentBlock()]), {
    type: "subagent.started",
    parentSessionId: "parent",
    childSessionId: "child",
  });
  expect(started.blocks[0].agentRun?.status).toBe("running");
  expect(started.blocks[0].agentRun?.childSessionId).toBe("child");

  const finished = applyHarnessEvent(started, {
    type: "subagent.finished",
    parentSessionId: "parent",
    childSessionId: "child",
    status: "ok",
  });
  expect(finished.blocks[0].agentRun?.status).toBe("completed");
});

it("ignores a finish for a child it never saw start", () => {
  const next = applyHarnessEvent(session([agentBlock()]), {
    type: "subagent.finished",
    parentSessionId: "parent",
    childSessionId: "child",
    status: "ok",
  });
  expect(next.blocks[0].agentRun?.status).toBeUndefined();
});

it("does not rebind a previous user block while an admitted follow-up waits", () => {
  const admitted: QueuedMessage = {
    id: "q1",
    text: "next",
    attachments: [],
    admitted: true,
    admittedId: "m1",
    admittedBlock: { id: "u3", role: "user", text: "next" },
  };
  const next = applyHarnessEvent(
    { ...session([first]), queuedMessages: [admitted] },
    { type: "turn.started", providerTurnId: "2" },
  );

  expect(next.blocks[0].providerTurnId).toBe("1");
});

it("appends a queued user block when the provider commits its message", () => {
  const admittedBlock: Block = { id: "u3", role: "user", text: "next" };
  const admitted: QueuedMessage = {
    id: "q1",
    text: "next",
    attachments: [],
    admitted: true,
    admittedId: "m1",
    admittedBlock,
  };
  const next = applyHarnessEvent(
    { ...session([first]), queuedMessages: [admitted], queueStatus: "active" },
    { type: "user.message", providerMessageId: "m1" },
  );

  expect(next.blocks.at(-1)).toEqual(admittedBlock);
  expect(next.queuedMessages).toBeUndefined();
  expect(next.queueStatus).toBeUndefined();
});

it("ignores a user message that has no admitted block", () => {
  const next = applyHarnessEvent(session([first]), {
    type: "user.message",
    providerMessageId: "unknown",
  });

  expect(next).toEqual(session([first]));
});

it("folds child session steps and the final answer onto the spawn row", () => {
  const spawn: Block = {
    id: "spawn",
    role: "tool",
    text: "Subagent",
    tool: {
      callId: "call-1",
      title: "Subagent",
      kind: "agent",
      status: "running",
    },
  };
  let next = applyHarnessEvent(session([spawn]), {
    type: "subagent.started",
    parentSessionId: "s1",
    childSessionId: "child-1",
  });
  next = applyHarnessEvent(next, {
    type: "agent.step",
    childSessionId: "child-1",
    stepId: "child-1:tool:c1",
    kind: "tool",
    text: "Read a.ts",
    toolKind: "read",
    status: "in_progress",
  });
  next = applyHarnessEvent(next, {
    type: "agent.step",
    childSessionId: "child-1",
    stepId: "child-1:tool:c1",
    kind: "tool",
    text: "",
    status: "completed",
  });
  next = applyHarnessEvent(next, {
    type: "agent.step",
    childSessionId: "child-1",
    stepId: "child-1:message:m1",
    kind: "message",
    text: "CHILD",
  });
  next = applyHarnessEvent(next, {
    type: "subagent.finished",
    parentSessionId: "s1",
    childSessionId: "child-1",
    status: "ok",
    lastMessage: "CHILD",
  });

  const run = next.blocks[0].agentRun;
  expect(run?.childSessionId).toBe("child-1");
  expect(run?.steps.map((step) => step.text)).toEqual(["Read a.ts", "CHILD"]);
  expect(run?.status).toBe("completed");
  expect(run?.summary).toBe("CHILD");
});
