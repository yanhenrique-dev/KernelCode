/**
 * Offline replay of captured traffic. The 2.1.4 fixtures cover historical
 * event variants and full turns; the 2.3.2 fixtures cover session lifecycle
 * and model/agent selection; the 2.4.2 fixtures cover a live session/turn and
 * permission, shell and question interactions. Every fixture is
 * projected through the same layers the app uses at runtime:
 *
 * 1. `parseOpenCodeV2Frame`, with the deliberate drop list
 *    (`IGNORED_EVENT_TYPES`) applied the same way the provider applies it.
 * 2. `OpenCodeClient.subscribeEvents`, which adds the interactive mapping
 *    (`form.created` -> `question.asked`, permission normalization, roles).
 *
 * The snapshot is a compact projection of the result: the transcript text and
 * reasoning, the final tool states, errors, retries, turn-end frames, and the
 * interactive prompts. A protocol change that slips past a unit test still
 * shows up here as a snapshot diff.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  asRecord,
  eventSessionId,
  stringField,
} from "./opencodeProtocol";
import {
  IGNORED_EVENT_TYPES,
  openCodeV2ContentText,
  openCodeV2PartID,
  OpenCodeV2InboxTracker,
  parseOpenCodeV2Frame,
  TEXT_EVENT_TYPES,
  TOOL_EVENT_TYPES,
  SSE_FILTER_EVENT_TYPES,
  resetOpenCodeV2UnknownEventCounts,
} from "./opencodeV2Events";

const mocks = vi.hoisted(() => ({
  closeHarnessSse: vi.fn(async () => undefined),
  harnessHttp: vi.fn(async () => ({ status: 204, body: "" })),
  openHarnessSse: vi.fn(async () => undefined),
  watchSse: vi.fn(),
}));

vi.mock("../../core/child", () => ({
  closeHarnessSse: mocks.closeHarnessSse,
  harnessHttp: mocks.harnessHttp,
  openHarnessSse: mocks.openHarnessSse,
  watchSse: mocks.watchSse,
}));

import { OpenCodeClient } from "./opencodeClient";

const FIXTURES = [
  "01-simple-turn.jsonl",
  "02-tool-call.jsonl",
  "03-question.jsonl",
  "03b-question-answered.jsonl",
  "04-permission.jsonl",
  "05-interrupt.jsonl",
  "06-model-agent-switch.jsonl",
  "07-fork-move-revert.jsonl",
  "08-invalid-variant.jsonl",
  "09-compact.jsonl",
  "10-subagent.jsonl",
] as const;

const FIXTURES_232 = [
  "01-session-selection.jsonl",
  "02-simple-turn.jsonl",
] as const;

const FIXTURES_242 = [
  "01-session-turn.jsonl",
  "02-permission-shell-question.jsonl",
] as const;

type FixtureVersion = "2.1.4" | "2.3.2" | "2.4.2";

type WireEvent = Record<string, unknown>;

/** Raw frames as the server sent them, unwrapped from the capture envelope. */
function frames(name: string, version: FixtureVersion = "2.1.4"): WireEvent[] {
  const path = new URL(`./__fixtures__/${version}/${name}`, import.meta.url);
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      const raw = JSON.parse(line) as { data?: WireEvent };
      return raw.data ?? raw;
    });
}

/**
 * Every event type a 2.x build this app supports may emit that we either
 * handle or deliberately ignore. Anything else in a fixture means the server
 * grew a vocabulary this build does not know, which should fail here rather
 * than in a live session.
 */
const KNOWN_V2_EVENT_TYPES = new Set([
  ...TEXT_EVENT_TYPES,
  ...TOOL_EVENT_TYPES,
  "session.created",
  "session.updated",
  "session.renamed",
  "session.moved",
  "session.archived",
  "session.unarchived",
  "session.deleted",
  "session.step.started",
  "session.step.ended",
  "session.step.failed",
  "session.snapshot",
  "permission.asked",
  "permission.replied",
  "form.created",
  "form.replied",
  "form.cancelled",
  "question.asked",
  "session.execution.succeeded",
  "session.execution.interrupted",
  "session.execution.failed",
  "session.status",
  "session.idle",
  "session.error",
  "session.retry.scheduled",
  "session.compaction.started",
  "session.compaction.ended",
  "session.compaction.failed",
  "session.inbox.delivered",
  "session.model.selected",
  "session.agent.selected",
  "shell.created",
  "shell.exited",
]);

function projected(
  name: string,
  version: FixtureVersion = "2.1.4",
): {
  events: WireEvent[];
  dropped: Record<string, number>;
} {
  const dropped: Record<string, number> = {};
  const events: WireEvent[] = [];
  for (const frame of frames(name, version)) {
    const parsed = parseOpenCodeV2Frame(frame);
    if (!parsed) continue;
    const { type, properties } = parsed;
    if (IGNORED_EVENT_TYPES.has(type)) {
      dropped[type] = (dropped[type] ?? 0) + 1;
      continue;
    }
    events.push({ type, properties });
  }
  return { events, dropped };
}

async function clientEvents(
  name: string,
  version: FixtureVersion = "2.1.4",
): Promise<WireEvent[]> {
  let deliver: ((data: string) => void) | undefined;
  mocks.watchSse.mockImplementationOnce(
    (_id: string, event: (data: string) => void) => {
      deliver = event;
    },
  );
  const client = new OpenCodeClient("http://127.0.0.1:4096", "/repo");
  const events: WireEvent[] = [];
  await client.subscribeEvents("replay", (event) => events.push(event));
  for (const frame of frames(name, version)) deliver?.(JSON.stringify(frame));
  await client.closeEvents("replay");
  return events;
}

type ToolRow = {
  callId: string;
  tool: string;
  status?: string;
  output?: string;
  outputTruncated?: boolean;
};

type SessionRow = {
  text: string[];
  reasoning: string[];
  tools: ToolRow[];
  errors: Array<{ type?: string; message?: string }>;
  idle: string[];
  compaction: Array<{ inputID?: string; reason?: string }>;
  retries: string[];
};

type InteractiveRow =
  | {
      kind: "question";
      id: string;
      sessionID: string;
      questions: Array<{
        header?: string;
        question: string;
        multiple: boolean;
        custom: boolean;
        options: Array<{ label: string; description?: string }>;
      }>;
    }
  | {
      kind: "permission";
      id: string;
      sessionID: string;
      permission: string;
      patterns: string[];
      callId?: string;
    }
  | { kind: "form.replied"; id?: string }
  | { kind: "permission.replied"; id?: string };

type Replay = {
  counts: { frames: number; translated: number; client: number };
  dropped: Record<string, number>;
  sessions: Record<string, SessionRow>;
  interactive: InteractiveRow[];
};

type SessionBuild = {
  row: SessionRow;
  textIndex: Map<string, number>;
  reasoningIndex: Map<string, number>;
  toolIndex: Map<string, number>;
  toolInput: Map<string, unknown>;
  toolMetadata: Map<string, unknown>;
  toolTool: Map<string, string>;
};

function replay(name: string, version: FixtureVersion = "2.1.4"): Replay {
  const wire = frames(name, version);
  const { events, dropped } = projected(name, version);
  const result: Replay = {
    counts: { frames: wire.length, translated: events.length, client: 0 },
    dropped,
    sessions: {},
    interactive: [],
  };
  const builds = new Map<string, SessionBuild>();

  const build = (sessionID: string): SessionBuild => {
    const known = builds.get(sessionID);
    if (known) return known;
    const entry: SessionBuild = {
      row: {
        text: [],
        reasoning: [],
        tools: [],
        errors: [],
        idle: [],
        compaction: [],
        retries: [],
      },
      textIndex: new Map(),
      reasoningIndex: new Map(),
      toolIndex: new Map(),
      toolInput: new Map(),
      toolMetadata: new Map(),
      toolTool: new Map(),
    };
    builds.set(sessionID, entry);
    result.sessions[sessionID] = entry.row;
    return entry;
  };

  const errorRow = (error: unknown): { type?: string; message?: string } => {
    const rec = asRecord(error) ?? {};
    const type = stringField(rec, "type");
    const message = stringField(rec, "message");
    return {
      ...(type ? { type } : {}),
      ...(message ? { message } : {}),
    };
  };

  for (const event of events) {
    const type = stringField(event, "type") ?? "";
    const properties = asRecord(event.properties) ?? {};

    if (TEXT_EVENT_TYPES.has(type)) {
      const sessionID = stringField(properties, "sessionID");
      const messageID = stringField(properties, "assistantMessageID");
      if (!sessionID || !messageID) continue;
      const partType = type.startsWith("session.reasoning.")
        ? "reasoning"
        : "text";
      const ordinal =
        typeof properties.ordinal === "number" ? properties.ordinal : 0;
      const id = openCodeV2PartID(messageID, partType, ordinal);
      const entry = build(sessionID);
      const indexMap =
        partType === "text" ? entry.textIndex : entry.reasoningIndex;
      const bucket =
        partType === "text" ? entry.row.text : entry.row.reasoning;
      let index = indexMap.get(id);
      if (index === undefined) {
        index = bucket.length;
        indexMap.set(id, index);
        bucket.push("");
      }
      if (type.endsWith(".delta") && typeof properties.delta === "string") {
        bucket[index] = (bucket[index] ?? "") + properties.delta;
      } else if (
        type.endsWith(".ended") &&
        typeof properties.text === "string"
      ) {
        bucket[index] = properties.text;
      }
      continue;
    }

    if (TOOL_EVENT_TYPES.has(type)) {
      const sessionID = stringField(properties, "sessionID");
      const callId =
        stringField(properties, "id") ?? stringField(properties, "callID");
      if (!sessionID || !callId) continue;
      const entry = build(sessionID);
      const tool =
        stringField(properties, "name") ??
        entry.toolTool.get(callId) ??
        "tool";
      entry.toolTool.set(callId, tool);
      const input = properties.input ?? entry.toolInput.get(callId) ?? {};
      if (properties.input !== undefined) entry.toolInput.set(callId, input);
      const metadata =
        properties.metadata ?? entry.toolMetadata.get(callId);
      if (properties.metadata !== undefined)
        entry.toolMetadata.set(callId, metadata);
      const status =
        type === "session.tool.input.started"
          ? "pending"
          : type === "session.tool.success"
            ? "completed"
            : type === "session.tool.failed"
              ? "error"
              : "running";
      const output =
        type === "session.tool.success" || type === "session.tool.failed"
          ? openCodeV2ContentText(properties.content)
          : undefined;
      const index = entry.toolIndex.get(callId);
      const row: ToolRow = {
        callId,
        tool,
        status,
        ...(output !== undefined
          ? {
              output: output.length > 200 ? `${output.slice(0, 200)}…` : output,
              ...(output.length > 200 ? { outputTruncated: true } : {}),
            }
          : {}),
      };
      if (index === undefined) {
        entry.toolIndex.set(callId, entry.row.tools.length);
        entry.row.tools.push(row);
      } else {
        const previous = entry.row.tools[index];
        entry.row.tools[index] = { ...previous, ...row };
      }
      continue;
    }

    const sessionID = eventSessionId(event);
    if (!sessionID) continue;
    const row = build(sessionID).row;
    if (
      type === "session.execution.succeeded" ||
      type === "session.execution.interrupted"
    ) {
      row.idle.push(type === "session.execution.interrupted"
        ? "interrupted"
        : "succeeded");
    } else if (type === "session.idle") {
      row.idle.push(stringField(properties, "execution") ?? "idle");
    } else if (type === "session.status") {
      const status = asRecord(properties.status);
      if (stringField(status, "type") === "idle") row.idle.push("idle");
      const message = stringField(status, "message");
      if (stringField(status, "type") === "retry" && message)
        row.retries.push(message);
    } else if (type === "session.retry.scheduled") {
      const error = asRecord(properties.error);
      const attempt =
        typeof properties.attempt === "number" ? properties.attempt : undefined;
      const reason = stringField(error, "message");
      row.retries.push(
        `Retrying${attempt ? ` (attempt ${attempt})` : ""}${
          reason ? `: ${reason}` : ""
        }`,
      );
    } else if (
      type === "session.error" ||
      type === "session.execution.failed"
    ) {
      row.errors.push(errorRow(properties.error));
    } else if (type === "session.compaction.started") {
      const inputID =
        stringField(properties, "inputID") ?? stringField(properties, "inboxID");
      row.compaction.push({
        ...(inputID ? { inputID } : {}),
        ...(stringField(properties, "reason")
          ? { reason: stringField(properties, "reason") }
          : {}),
      });
    }
  }

  return result;
}

function interactiveOf(event: WireEvent): InteractiveRow | undefined {
  const type = stringField(event, "type");
  const properties = asRecord(event.properties) ?? {};
  if (type === "question.asked") {
    const questions = Array.isArray(properties.questions)
      ? properties.questions.map((value) => {
          const question = asRecord(value) ?? {};
          const options = Array.isArray(question.options)
            ? question.options.map((option) => {
                const record = asRecord(option) ?? {};
                return {
                  label: stringField(record, "label") ?? "",
                  ...(stringField(record, "description")
                    ? { description: stringField(record, "description") }
                    : {}),
                };
              })
            : [];
          return {
            ...(stringField(question, "header")
              ? { header: stringField(question, "header") }
              : {}),
            question: stringField(question, "question") ?? "",
            multiple: question.multiple === true,
            custom: question.custom === true,
            options,
          };
        })
      : [];
    return {
      kind: "question",
      id: stringField(properties, "id") ?? "",
      sessionID: stringField(properties, "sessionID") ?? "",
      questions,
    };
  }
  if (type === "permission.asked") {
    const tool = asRecord(properties.tool);
    return {
      kind: "permission",
      id: stringField(properties, "id") ?? "",
      sessionID: stringField(properties, "sessionID") ?? "",
      permission: stringField(properties, "permission") ?? "",
      patterns: Array.isArray(properties.patterns)
        ? properties.patterns.filter(
            (pattern): pattern is string => typeof pattern === "string",
          )
        : [],
      ...(stringField(tool, "callID")
        ? { callId: stringField(tool, "callID") }
        : {}),
    };
  }
  if (type === "form.replied") {
    return {
      kind: "form.replied",
      ...(stringField(properties, "id")
        ? { id: stringField(properties, "id") }
        : {}),
    };
  }
  if (type === "permission.replied") {
    return {
      kind: "permission.replied",
      ...(stringField(properties, "requestID")
        ? { id: stringField(properties, "requestID") }
        : {}),
    };
  }
  return undefined;
}

async function fullReplay(
  name: string,
  version: FixtureVersion = "2.1.4",
): Promise<Replay> {
  const result = replay(name, version);
  const events = await clientEvents(name, version);
  result.counts.client = events.length;
  result.interactive = events
    .map(interactiveOf)
    .filter((event): event is InteractiveRow => event !== undefined);
  return result;
}

beforeEach(() => {
  resetOpenCodeV2UnknownEventCounts();
  mocks.watchSse.mockReset();
  mocks.openHarnessSse.mockClear();
  mocks.closeHarnessSse.mockClear();
  mocks.harnessHttp.mockClear();
});

describe("OpenCode 2.1.4 fixture replay", () => {
  it.each(FIXTURES)("%s matches the recorded contract", async (name) => {
    await expect(fullReplay(name)).resolves.toMatchSnapshot();
  });

  it("asks the server for exactly the fixture types its filter covers", () => {
    // The opt-in SSE filter must not drop a type the fixtures emit; if one
    // shows up missing, the toggle would silently break that event.
    for (const name of FIXTURES) {
      for (const frame of frames(name)) {
        const parsed = parseOpenCodeV2Frame(frame);
        if (!parsed) continue;
        if (IGNORED_EVENT_TYPES.has(parsed.type)) continue;
        expect(
          SSE_FILTER_EVENT_TYPES.includes(parsed.type),
          `${parsed.type} is used by ${name} but not in SSE_FILTER_EVENT_TYPES`,
        ).toBe(true);
      }
    }
  });

  it("knows every event type present in the fixtures", () => {
    for (const name of FIXTURES) {
      for (const frame of frames(name)) {
        const parsed = parseOpenCodeV2Frame(frame);
        expect(parsed, `unparseable frame in ${name}`).not.toBeNull();
        const type = parsed?.type ?? "";
        expect(
          KNOWN_V2_EVENT_TYPES.has(type) || IGNORED_EVENT_TYPES.has(type),
          `unknown event type in ${name}: ${type}`,
        ).toBe(true);
      }
    }
  });

  it("maps the recorded form to the question the transcript renders", async () => {
    const events = await clientEvents("03-question.jsonl");
    const asked = events.find((event) => event.type === "question.asked");
    expect(asked).toMatchObject({
      type: "question.asked",
      properties: {
        sessionID: "ses_0087",
        questions: [
          {
            id: "q0",
            header: "Color",
            question: "Which color do you prefer?",
            multiple: false,
            custom: true,
            options: [
              {
                label: "Red",
                description: expect.stringContaining("Passion"),
              },
              {
                label: "Blue",
                description: expect.stringContaining("Calm"),
              },
            ],
          },
          // The recorded form carries the same field twice; both are questions.
          { id: "q1", question: "Which color do you prefer?" },
        ],
      },
    });
  });

  it("maps the recorded permission request to the approval shape", async () => {
    const events = await clientEvents("04-permission.jsonl");
    const asked = events.find((event) => event.type === "permission.asked");
    expect(asked?.properties).toMatchObject({
      id: "per_0344",
      sessionID: "ses_0313",
      permission: "shell",
      patterns: ["echo perm-test"],
      tool: { callID: "call_0338" },
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "permission.replied",
        properties: expect.objectContaining({ requestID: "per_0344" }),
      }),
    );
  });

  it("keeps a failed step open and closes on the recorded interrupt", () => {
    const { events } = projected("05-interrupt.jsonl");
    expect(
      events.some(
        (event) =>
          event.type === "session.step.started" &&
          stringField(asRecord(event.properties), "assistantMessageID") ===
            "msg_0386",
      ),
    ).toBe(true);
    expect(
      events.filter((event) => event.type === "session.execution.interrupted"),
    ).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({ sessionID: "ses_0368" }),
      }),
    ]);
  });

  it("surfaces the recorded provider.no-route failure", () => {
    const { events } = projected("08-invalid-variant.jsonl");
    expect(
      events
        .filter((event) => event.type === "session.execution.failed")
        .map((event) =>
          asRecord(event.properties)?.error,
        ),
    ).toEqual([
      expect.objectContaining({
        type: "provider.no-route",
        message: expect.stringContaining("Variant unavailable"),
      }),
    ]);
  });

  it("does not settle a prompt behind a compaction that has not ended", () => {
    const tracker = new OpenCodeV2InboxTracker();
    for (const event of projected("09-compact.jsonl").events) {
      tracker.observe(
        stringField(event, "type") ?? "",
        asRecord(event.properties) ?? {},
      );
    }
    expect(tracker.outcome("msg_0559")).toEqual({ kind: "succeeded" });
    expect(tracker.outcome("msg_0580")).toBeUndefined();
  });

  it("keeps the subagent session tied to its parent", () => {
    const { events } = projected("10-subagent.jsonl");
    expect(
      events.find(
        (event) =>
          event.type === "session.created" &&
          stringField(asRecord(event.properties), "sessionID") === "ses_0619",
      ),
    ).toMatchObject({
      properties: { sessionID: "ses_0619", parentID: "ses_0586" },
    });
    expect(
      events.some(
        (event) => {
          if (event.type !== "session.text.ended") return false;
          const properties = asRecord(event.properties);
          return (
            properties?.sessionID === "ses_0619" &&
            properties.text === "sub-ok"
          );
        },
      ),
    ).toBe(true);
  });

  it("forwards model and agent confirmations but drops fork and revert stages", async () => {
    const events = await clientEvents("06-model-agent-switch.jsonl");
    expect(
      events.some((event) => event.type === "session.model.selected"),
    ).toBe(true);
    expect(
      events.some((event) => event.type === "session.agent.selected"),
    ).toBe(true);
    const switchReplay = replay("06-model-agent-switch.jsonl");
    expect(switchReplay.dropped).not.toHaveProperty("session.model.selected");
    expect(switchReplay.dropped).not.toHaveProperty("session.agent.selected");
    const fork = replay("07-fork-move-revert.jsonl");
    expect(fork.dropped).toMatchObject({
      "session.forked": 1,
      "session.revert.staged": 1,
    });
    expect(fork.sessions.ses_0422.text).toEqual(["first"]);
  });
});

describe("OpenCode 2.3.2 fixture replay", () => {
  it.each(FIXTURES_232)("%s matches the recorded contract", async (name) => {
    await expect(fullReplay(name, "2.3.2")).resolves.toMatchSnapshot();
  });

  it("forwards the captured lifecycle and selection frames", async () => {
    const events = await clientEvents(FIXTURES_232[0], "2.3.2");
    expect(events.map((event) => event.type)).toEqual([
      "session.created",
      "session.renamed",
      "session.model.selected",
      "session.agent.selected",
      "session.archived",
      "session.unarchived",
      "session.deleted",
    ]);
  });
});

describe("OpenCode 2.4.2 fixture replay", () => {
  it.each(FIXTURES_242)("%s matches the recorded contract", async (name) => {
    await expect(fullReplay(name, "2.4.2")).resolves.toMatchSnapshot();
  });

  it("knows every event type in the captured 2.4.2 traffic", () => {
    for (const name of FIXTURES_242) {
      for (const frame of frames(name, "2.4.2")) {
        const parsed = parseOpenCodeV2Frame(frame);
        expect(parsed, `unparseable frame in ${name}`).not.toBeNull();
        const type = parsed?.type ?? "";
        expect(
          KNOWN_V2_EVENT_TYPES.has(type) || IGNORED_EVENT_TYPES.has(type),
          `unknown event type in ${name}: ${type}`,
        ).toBe(true);
        if (!IGNORED_EVENT_TYPES.has(type)) {
          expect(
            SSE_FILTER_EVENT_TYPES.includes(type),
            `${type} is used by ${name} but not in SSE_FILTER_EVENT_TYPES`,
          ).toBe(true);
        }
      }
    }
  });

  it("drops the new timing/job frames instead of reporting them as unknown", async () => {
    const turn = projected(FIXTURES_242[0], "2.4.2");
    const interactive = projected(FIXTURES_242[1], "2.4.2");
    expect(turn.dropped).toMatchObject({ "session.step.first-token": 1 });
    expect(interactive.dropped["session.step.first-token"]).toBeGreaterThan(0);
    expect(interactive.dropped).toMatchObject({
      "experimental.job.updated": 1,
    });
    const events = await clientEvents(FIXTURES_242[0], "2.4.2");
    expect(events.map((event) => event.type)).not.toContain(
      "session.step.first-token",
    );
  });

  it("keeps the simple 2.4.2 turn and its inbox id", () => {
    const result = replay(FIXTURES_242[0], "2.4.2");
    const session = Object.values(result.sessions)[0];
    expect(session?.text).toEqual(["pong"]);
    const tracker = new OpenCodeV2InboxTracker();
    for (const { type, properties } of projected(
      FIXTURES_242[0],
      "2.4.2",
    ).events) {
      tracker.observe(type as string, asRecord(properties) ?? {});
    }
    expect(tracker.reportsDelivery).toBe(true);
    const delivered = projected(FIXTURES_242[0], "2.4.2").events.find(
      (event) => event.type === "session.inbox.delivered",
    );
    const inboxID = stringField(
      asRecord(delivered?.properties),
      "inboxID",
    );
    expect(inboxID).toBe("msg_2421_2");
    expect(tracker.outcome(inboxID ?? "")).toEqual({ kind: "succeeded" });
  });

  it("maps the 2.4.2 permission shape and nested question form", async () => {
    const events = await clientEvents(FIXTURES_242[1], "2.4.2");
    const permission = events.find((event) => event.type === "permission.asked");
    expect(permission?.properties).toMatchObject({
      permission: "shell",
      patterns: ["echo kc242"],
      tool: { callID: expect.any(String), messageID: expect.any(String) },
    });
    const question = events.find((event) => event.type === "question.asked");
    expect(question?.properties).toMatchObject({
      questions: [
        {
          header: "Color",
          question: "Which color do you prefer?",
          custom: true,
          options: [
            { label: "Red", description: expect.stringContaining("Prefer red") },
            {
              label: "Blue",
              description: expect.stringContaining("Prefer blue"),
            },
          ],
        },
      ],
    });
    const types = projected(FIXTURES_242[1], "2.4.2").events.map(
      (event) => event.type,
    );
    expect(types).toEqual(
      expect.arrayContaining([
        "permission.asked",
        "permission.replied",
        "shell.created",
        "shell.exited",
        "session.tool.success",
        "form.created",
        "form.replied",
        "session.execution.succeeded",
      ]),
    );
  });
});
