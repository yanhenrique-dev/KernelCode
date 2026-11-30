import { expect, it } from "vitest";
import { summaryFromSession } from "../../sessions/data/sessionHistory";
import { appendPreparingHandoff } from "../../sessions/model/handoff";
import { newSession } from "../../sessions/model/session";
import { ciRepairSessions } from "./ciRepairSessions";

it("excludes removed worktrees from history and live chats", () => {
  const ready = { ...newSession("opencode", "/web"), id: "ready" };
  const removed = {
    ...newSession("opencode", "/web"),
    id: "removed-live",
    worktreeRemoved: true,
  };
  const history = [
    { ...removed, id: "removed-history" },
    { ...removed, worktreeRemoved: false },
    ready,
  ].map((session) => summaryFromSession(session));
  expect(
    ciRepairSessions(history, [removed]).map((session) => session.id),
  ).toEqual(["ready"]);
});

it("offers available chats without restoring unavailable live chats from history", () => {
  const closed = { ...newSession("opencode", "/web"), id: "closed" };
  const ready = {
    ...newSession("opencode", "/web"),
    id: "ready",
    title: "Current title",
  };
  const busy = { ...newSession("opencode", "/web"), id: "busy", busy: true };
  const switching = {
    ...newSession("opencode", "/web"),
    id: "switching",
    pendingSwitch: {
      from: "opencode" as const,
      fromModel: "sonnet",
      fromSettings: {},
    },
  };
  const preparing = appendPreparingHandoff(
    { ...newSession("opencode", "/web"), id: "preparing" },
    "opencode",
    "opencode",
  );
  const history = [
    closed,
    { ...ready, title: "Saved title" },
    busy,
    switching,
    preparing,
  ].map((session) => summaryFromSession(session));
  const choices = ciRepairSessions(history, [
    ready,
    busy,
    switching,
    preparing,
  ]);
  expect(choices.map((session) => session.id)).toEqual(["closed", "ready"]);
  expect(choices[1].title).toBe("Current title");
});
