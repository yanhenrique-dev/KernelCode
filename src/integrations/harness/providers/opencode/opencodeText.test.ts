import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HarnessEvent } from "../../core/types";
import {
  resetHarnessModelOverlays,
  setHarnessModels,
} from "../../../../features/sessions/model/models";

let onSseEvent: ((event: Record<string, unknown>) => void) | undefined;
let finishPrompt:
  ((value: { status: number; body: string }) => void) | undefined;
let promptStarted = false;
let modelBody: string | undefined;
let statelessBody: string | undefined;

const harnessHttp = vi.fn(
  async (input: {
    url: string;
    method: string;
    body?: string;
  }): Promise<{ status: number; body: string }> => {
    const url = new URL(input.url);
    if (input.method === "POST" && url.pathname === "/api/session") {
      return {
        status: 200,
        body: JSON.stringify({
          data: { id: "text_session", location: { directory: "/repo" } },
        }),
      };
    }
    if (
      input.method === "POST" &&
      url.pathname === "/api/session/text_session/model"
    ) {
      modelBody = input.body;
      return { status: 204, body: "" };
    }
    if (
      input.method === "POST" &&
      url.pathname === "/api/session/text_session/generate"
    ) {
      promptStarted = true;
      return new Promise((resolve) => {
        finishPrompt = resolve;
      });
    }
    if (
      input.method === "POST" &&
      url.pathname === "/api/experimental/generate/text"
    ) {
      statelessBody = input.body;
      return {
        status: 200,
        body: JSON.stringify({ data: { text: "Hello" } }),
      };
    }
    return { status: 204, body: "" };
  },
);

vi.mock("../../core/child", () => ({
  bindOpenCodeService: async () => undefined,
  closeHarnessSse: async () => undefined,
  execChild: async (_command: string, args: string[]) => {
    if (args[0] === "--version") return "opencode 2.1.2";
    if (args[0] === "service") return "http://127.0.0.1:4096";
    return "";
  },
  harnessHttp,
  killChild: async () => undefined,
  openHarnessSse: async () => undefined,
  resolveOpenCodeBinary: async () => ({ path: "/fake/opencode" }),
  unwatchChild: () => undefined,
  watchSse: (_id: string, event: (data: string) => void) => {
    onSseEvent = (value) => event(JSON.stringify(value));
  },
}));

const {
  generateOpenCodeText,
  runOpenCodeTextPrompt,
  stopOpenCodeTextPrompt,
} = await import("./opencodeText");

async function waitFor(predicate: () => boolean, label: string) {
  for (let index = 0; index < 200; index += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`timed out waiting for ${label}`);
}

function stepStarted(messageID: string, agent?: string) {
  onSseEvent?.({
    type: "session.step.started",
    properties: {
      sessionID: "text_session",
      assistantMessageID: messageID,
      ...(agent ? { agent } : {}),
    },
  });
}

function textEnded(messageID: string, text: string, ordinal = 0) {
  onSseEvent?.({
    type: "session.text.ended",
    properties: {
      sessionID: "text_session",
      assistantMessageID: messageID,
      ordinal,
      text,
    },
  });
}

function delta(messageID: string, text: string, ordinal = 0) {
  onSseEvent?.({
    type: "session.text.delta",
    properties: {
      sessionID: "text_session",
      assistantMessageID: messageID,
      ordinal,
      delta: text,
    },
  });
}

function reasoningDelta(messageID: string, text: string, ordinal = 0) {
  onSseEvent?.({
    type: "session.reasoning.delta",
    properties: {
      sessionID: "text_session",
      assistantMessageID: messageID,
      ordinal,
      delta: text,
    },
  });
}

beforeEach(() => {
  onSseEvent = undefined;
  finishPrompt = undefined;
  promptStarted = false;
  modelBody = undefined;
  statelessBody = undefined;
  resetHarnessModelOverlays();
  harnessHttp.mockClear();
});

afterEach(async () => {
  await stopOpenCodeTextPrompt();
  resetHarnessModelOverlays();
});

it("forwards only incremental OpenCode assistant text", async () => {
  const events: HarnessEvent[] = [];
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openrouter/anthropic/claude-haiku",
    prompt: "question",
    onEvent: (event) => events.push(event),
  });

  await waitFor(() => promptStarted, "prompt");
  stepStarted("assistant_message");
  delta("assistant_message", "Hel");
  delta("assistant_message", "lo");
  textEnded("assistant_message", "Hello");
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });

  await expect(result).resolves.toBe("Hello");
  expect(harnessHttp).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: "http://127.0.0.1:4096/api/session/text_session?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    }),
  );
  expect(events).toEqual([
    { type: "message.delta", text: "Hel" },
    { type: "message.delta", text: "lo" },
  ]);
});

it("streams reasoning deltas with the reasoning kind", async () => {
  const events: HarnessEvent[] = [];
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openrouter/anthropic/claude-haiku",
    prompt: "question",
    onEvent: (event) => events.push(event),
  });

  await waitFor(() => promptStarted, "prompt");
  stepStarted("assistant_message");
  reasoningDelta("assistant_message", "Thinking");
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });

  await expect(result).resolves.toBe("Hello");
  expect(events).toEqual([{ type: "reasoning.delta", text: "Thinking" }]);
});

it("sends the repaired provider id for a saved bare slug", async () => {
  setHarnessModels("opencode", [
    {
      id: "opencode:zai-coding-plan/glm-5",
      harness: "opencode",
      name: "GLM 5",
      nativeId: "zai-coding-plan/glm-5",
    },
  ]);
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "opencode:glm-5",
    prompt: "question",
    onEvent: () => undefined,
  });

  await waitFor(() => promptStarted, "prompt");
  expect(JSON.parse(modelBody ?? "{}")).toEqual({
    model: { providerID: "zai-coding-plan", id: "glm-5" },
  });
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });
  await expect(result).resolves.toBe("Hello");
});

it("does not rewind the stream on a shorter ended frame", async () => {
  const events: HarnessEvent[] = [];
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openrouter/anthropic/claude-haiku",
    prompt: "question",
    onEvent: (event) => events.push(event),
  });

  await waitFor(() => promptStarted, "prompt");
  stepStarted("assistant_message");
  delta("assistant_message", "Hello");
  textEnded("assistant_message", "Hel");
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });

  await expect(result).resolves.toBe("Hello");
  expect(events).toEqual([{ type: "message.delta", text: "Hello" }]);
});

it("drops a delta that arrives after the ended frame", async () => {
  const events: HarnessEvent[] = [];
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openrouter/anthropic/claude-haiku",
    prompt: "question",
    onEvent: (event) => events.push(event),
  });

  await waitFor(() => promptStarted, "prompt");
  stepStarted("assistant_message");
  textEnded("assistant_message", "Hello");
  delta("assistant_message", "lo");
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });

  await expect(result).resolves.toBe("Hello");
  expect(events).toEqual([{ type: "message.delta", text: "Hello" }]);
});

it("emits a delta that arrives before the step frame", async () => {
  const events: HarnessEvent[] = [];
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openrouter/anthropic/claude-haiku",
    prompt: "question",
    onEvent: (event) => events.push(event),
  });

  await waitFor(() => promptStarted, "prompt");
  delta("assistant_message", "Hel");
  delta("assistant_message", "lo");
  textEnded("assistant_message", "Hello");
  finishPrompt?.({
    status: 200,
    body: JSON.stringify({ text: "Hello" }),
  });

  await expect(result).resolves.toBe("Hello");
  expect(events).toEqual([
    { type: "message.delta", text: "Hel" },
    { type: "message.delta", text: "lo" },
  ]);
});

it("deletes the generated-text session when the provider returns an error", async () => {
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openai/test",
    prompt: "Generate text",
  });
  await waitFor(() => promptStarted, "prompt");
  finishPrompt?.({ status: 500, body: "Generation failed" });
  await expect(result).rejects.toThrow("Generation failed");
  expect(harnessHttp).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: "http://127.0.0.1:4096/api/session/text_session?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    }),
  );
});

it("generates title text through the stateless route", async () => {
  await expect(
    generateOpenCodeText({
      cwd: "/repo",
      model: "openrouter/anthropic/claude-haiku",
      modelSettings: { variant: "max" },
      prompt: "question",
    }),
  ).resolves.toBe("Hello");

  expect(JSON.parse(statelessBody ?? "{}")).toEqual({
    prompt: "question",
    model: {
      providerID: "openrouter",
      id: "anthropic/claude-haiku",
      variant: "max",
    },
  });
  expect(harnessHttp).not.toHaveBeenCalledWith(
    expect.objectContaining({
      method: "POST",
      url: expect.stringContaining("/api/session"),
    }),
  );
});

it("deletes the generated-text session when generation is cancelled", async () => {
  const controller = new AbortController();
  const result = runOpenCodeTextPrompt({
    cwd: "/repo",
    model: "openai/test",
    prompt: "Generate text",
    signal: controller.signal,
  });
  await waitFor(() => promptStarted, "prompt");
  controller.abort();
  await expect(result).rejects.toThrow("By-the-way request cancelled");
  expect(harnessHttp).toHaveBeenCalledWith(
    expect.objectContaining({
      method: "DELETE",
      url: "http://127.0.0.1:4096/api/session/text_session?directory=%2Frepo&location%5Bdirectory%5D=%2Frepo",
    }),
  );
});
