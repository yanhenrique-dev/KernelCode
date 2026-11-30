// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { upsertSession } from "./sessionStore";
import { newSession } from "../model/session";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const call = vi.mocked(invoke);
let stamp = 100;

beforeEach(() => {
  stamp = 100;
  call.mockReset();
  call.mockImplementation(async (_command, args) => {
    const payload = (args as { session: { id: string } }).session;
    stamp += 1;
    return {
      id: payload.id,
      cwd: "/tmp/project",
      harness: "opencode",
      model: "model",
      title: "Session",
      updatedAt: stamp,
      createdAt: stamp,
    };
  });
});

function sessionWith(text: string) {
  const session = newSession("opencode", "/tmp/project");
  return {
    ...session,
    id: "session-1",
    blocks: [{ id: `block-${text}`, role: "user" as const, text }],
  };
}

describe("sequential autosaves of one session", () => {
  it("expects the version the previous write produced", async () => {
    // Two saves queued in the same tick — the shape an autosave and a manual
    // save take. Both payloads used to be built before the queue ran, so both
    // carried the same `expectedUpdatedAt` and the second looked like a write
    // from another window.
    const [first] = await Promise.all([
      upsertSession(sessionWith("one")),
      upsertSession(sessionWith("two")),
    ]);

    const expected = call.mock.calls.map(
      ([, args]) =>
        (args as { session: { expectedUpdatedAt?: number } }).session
          .expectedUpdatedAt,
    );
    expect(expected[0]).toBeUndefined();
    expect(expected[1]).toBe(first?.updatedAt);
  });
});
