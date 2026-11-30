import { describe, expect, it, vi } from "vitest";
import type { Block, Session } from "./session";
import { SessionStateStore } from "./sessionStateStore";

function block(id: string, patch: Partial<Block> = {}): Block {
  return { id, role: "assistant", text: "", ...patch };
}

function session(id: string, blocks: Block[] = [], patch: Partial<Session> = {}): Session {
  return {
    id,
    harness: "opencode",
    model: "claude",
    modelSettings: {},
    runtimeMode: "supervised",
    title: id,
    cwd: "/repo",
    blocks,
    ...patch,
  };
}

function wired(sessions: Session[]) {
  const store = new SessionStateStore(sessions);
  const shell = vi.fn();
  const perId = vi.fn();
  const observer = vi.fn();
  store.subscribeShell(shell);
  store.subscribe(sessions[0]?.id ?? "s", perId);
  store.observe(observer);
  return { store, shell, perId, observer };
}

describe("SessionStateStore shell gate", () => {
  it("does not wake the shell when only transcript blocks change", () => {
    const tool = block("t", {
      role: "tool",
      text: "bash ls",
      tool: { kind: "shell", title: "bash ls", status: "running", detail: "starting" },
    });
    const initial = session("s", [block("u", { role: "user" }), tool], {
      busy: true,
    });
    const { store, shell, perId, observer } = wired([initial]);

    // The tool's status/detail change while its live-agent label stays put.
    store.update((current) =>
      current.map((item) =>
        item.id === "s"
          ? {
              ...item,
              blocks: [
                item.blocks[0],
                { ...tool, tool: { ...tool.tool, status: "completed", detail: "2 files" } },
              ],
            }
          : item,
      ),
    );

    expect(shell).not.toHaveBeenCalled();
    expect(perId).toHaveBeenCalledTimes(1);
    expect(observer).toHaveBeenCalledTimes(1);
    expect(store.snapshot()[0].blocks).toHaveLength(2);
    expect(store.ref.current).toBe(store.snapshot());
    expect(store.session("s")?.blocks[1].tool?.status).toBe("completed");
  });

  it("wakes the shell when the live-agent activity changes", () => {
    const initial = session("s", [block("u", { role: "user" })], { busy: true });
    const { store, shell } = wired([initial]);

    store.update((current) =>
      current.map((item) =>
        item.id === "s"
          ? {
              ...item,
              blocks: [
                ...item.blocks,
                block("t", {
                  role: "tool",
                  text: "Editing",
                  tool: {
                    kind: "edit",
                    title: "Editing",
                    preview: { kind: "write", path: "src/app/App.tsx", fileName: "App.tsx" },
                  },
                }),
              ],
            }
          : item,
      ),
    );

    expect(shell).toHaveBeenCalledTimes(1);
  });

  it("wakes the shell for approval, question, busy and title changes", () => {
    for (const patch of [
      { busy: true },
      { title: "renamed" },
      { pendingQuestion: { requestId: 1, title: "Pick one", questions: [] } },
    ]) {
      const { store, shell } = wired([session("s")]);
      store.update((current) =>
        current.map((item) => (item.id === "s" ? { ...item, ...patch } : item)),
      );
      expect(shell).toHaveBeenCalledTimes(1);
    }

    const { store, shell } = wired([
      session("s", [block("u", { role: "user" })]),
    ]);
    store.update((current) =>
      current.map((item) =>
        item.id === "s"
          ? {
              ...item,
              blocks: [
                ...item.blocks,
                block("a", {
                  role: "tool",
                  text: "rm -rf",
                  approval: { requestId: 1 },
                }),
              ],
            }
          : item,
      ),
    );
    expect(shell).toHaveBeenCalledTimes(1);
  });

  it("wakes the shell when sessions are added, removed or reordered", () => {
    const { store, shell } = wired([session("a"), session("b")]);

    store.update((current) => [...current, session("c")]);
    store.update((current) => current.filter((item) => item.id !== "a"));
    store.update((current) => [...current].reverse());

    expect(shell).toHaveBeenCalledTimes(3);
  });

  it("keeps the textOnly fast path for per-id listeners and observers", () => {
    const initial = session("s", [block("u", { role: "user" })]);
    const { store, shell, perId, observer } = wired([initial]);

    store.update(
      (current) =>
        current.map((item) =>
          item.id === "s"
            ? {
                ...item,
                blocks: [...item.blocks, block("d", { text: "streamed", streaming: true })],
              }
            : item,
        ),
      true,
    );

    expect(shell).not.toHaveBeenCalled();
    expect(perId).toHaveBeenCalledTimes(1);
    expect(observer).toHaveBeenCalledTimes(1);
  });

  it("ignores a published array with the same identity", () => {
    const { store, shell, perId, observer } = wired([session("s")]);
    const before = store.snapshot();
    store.update(() => before);
    expect(shell).not.toHaveBeenCalled();
    expect(perId).not.toHaveBeenCalled();
    expect(observer).not.toHaveBeenCalled();
    expect(store.stats()).toEqual({
      updates: 0,
      shellNotifies: 0,
      perIdNotifies: 0,
    });
  });

  it("counts updates and notifications for instrumentation", () => {
    const { store, shell } = wired([session("s", [block("u", { role: "user" })])]);
    store.update((current) =>
      current.map((item) => ({ ...item, blocks: [...item.blocks, block("t")] })),
    );
    store.update((current) => current.map((item) => ({ ...item, title: "new" })));

    expect(shell).toHaveBeenCalledTimes(1);
    expect(store.stats()).toEqual({
      updates: 2,
      shellNotifies: 1,
      perIdNotifies: 2,
    });
  });
});
