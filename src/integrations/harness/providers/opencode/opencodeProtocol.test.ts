import { describe, expect, it } from "vitest";

import {
  contextBreakdownFromMessageInfo,
  contextExtrasFromMessageInfo,
  contextUsedFromMessageInfo,
  messageModelIdentity,
  openCodeSelectionConfig,
  openCodeVariantLabel,
  promptTokensFromMessageInfo,
  toolKindFromName,
  turnMetricsFromMessageInfo,
} from "./opencodeProtocol";
import { parseShell } from "./opencodeClientParsers";

describe("OpenCode 2.3.2 message metadata", () => {
  it("reads the model nested on typed messages", () => {
    expect(
      messageModelIdentity({
        type: "assistant",
        model: { providerID: "opencode-go", id: "deepseek-v4.1-flash" },
      }),
    ).toEqual({
      providerID: "opencode-go",
      modelID: "deepseek-v4.1-flash",
    });
  });

  it("keeps reading the 2.1.4 top-level fields", () => {
    expect(
      messageModelIdentity({
        providerID: "opencode",
        modelID: "glm-5.3-flash-free",
      }),
    ).toEqual({
      providerID: "opencode",
      modelID: "glm-5.3-flash-free",
    });
  });
});

describe("OpenCode external selection", () => {
  it("maps a model selection with its effort", () => {
    expect(
      openCodeSelectionConfig("session.model.selected", {
        sessionID: "ses_1",
        model: {
          providerID: "opencode-go",
          id: "deepseek-v4.1-flash",
          variant: "max",
        },
      }),
    ).toEqual({
      model: "opencode:opencode-go/deepseek-v4.1-flash",
      modelSettings: { variant: "max" },
    });
  });

  it("maps an agent selection to the session setting", () => {
    expect(
      openCodeSelectionConfig("session.agent.selected", {
        sessionID: "ses_1",
        agent: "build",
      }),
    ).toEqual({ modelSettings: { agent: "build" } });
  });

  it("ignores malformed or unrelated events", () => {
    expect(openCodeSelectionConfig("session.model.selected", {})).toBeNull();
    expect(
      openCodeSelectionConfig("session.model.selected", {
        model: { providerID: "opencode-go" },
      }),
    ).toBeNull();
    expect(openCodeSelectionConfig("session.renamed", {})).toBeNull();
  });
});

describe("untrusted lookup keys", () => {
  it("never returns Object.prototype members as variant labels", () => {
    expect(openCodeVariantLabel("__proto__")).toBe("Proto");
    expect(openCodeVariantLabel("constructor")).toBe("Constructor");
    expect(openCodeVariantLabel("high")).toBe("High");
  });

  it("treats prototype keys as ordinary tool names", () => {
    expect(toolKindFromName("__proto__")).toBe("mcp");
    expect(toolKindFromName("constructor", { mcp: false })).toBe("constructor");
    expect(toolKindFromName("shell")).toBe("shell");
  });
});

describe("context breakdown from assistant token usage", () => {
  it("keeps cache writes and reasoning separate while the totals add up", () => {
    const info = {
      tokens: {
        input: 220,
        output: 15,
        reasoning: 76,
        cache: { read: 17920, write: 512 },
      },
    };

    expect(contextBreakdownFromMessageInfo(info)).toEqual({
      prompt: 18652,
      cached: 18432,
      generated: 91,
      cacheWrite: 512,
      reasoning: 76,
    });
    expect(contextUsedFromMessageInfo(info)).toBe(18743);
    expect(promptTokensFromMessageInfo(info)).toBe(18652);
    expect(contextExtrasFromMessageInfo(info)).toEqual({
      cacheWrite: 512,
      reasoning: 76,
    });
  });

  it("treats NaN, infinity and negative counters as zero", () => {
    const info = {
      tokens: {
        input: Number.NaN,
        output: Number.POSITIVE_INFINITY,
        reasoning: -8,
        cache: { read: -1, write: Number.NaN },
      },
    };

    expect(contextBreakdownFromMessageInfo(info)).toBeUndefined();
    expect(contextUsedFromMessageInfo(info)).toBeUndefined();
    expect(promptTokensFromMessageInfo(info)).toBeUndefined();
    expect(contextExtrasFromMessageInfo(info)).toBeUndefined();
    expect(turnMetricsFromMessageInfo(info)).toBeUndefined();
  });

  it("does not let a negative counter cancel a valid one", () => {
    const info = {
      tokens: {
        input: -100,
        output: 15,
        reasoning: 0,
        cache: { read: -5, write: 0 },
      },
    };

    expect(contextBreakdownFromMessageInfo(info)).toEqual({
      prompt: 0,
      cached: 0,
      generated: 15,
      cacheWrite: 0,
      reasoning: 0,
    });
    expect(turnMetricsFromMessageInfo(info)).toEqual({ outputTokens: 15 });
  });

  it("keeps the totals intact when cache writes exceed reads", () => {
    const info = {
      tokens: {
        input: 10,
        output: 4,
        reasoning: 2,
        cache: { read: 0, write: 900 },
      },
    };

    expect(contextBreakdownFromMessageInfo(info)).toEqual({
      prompt: 910,
      cached: 900,
      generated: 6,
      cacheWrite: 900,
      reasoning: 2,
    });
    expect(contextExtrasFromMessageInfo(info)).toEqual({
      cacheWrite: 900,
      reasoning: 2,
    });
    expect(contextUsedFromMessageInfo(info)).toBe(916);
  });

  it("omits extras when neither cache writes nor reasoning are reported", () => {
    expect(
      contextExtrasFromMessageInfo({
        tokens: {
          input: 100,
          output: 10,
          reasoning: 0,
          cache: { read: 50, write: 0 },
        },
      }),
    ).toBeUndefined();
  });
});

describe("turn metrics from assistant token usage", () => {
  it("adds reasoning to output and bounds the cache hit ratio", () => {
    const info = {
      tokens: {
        input: 200,
        output: 30,
        reasoning: 20,
        cache: { read: 700, write: 100 },
      },
    };

    expect(turnMetricsFromMessageInfo(info)).toEqual({
      inputTokens: 200,
      outputTokens: 50,
      cacheReadTokens: 700,
      cacheWriteTokens: 100,
      cacheHitPercent: 70,
    });
  });

  it("omits zero counters and a missing cache object", () => {
    expect(
      turnMetricsFromMessageInfo({
        tokens: { input: 5, output: 0, reasoning: 0 },
      }),
    ).toEqual({ inputTokens: 5 });
    expect(turnMetricsFromMessageInfo(null)).toBeUndefined();
  });
});

describe("OpenCode shell payload parsing", () => {
  it("drops non-finite numeric fields instead of emitting them", () => {
    expect(
      parseShell({
        id: "sh_1",
        status: "exited",
        command: "ls",
        exit: Number.NaN,
        time: {
          started: Number.POSITIVE_INFINITY,
          completed: Number.NEGATIVE_INFINITY,
        },
      }),
    ).toEqual({ id: "sh_1", status: "exited", command: "ls" });
  });

  it("keeps finite numeric fields", () => {
    expect(
      parseShell({
        id: "sh_2",
        exit: 0,
        time: { started: 1000, completed: 1500 },
      }),
    ).toEqual({
      id: "sh_2",
      status: "running",
      command: "",
      exit: 0,
      startedAt: 1000,
      completedAt: 1500,
    });
  });
});
