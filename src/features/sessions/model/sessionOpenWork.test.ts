import { expect, it } from "vitest";
import { sessionHasOpenWork, type Session } from "./session";

function session(patch: Partial<Session> = {}): Session {
  return {
    id: "session-1",
    harness: "opencode",
    model: "opencode:deepseek-official/deepseek-chat",
    modelSettings: {},
    runtimeMode: "full-access",
    title: "Session",
    cwd: "/tmp/project",
    blocks: [],
    ...patch,
  };
}

it("treats a settled turn with no other work as closed", () => {
  expect(sessionHasOpenWork(session())).toBe(false);
});

it("keeps the session open while a turn, a job or an active goal remains", () => {
  expect(sessionHasOpenWork(session({ busy: true }))).toBe(true);
  expect(
    sessionHasOpenWork(session({ backgroundTasks: ["cargo test"] })),
  ).toBe(true);
  expect(
    sessionHasOpenWork(
      session({
        goal: {
          id: "goal-1",
          objective: "Finish the migration",
          phase: "active",
          roundsStarted: 0,
          maxGoalRounds: 10,
        },
      }),
    ),
  ).toBe(true);
});

it("treats a completed goal as closed", () => {
  expect(
    sessionHasOpenWork(
      session({
        goal: {
          id: "goal-1",
          objective: "Finish the migration",
          phase: "complete",
          roundsStarted: 10,
          maxGoalRounds: 10,
        },
      }),
    ),
  ).toBe(false);
});
